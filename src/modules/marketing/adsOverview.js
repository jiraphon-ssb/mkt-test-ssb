/* ============================================================
   adsOverview — ตัวเลขของหน้า "ค่าแอด" (pure · มีเทส)
   กติกาโมดูล: ไม่คิดเลขในหน้าจอ — หน้าจออ่านผลจากที่นี่อย่างเดียว
   ใช้ fact ที่ระบบมี: spend · leads · reach · engagement · revenue (mock)
   งบ = data.ad_budgets (mock ราย แบรนด์×ช่องทาง×เดือน) — ยังไม่มี = แสดง "ยังไม่ตั้งงบ" ไม่เดา
   ============================================================ */

import { fmtNum, fmtMoney, fmtPct } from "./dash/charts/theme.js";
import { adsRollup, analyticsCards, cardAnchorISO } from "./mktAnalytics.js";
import { isoDay } from "./adsScope.js";
import { creativeAssetOf } from "./ads/metaCreativeContract.js";

/** อัตราส่วนแบบปลอดภัย — ตัวหาร 0 หรือค่าว่างคืน null (null ≠ 0) */
export const share = (a, b) => (a == null || b == null || b <= 0 ? null : a / b);

/** ROAS = รายได้ ÷ ค่าแอด — ค่าแอด 0/ว่าง หรือรายได้ว่าง คืน null */
export const roasOf = (revenue, spend) => (spend == null || spend <= 0 || revenue == null ? null : revenue / spend);
/* ROAS ระดับชิ้น/รายแคมเปญของครีเอทีฟ: Meta ไม่เห็นมูลค่ายอดขาย (รายได้ 0/ไม่รู้ — ชิ้นทักแชท หรือมีการซื้อแต่ไม่ได้วัดมูลค่า) = null ไม่ใช่ 0.00x
   กันการ์ดขึ้น 0.00x สีแดงและคำแนะนำ "ควรหยุด" จาก ROAS ทั้งที่ชิ้นนั้นได้คนทักถูก · กติกาเดียวกับหน้าแคมเปญ (สเปก 2026-09-26) */
const salesRoas = (revenue, _purchases, spend) => (revenue > 0 ? roasOf(revenue, spend) : null);

/** เลือกฐานยอดขายให้ทุก aggregate ใช้ฟิลด์เดียวกัน
    ยอดใหม่ต้องมีค่าจากต้นทางจริง; ถ้าไม่มีให้เป็น null แทนการเดาหรือใช้ยอดรวมแทน */
export function revenueBasisCards(cards, basis = "total", { mockFallback = false } = {}) {
  if (basis !== "new" && basis !== "old") return cards;
  return cards.map((card) => {
    const m = card.metrics;
    if (!m) return card;
    const fresh = m.new_revenue ?? ((mockFallback || card.id?.startsWith("ma_")) && m.revenue != null ? Math.round(m.revenue * 0.62) : null);
    // ลูกค้าเก่า = รวม − ใหม่ (อาร์ต 9 ธ.ค. 69) · ไม่รู้ยอดใหม่ = ไม่รู้ยอดเก่า
    const revenue = basis === "new" ? fresh : fresh == null || m.revenue == null ? null : Math.max(0, m.revenue - fresh);
    return { ...card, metrics: { ...m, revenue } };
  });
}

/** เปลี่ยนแปลงเป็น % เทียบช่วงก่อน — ฐาน 0 คืน null เพราะเทียบไม่ได้ */
export function change(now, before) {
  if (now == null || before == null || before === 0) return null;
  return ((now - before) / Math.abs(before)) * 100;
}

/** รายได้รวม (mock) ของงานยิงแอดในช่วง */
export function adsRevenue(cards, range) {
  const rows = adFactRows(cards, range);
  if (rows.length === 0 || rows.some((c) => c.metrics?.revenue == null)) return null;
  return rows.reduce((n, c) => n + c.metrics.revenue, 0);
}

/** แถวข้อมูล ads ในช่วง แม้ฟิลด์บางตัวจะยังไม่ถูกกรอก (ใช้ตรวจ coverage) */
export function adFactRows(cards, range) {
  const start = +new Date(range.start), end = +new Date(range.end);
  return analyticsCards(cards).filter((c) => {
    if (c.track !== "project" || !adPlatformOf(c)) return false;
    const anchor = cardAnchorISO(c);
    const at = anchor ? +new Date(anchor) : NaN;
    return at >= start && at < end;
  });
}

const completeSum = (rows, pick) => {
  if (rows.length === 0) return 0;
  if (rows.some((r) => pick(r) == null)) return null;
  return rows.reduce((n, r) => n + pick(r), 0);
};

/* ---------- ตัวกรองช่องทาง ---------- */
/** แพลตฟอร์มซื้อโฆษณา — แยกจาก placement/content channel */
export const AD_PLATFORMS = ["Meta Ads", "Google Ads", "TikTok Ads", "Shopee Ads"];
export function normalizeAdPlatform(raw) {
  if (["Facebook", "Instagram", "IG", "Reels", "Meta", "Meta Ads"].includes(raw)) return "Meta Ads";
  if (["TikTok", "TikTok Ads"].includes(raw)) return "TikTok Ads";
  if (["Google", "Google Ads", "YouTube Ads"].includes(raw)) return "Google Ads";
  if (["Shopee", "Shopee Ads"].includes(raw)) return "Shopee Ads";
  if (["ChatGPT", "ChatGPT Ads", "OpenAI", "OpenAI Ads"].includes(raw)) return "ChatGPT Ads";
  return null;
}
/* ป้ายบอกฐานของตัวเลข — เดิมเขียน "Meta" ตายตัวตั้งแต่ยุคที่มีช่องทางเดียว
   ตั้งแต่ค่าแอด Google/ChatGPT เข้าระบบ ยอดพวกนี้รวมทุกช่องทางแล้ว ป้ายเดิมจึงกลายเป็นคำโกหก
   ช่องทางเดียว = บอกชื่อช่องทางนั้นตรงๆ · หลายช่องทาง = บอกว่ารวมทุกช่องทาง */
const spendChannels = (head) => head?.selectedChannel ? [] : (head?.allChannels ?? head?.channels ?? []).filter((c) => c?.spend > 0).map((c) => c.key ?? c.name).filter(Boolean);
export function spendBasisNote(head) {
  const names = spendChannels(head);
  return names.length === 1 ? `คิดจากค่าแอด ${names[0]}` : "คิดจากค่าแอดทุกช่องทาง";
}
export function spendBasisTitle(head) {
  const names = head?.selectedChannel ? [] : [...new Set([...spendChannels(head), ...(head?.budgetChannels ?? [])])];
  return names.length === 1 ? `งบโฆษณา ${names[0]}` : "งบโฆษณาทุกช่องทาง";
}

export function adPlatformOf(c) {
  return normalizeAdPlatform(c.ad_platform ?? c.brief?.ad_platform ?? c.brief?.channels?.[0] ?? null);
}

const resultLabelOf = (platform) => platform === "Shopee Ads" ? "ออเดอร์" : platform === "Google Ads" ? "คอนเวอร์ชัน" : platform === "ChatGPT Ads" ? "ผลลัพธ์ pixel" : "ลีด";

/** แพลตฟอร์มที่มีค่าแอดในช่วง ต่อแบรนด์ → Map(brandId → [platform เรียงชื่อ]) (ใช้แบ่งงบ/เป้าจากหน้าตั้งค่า) */
export function adChannelsByBrand(cards, range) {
  const acc = new Map();
  for (const c of adFactRows(cards, range)) {
    const platform = adPlatformOf(c);
    if (!platform || !(c.metrics?.spend > 0)) continue;
    if (!acc.has(c.brand_id)) acc.set(c.brand_id, new Set());
    acc.get(c.brand_id).add(platform);
  }
  return new Map([...acc].map(([brand, set]) => [brand, [...set].sort()]));
}

/** กรองการ์ดเฉพาะช่องทางที่เลือก — "all" = ไม่กรอง · กรองเฉพาะใบ ads (ใบอื่นปล่อยผ่าน
    เพื่อให้ตัวเลข reach/engagement ที่ไม่ใช่ ads ไม่หายไปโดยไม่ตั้งใจ) */
export function filterByChannel(cards, channel) {
  if (!channel || channel === "all") return cards;
  const platform = normalizeAdPlatform(channel);
  return cards.filter((c) => c.track !== "project" || adPlatformOf(c) === platform);
}

/** รายชื่อช่องทางที่มีงาน ads จริง เรียงตามค่าแอดรวมมาก→น้อย (ไว้ทำตัวกรอง) */
export function adsChannelList(cards) {
  const spend = new Map();
  for (const c of analyticsCards(cards)) {
    if (c.track !== "project" || c.metrics?.spend == null) continue;
    const ch = adPlatformOf(c);
    if (!ch) continue;
    spend.set(ch, (spend.get(ch) ?? 0) + c.metrics.spend);
  }
  return [...spend.entries()].sort((a, b) => b[1] - a[1]).map(([ch]) => ch);
}

/* ---------- KPI แถวบน — %Ads · ROAS · Spend · Conversions ---------- */
/** 4 ตัวหลักของหน้า พร้อมค่าช่วงก่อนไว้เทียบ · lower=true คือยิ่งต่ำยิ่งดี */
export function adsKpis(cards, range, prev) {
  const nowRows = adFactRows(cards, range), beforeRows = adFactRows(cards, prev);
  const revNow = adsRevenue(cards, range), revBefore = adsRevenue(cards, prev);
  const spendNow = completeSum(nowRows, (c) => c.metrics?.spend);
  const spendBefore = completeSum(beforeRows, (c) => c.metrics?.spend);
  const leadsNow = completeSum(nowRows, (c) => c.metrics?.leads);
  const leadsBefore = completeSum(beforeRows, (c) => c.metrics?.leads);
  const sumMetric = (rows, field) => completeSum(rows, (c) => c.metrics?.[field]);
  const { reach, delivery } = adReportMetrics(nowRows);
  const latest = nowRows.map((c) => c.metrics?.measured_at).filter(Boolean).sort().at(-1) ?? null;
  const known = (field) => nowRows.filter((c) => c.metrics?.[field] != null).length;
  return {
    spend: { value: spendNow, before: spendBefore, lower: false },
    roas: { value: roasOf(revNow, spendNow), before: roasOf(revBefore, spendBefore), lower: false },
    conversions: { value: leadsNow, before: leadsBefore, lower: false },
    pctAds: { value: share(spendNow, revNow), before: share(spendBefore, revBefore), lower: true },
    cpl: { value: share(spendNow, leadsNow), before: share(spendBefore, leadsBefore), lower: true },
    reach: { value: reach, before: sumMetric(beforeRows, "reach"), lower: false },
    delivery,
    quality: {
      rows: nowRows.length,
      latest,
      spend: nowRows.length ? known("spend") / nowRows.length : null,
      revenue: nowRows.length ? known("revenue") / nowRows.length : null,
      leads: nowRows.length ? known("leads") / nowRows.length : null,
    },
  };
}

/* ---------- กราฟรายสัปดาห์ ---------- */
/** ค่าแอดรายสัปดาห์ (แท่ง) + CPL (เส้น) — สัปดาห์ที่ยังไม่มีลีดคืน cpl = null */
export function adsWeekly(cards, weeks) {
  return weeks.map((w) => {
    const a = adsRollup(cards, w);
    return { label: w.label, spend: a.spend, leads: a.leads, cpl: a.cpl };
  });
}

/** รายการที่ควรตรวจ เรียงปัญหาก่อน แล้วตามด้วยค่าใช้จ่ายมากสุด */
export function adsDecisionRows(cards, range, brands = []) {
  const brandNames = new Map(brands.map((b) => [b.id, b.name]));
  const rows = adFactRows(cards, range).map((c) => {
    const spend = c.metrics?.spend;
    const leads = c.metrics?.leads;
    const revenue = c.metrics?.revenue;
    const channel = adPlatformOf(c);
    const resultLabel = resultLabelOf(channel);
    const cpl = share(spend, leads);
    const roas = roasOf(revenue, spend);
    let severity = 0, reason = "ติดตามผล";
    if (spend != null && spend > 0 && leads === 0) { severity = 3; reason = `ใช้เงินแล้ว ยังไม่มี${resultLabel}`; }
    else if (spend == null || leads == null || revenue == null) { severity = 2; reason = "ข้อมูลผลลัพธ์ยังไม่ครบ"; }
    else if (cpl != null && cpl > 500) { severity = 2; reason = `ต้นทุนต่อ${resultLabel}สูง`; }
    else if (roas != null && roas < 2) { severity = 1; reason = "ROAS ต่ำ"; }
    return {
      id: c.id, title: c.title, brand: brandNames.get(c.brand_id) ?? c.brand_id,
      channel, resultLabel, spend, leads, cpl, roas, severity, reason,
    };
  });
  return rows.sort((a, b) => b.severity - a.severity || (b.spend ?? -1) - (a.spend ?? -1));
}

/* ---------- สัดส่วนรายช่องทาง (โดนัทบนหัว) ---------- */
/** ช่องทางที่มีค่าแอดจริง เรียงมาก→น้อย พร้อมสัดส่วนของยอดรวม */
export function adsByChannel(cards, allCards, range, channels = []) {
  void allCards; void channels;
  const rows = adsChannelBreakdown(cards, range).filter((r) => r.spend > 0);
  const total = rows.reduce((n, r) => n + r.spend, 0);
  return {
    total,
    rows: rows
      .map((r) => ({ key: r.key, spend: r.spend, leads: r.leads, cpl: share(r.spend, r.leads), share: share(r.spend, total) }))
      .sort((a, b) => b.spend - a.spend),
  };
}

/* ---------- แยกช่องทางจากการ์ด ads โดยตรง (พก revenue มาด้วย) ----------
   งาน ads หนึ่งใบผูกช่องทางเดียว (ตาม seed) — จับกลุ่มตรงจากใบ ได้ revenue รายช่องทาง
   ซึ่ง rollupByChannel เดิมไม่พก มาได้ */
function adsChannelBreakdown(cards, range) {
  const acc = new Map();
  for (const card of adFactRows(cards, range)) {
    const ch = adPlatformOf(card);
    if (!ch) continue;
    let row = acc.get(ch);
    if (!row) {
      row = { key: ch, spend: 0, leads: 0, revenue: 0, impressions: 0, clicks: 0, reach: 0, camp: new Map(), labels: new Set(), fileThrough: null, hasLiveRows: false };
      acc.set(ch, row);
    }
    /* วันสุดท้ายที่ไฟล์มี — นับเฉพาะช่องทางที่ข้อมูลมาจากไฟล์ล้วน (ช่องทางที่ดึงทุกเช้า วันที่ไม่มีแถว = ไม่ได้ใช้เงินจริง) */
    if (card.file_import) {
      const day = String(card.fact_date ?? "").slice(0, 10);
      if (day && (row.fileThrough == null || day > row.fileThrough)) row.fileThrough = day;
    } else row.hasLiveRows = true;
    const m = card.metrics ?? {};
    if (card.account_level) row.hasAccountRows = true;
    else row.hasAdRows = true;
    const label = card.result_label ?? m.result_label;
    if (label) row.labels.add(label);
    (row.events ??= new Set()).add(card.result_event ?? m.result_event ?? label ?? "");
    if (card.result_verified === false || m.leads == null || row.events.size > 1) row.unknownResults = true;
    if (card.currency && card.currency !== "THB") row.foreignCurrency = true;
    row.spend = addMetric(row.spend, m.spend);
    row.leads = addMetric(row.leads, m.leads);
    row.revenue = row.revenue == null || m.revenue == null ? null : row.revenue + m.revenue;   // ไม่รู้แม้ใบเดียว = รวมไม่ได้ (null ≠ ฿0)
    row.impressions = addMetric(row.impressions, m.impressions);
    row.clicks = addMetric(row.clicks, m.clicks);
    row.reach = addMetric(row.reach, m.reach);
    /* แคมเปญย่อย — ใบไหนไม่ระบุ จัดเข้า "ไม่ระบุแคมเปญ" ไม่ทิ้งเงิน */
    const name = card.campaign ?? card.brief?.campaign ?? "ไม่ระบุแคมเปญ";
    const cur = row.camp.get(name) ?? { name, spend: 0, leads: 0, revenue: 0 };
    cur.spend = addMetric(cur.spend, m.spend);
    cur.leads = addMetric(cur.leads, m.leads);
    cur.revenue = cur.revenue == null || m.revenue == null ? null : cur.revenue + m.revenue;
    row.camp.set(name, cur);
  }
  return [...acc.values()].map(({ camp, labels, events: _events, fileThrough, hasLiveRows, hasAccountRows, hasAdRows, ...row }) => ({
    ...row,
    partialDelivery: Boolean(hasAccountRows && hasAdRows),
    leads: row.unknownResults ? null : row.leads,
    spend: row.foreignCurrency ? null : row.spend,
    fileThrough: hasLiveRows ? null : fileThrough,
    /* ชื่อผลลัพธ์จากแถวค่าแอด (ChatGPT = "Conversions" ตาม leadEvent ที่ตั้ง) · ไม่มี/ปนกัน = คำตั้งต้นของแพลตฟอร์ม */
    resultLabel: labels.size === 1 ? [...labels][0] : resultLabelOf(row.key),
    campaigns: [...camp.values()]
      .map((c) => ({ ...c, leads: row.unknownResults ? null : c.leads, spend: row.foreignCurrency ? null : c.spend,
        cpl: row.unknownResults || row.foreignCurrency ? null : share(c.spend, c.leads), roas: row.foreignCurrency ? null : roasOf(c.revenue, c.spend) }))
      .sort((a, b) => b.spend - a.spend),
  }));
}

/** ตัวเลขการส่ง (delivery) ที่มีเฉพาะระดับแพลตฟอร์ม — ชั้นแบรนด์ไม่มี จึงไม่ซ้ำกัน */
export function deliveryOf({ spend, impressions, clicks, reach }) {
  return {
    impressions: impressions ?? null,
    clicks: clicks ?? null,
    reach: reach ?? null,
    ctr: share(clicks, impressions),
    cpc: share(spend, clicks),
    cpm: impressions > 0 && spend != null ? (spend / impressions) * 1000 : null,
    frequency: share(impressions, reach),
  };
}

// ช่องว่างทำให้ผลรวมของฟิลด์นั้นไม่ครบเท่านั้น คลิกทั้งหมดแยกจากคลิกลิงก์เสมอ
export const addMetric = (total, value) => total != null && Number.isFinite(value) ? total + value : null;

/** สูตรเดียวสำหรับหัวกราฟ จุดรายวัน และช่วงสะสม คำนวณอัตราจากยอดรวมของแถวชุดเดียวกัน */
export function adReportMetrics(rows) {
  const sum = (key) => rows.length ? completeSum(rows, c => c.metrics?.[key]) : null;
  const platforms = [...new Set(rows.map(adPlatformOf).filter(Boolean))];
  const single = platforms.length === 1;
  const spend = sum("spend");
  const revenue = sum("revenue");
  const leads = sum("leads");
  const reach = single ? sum("reach") : null;
  const delivery = deliveryOf({ spend, impressions: sum("impressions"), clicks: sum("clicks"), reach });
  return { platforms, single, delivery, spend, leads, revenue, roas: roasOf(revenue, spend), cpl: share(spend, leads), ...delivery };
}

/** ชุดตัวเลขรายวันของช่วง — ใช้วาด sparkline (วันที่ไม่มีค่าแอดคืน null ไม่ใช่ 0) */
export function adsDailySeries(cards, range) {
  const byDay = new Map();
  for (const c of adFactRows(cards, range)) {
    const day = dayKey(cardAnchorISO(c));
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(c);
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, rows]) => {
    const { spend, leads, revenue, cpl, roas, delivery } = adReportMetrics(rows);
    return { day, spend, leads, revenue, cpl, roas, ...delivery };
  });
}

/** เติมวันที่ไม่มีข้อมูลในช่วงให้ครบทุกวัน (ทุกค่าเป็น null ไม่ใช่ 0) — กราฟรายวันต้องมีแกนเวลาจริง ไม่ยุบวันที่หายไปให้ชิดกัน */
const EMPTY_DAY = { spend: null, leads: null, revenue: null, impressions: null, clicks: null, reach: null, cpl: null, roas: null, ctr: null, cpc: null, cpm: null, frequency: null };
export function fillDailySeries(series, range) {
  const byDay = new Map(series.map((d) => [d.day, d]));
  const out = [];
  for (const t = new Date(range.start); t < new Date(range.end); t.setUTCDate(t.getUTCDate() + 1)) {
    const k = dayKey(t.toISOString());
    out.push(byDay.get(k) ?? { day: k, ...EMPTY_DAY });
  }
  return out;
}

/* ---------- งบราย แบรนด์×ช่องทาง×เดือน ---------- */
/** งบที่ตั้งไว้ของช่องทางนั้นในเดือนนั้น — ไม่มี = null (ไม่เดา) */
export function budgetOf(brandId, channel, month, adBudgets = []) {
  const row = adBudgets.find((b) => b.brand_id === brandId && normalizeAdPlatform(b.channel) === normalizeAdPlatform(channel) && b.month === month);
  return row ? row.amount : null;
}

/* ---------- จังหวะใช้งบเดือน (run-rate เชิงเส้น) ----------
   today = "YYYY-MM-DD" · เทียบ "ใช้ไปแล้ว" กับ "ควรใช้ ณ วันนี้" แล้วคาดยอดสิ้นเดือน
   งบไม่มี/0 → used/remaining/forecastOver = null (ยังประเมินเทียบเพดานไม่ได้) */
export function budgetPace(spend, budget, today) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), day = Number(today.slice(8, 10));
  const daysInMonth = new Date(y, m, 0).getDate();
  const elapsed = Math.min(Math.max(day, 1), daysInMonth);
  const expected = elapsed / daysInMonth;                 // สัดส่วนวันที่ผ่านไปของเดือน
  if (spend == null || !Number.isFinite(spend)) {
    return {
      used: null, expected, expectedSpend: budget > 0 ? budget * expected : null,
      vsPace: null, remaining: null, average: null, forecast: null, forecastOver: null,
      daysLeft: daysInMonth - elapsed, requiredDaily: null, daysToExhaust: null,
    };
  }
  const average = spend / elapsed;                         // ค่าแอดเฉลี่ย/วัน จนถึงวันนี้
  const forecast = average * daysInMonth;                  // คาดค่าแอดสิ้นเดือน (ถ้าใช้จังหวะนี้ต่อ)
  const daysLeft = daysInMonth - elapsed;
  if (budget == null || budget <= 0) {
    return { used: null, expected, expectedSpend: null, vsPace: null, remaining: null, average, forecast, forecastOver: null, daysLeft, requiredDaily: null, daysToExhaust: null };
  }
  const remaining = budget - spend;
  return {
    used: spend / budget,                                 // ใช้ไปกี่ % ของงบ
    expected,
    expectedSpend: budget * expected,                     // ควรใช้ไปแล้วเท่าไร ณ วันนี้ (เป็นบาท)
    vsPace: spend - budget * expected,                    // เร็ว(+)/ช้า(−) กว่าจังหวะกี่บาท — กันคนต้องคิดเลขเอง
    remaining,                                            // เหลือ (ติดลบ = เกินงบแล้ว)
    average,
    forecast,
    forecastOver: forecast - budget,                      // >0 = คาดว่าจะเกินงบสิ้นเดือน
    daysLeft,
    requiredDaily: daysLeft > 0 ? Math.max(0, remaining) / daysLeft : null,
    daysToExhaust: average > 0 && remaining > 0 ? remaining / average : remaining <= 0 ? 0 : null,
  };
}

/** ป้ายสถานะจังหวะใช้งบ — คำ + โทน (สีคู่กับคำเสมอ) */
export function paceStatus(pace) {
  if (pace.used == null) return { text: "ยังไม่ตั้งงบ", tone: "zinc" };
  if (pace.remaining < 0) return { text: "เกินงบ", tone: "rose" };
  if (pace.used > pace.expected + 0.1) return { text: "ใช้เร็วกว่าแผน", tone: "amber" };
  if (pace.used < pace.expected - 0.1) return { text: "ใช้ช้ากว่าแผน", tone: "zinc" };
  return { text: "ตามแผน", tone: "emerald" };
}

/** จัดกลุ่มจังหวะใช้งบ ไว้ทำตัวกรองสถานะ
    over = เกินงบ/ใช้เร็วกว่าแผน · onplan = ตามแผน · under = ใช้ช้ากว่าแผน · unset = ยังไม่ตั้งงบ */
export function paceGroup(pace) {
  if (pace.used == null) return "unset";
  if (pace.remaining < 0 || pace.used > pace.expected + 0.1) return "over";
  if (pace.used < pace.expected - 0.1) return "under";
  return "onplan";
}

/* ---------- แบรนด์ × ช่องทาง (การ์ดเกจงบ) ----------
   ทุกอย่างคิดบน "เดือนนี้" (monthRange) เพราะงบเป็นราย 'เดือน' — ตัวเลือกช่วงเวลาบนหัว
   ไม่ขยับบล็อกนี้ · คืนทุกแบรนด์ (ที่ยังไม่ใช้เงินก็เห็นว่ายังไม่ใช้) เรียงตามค่าแอด */
export function adsByBrandChannel(cards, monthRange, brands, adBudgets = [], today = null, salesTargets = [], prevMonthRange = null) {
  const asOf = (today ?? monthRange.end).slice(0, 10);
  const month = asOf.slice(0, 7);
  return brands
    .map((b) => {
      const mine = analyticsCards(cards).filter((c) => c.brand_id === b.id);
      const channels = adsChannelBreakdown(mine, monthRange)
        .map((c) => {
          const budget = budgetOf(b.id, c.key, month, adBudgets);
          const revTarget = salesTargetOf(b.id, month, salesTargets, c.key);
          /* ไฟล์ค้าง (ตรวจ 10 พ.ย.: Google / ChatGPT มีถึงวันที่ 5 แต่คิดจังหวะถึงวันที่ 9) → คิดจังหวะถึงวันที่ไฟล์มี
             ไม่งั้นวันที่ยังไม่อัปโหลดถูกนับเป็นวันที่ไม่ได้ใช้เงิน · เหลือเวลา/ต้องใช้ต่อวัน ยังนับจากวันจริง */
          const dataThrough = c.fileThrough && c.fileThrough >= `${month}-01` && c.fileThrough < asOf ? c.fileThrough : null;
          const { fileThrough: _fileThrough, ...row } = c;
          let pace = budgetPace(c.spend, budget, dataThrough ?? asOf);
          if (dataThrough) {
            const { daysLeft } = budgetPace(c.spend, budget, asOf);
            pace = { ...pace, daysLeft, requiredDaily: pace.remaining != null && daysLeft > 0 ? Math.max(0, pace.remaining) / daysLeft : null };
          }
          return {
            ...row,
            dataThrough,
            revTarget,
            revPct: share(c.revenue, revTarget),
            cpl: share(c.spend, c.leads),
            roas: roasOf(c.revenue, c.spend),
            pctAds: share(c.spend, c.revenue),
            delivery: deliveryOf(c),
            cplSeries: c.unknownResults || c.foreignCurrency ? [] : adsDailySeries(filterByChannel(mine, c.key), monthRange).map((d) => d.cpl),
            budget,
            pace,
          };
        })
        .sort((x, y) => y.spend - x.spend);
      /* ไม่มีช่องทางเลยในช่วงนี้ = "ยังไม่มีข้อมูล" ไม่ใช่ "ได้ศูนย์" — ต้องเป็น null
         ไม่งั้นแบรนด์ที่ยังไม่ซิงก์จะขึ้น ฿0 พร้อมป้ายแดง "ช้ากว่าแผน" เหมือนแบรนด์ที่ขายไม่ได้จริง */
      const empty = channels.length === 0;
      const spend = empty ? null : completeSum(channels, (c) => c.spend);
      const sumRevenue = (rows) => rows.some((c) => c.revenue == null) ? null : rows.reduce((n, c) => n + c.revenue, 0);
      const revenue = empty ? null : sumRevenue(channels);
      const leads = empty ? null : completeSum(channels, (c) => c.leads);
      // ยอดงบรวมใช้ได้ต่อเมื่อทุกช่องทางมีงบ ห้ามรวมเฉพาะช่องที่กรอกแล้วเพราะจะทำให้ pace แบรนด์เพี้ยน
      const planned = new Set((Array.isArray(adBudgets) ? adBudgets : []).filter((row) => row.brand_id === b.id && row.month === month)
        .map((row) => normalizeAdPlatform(row.channel)).filter(Boolean));
      const budget = planned.size && channels.every((c) => c.budget != null)
        ? completeSum([...planned], (key) => budgetOf(b.id, key, month, adBudgets))
        : null;
      const revTarget = salesTargetOf(b.id, month, salesTargets);
      const pace = budgetPace(spend, budget, asOf);
      /* เทียบเดือนก่อน — ยอดขายล้วน (ค่าแอดอยู่ชั้นแพลตฟอร์ม จะได้ไม่ซ้ำกัน) */
      const prevRows = prevMonthRange ? adsChannelBreakdown(mine, prevMonthRange) : null;
      const prevRevenue = prevRows ? sumRevenue(prevRows) : null;
      const prevSpend = prevRows?.length ? completeSum(prevRows, (c) => c.spend) : null;
      return {
        id: b.id, name: b.name, color: b.color, logo: b.logo, spend, revenue, leads, budgetChannels: [...planned],
        revTarget,
        revPct: share(revenue, revTarget),
        /* จังหวะทำยอดของแบรนด์ — เทียบ "ที่ควรได้ ณ วันนี้" */
        revPace: revenuePace(revenue, revTarget, pace.expected),
        prevRevenue,
        revChangePct: change(revenue, prevRevenue),
        prevSpend,
        spendChangePct: change(spend, prevSpend),
        roasSeries: adsDailySeries(mine, monthRange).map((d) => d.roas),
        roas: roasOf(revenue, spend),
        pctAds: share(spend, revenue),   // ค่าแอดกี่ % ของยอดขายแบรนด์ (รวมทุกแพลตฟอร์ม)
        budget,
        pace,
        channels,
      };
    })
    .sort((a, b) => b.spend - a.spend);
}

/* ---------- กรวยผลจากค่าแอด ---------- */
/** Reach → Engagement → Leads ของงานที่ยิงแอด · ชี้ขั้นที่หล่นแรงสุดให้เอง */
export function adsFunnel(cards, range, prev = null) {
  const build = (r) => {
    const rows = adFactRows(cards, r);
    if (!rows.length) return { spend: 0, values: [null, null, null, null], estimated: false };
    /* ขั้น Lead/มัดจำ/ออเดอร์ เคยคิดจากอัตราส่วนคงที่ (0.65 · 0.15 · 0.8) ซึ่งทำให้ "หล่นแรงสุด"
       ชี้ที่มัดจำเสมอไม่ว่าข้อมูลจริงเป็นอย่างไร — ตัดออกแล้ว ขั้นไหนไม่มีข้อมูลจริง = null
       จนกว่าจะเชื่อมระบบขาย (ดู docs/superpowers/specs/2026-09-16-sales-revenue-bridge.md) */
    let estimated = false;
    const totals = [null, null, null, null];
    const add = (i, value) => { if (value != null) totals[i] = (totals[i] ?? 0) + value; };
    for (const c of rows) {
      const m = c.metrics ?? {};
      const inquiry = m.inquiries ?? m.chats ?? m.leads;
      if (m.qualified_leads == null || m.deposits == null || m.closed_orders == null) estimated = true;
      add(0, inquiry);
      add(1, m.qualified_leads);
      add(2, m.deposits);
      add(3, m.closed_orders);
    }
    const spend = completeSum(rows, (c) => c.metrics?.spend);
    return { spend, values: totals, estimated };
  };
  const now = build(range), before = prev ? build(prev) : null;
  const defs = [
    ["inquiries", "คนทัก", "เริ่มสนทนาจากโฆษณา"],
    ["qualified", "Lead", "ผ่านการคัดกรอง"],
    ["deposits", "มัดจำ", "มีรายการชำระแล้ว"],
    ["closed", "ยืนยันออเดอร์", "ยืนยันและชำระมัดจำแล้ว"],
  ];
  const stages = defs.map(([key, label, hint], i) => ({
    key, label, hint, value: now.values[i],
    rate: i === 0 ? 1 : share(now.values[i], now.values[i - 1]),
    cost: share(now.spend, now.values[i]),
    lost: i === 0 ? null : now.values[i - 1] - now.values[i],
    before: before?.values[i] ?? null,
  }));
  /* ขั้นที่อัตราแปลงต่ำสุด (ไม่นับฐาน) = คอขวดของกรวย — จอชี้ให้เอง คนไม่ต้องไล่เทียบ */
  const rated = stages.filter((st, i) => i > 0 && st.rate != null);
  const worstKey = rated.length ? rated.reduce((a, b) => (b.rate < a.rate ? b : a)).key : null;
  return { stages, estimated: now.estimated, worstKey };
}

/* ---------- ยอดขายเทียบเป้า (เดือนปัจจุบัน) ----------
   คณิตเดียวกับจังหวะใช้งบ: สะสม vs เป้า · ควรถึงไหน ณ วันนี้ · คาดปิดเดือน · ต้องทำอีกเท่าไร
   เป้ามาจาก data.sales_targets (mock ราย แบรนด์×เดือน) — ไม่มีเป้า = null ไม่เดา */
/** จังหวะทำยอดจากเป้ารายได้ — ได้กี่ % ของที่ควรได้ ณ วันนี้ (elapsed = สัดส่วนวันที่ผ่านไป) */
export function revenuePace(revenue, target, elapsed) {
  const expectedToDate = target == null ? null : target * elapsed;
  /* คาดปิดเดือน (run-rate เชิงเส้น) — ไม่ต้องมีเป้าก็คาดได้ แต่ "เกิน/ขาดเป้า" ต้องมีเป้า */
  const forecast = revenue == null || !(elapsed > 0) ? null : revenue / elapsed;
  return {
    expectedToDate,
    pctOfExpected: share(revenue, expectedToDate),
    behind: revenue == null || expectedToDate == null ? null : expectedToDate - revenue,
    forecast,
    forecastVsTarget: forecast == null || target == null ? null : forecast - target,  // + เกินเป้า / − ขาดเป้า
  };
}

export function salesTargetOf(brandId, month, targets = [], channel = null) {
  const rows = targets.filter((t) => t.brand_id === brandId && t.month === month
    && (channel == null || (t.channel ?? null) === channel));
  if (rows.length === 0) return null;
  return rows.reduce((n, t) => n + t.amount, 0);   /* ไม่ระบุช่องทาง = รวมทุกช่องทางของแบรนด์ */
}

/** ยอดขายสะสมเดือนนี้เทียบเป้ารวมของแบรนด์ในขอบเขต */
export function adsSalesVsTarget(cards, monthRange, brands, targets = [], today = null) {
  const asOf = (today ?? monthRange.end).slice(0, 10);
  const month = asOf.slice(0, 7);
  const ids = new Set(brands.map((b) => b.id));
  const scoped = analyticsCards(cards).filter((c) => ids.has(c.brand_id));
  const revenue = adsRevenue(scoped, monthRange);
  const amounts = brands.map((b) => salesTargetOf(b.id, month, targets));
  const target = amounts.some((a) => a == null) || amounts.length === 0
    ? null                                   /* เป้าไม่ครบทุกแบรนด์ = รวมไม่ได้ */
    : amounts.reduce((n, a) => n + a, 0);
  return { revenue, target, pace: budgetPace(revenue ?? 0, target, asOf), complete: revenue != null };
}

/* ---------- ยอดขายรายวัน (สะสม) ---------- */
const dayKey = isoDay;

/** ยอดขายรายวันในช่วง + ยอดสะสม — ไล่ครบทุกวันแม้วันที่ไม่มียอด (เส้นสะสมต้องไม่ขาด) */
export function adsDailyRevenue(cards, range) {
  const byDay = new Map();
  for (const c of adFactRows(cards, range)) {
    const iso = cardAnchorISO(c);
    if (!iso) continue;
    const k = dayKey(iso);
    byDay.set(k, (byDay.get(k) ?? 0) + (c.metrics?.revenue ?? 0));
  }
  const out = [];
  const end = new Date(range.end);
  let cum = 0;
  for (const d = new Date(range.start); d < end; d.setUTCDate(d.getUTCDate() + 1)) {
    const k = dayKey(d.toISOString());
    const revenue = byDay.get(k) ?? 0;
    cum += revenue;
    out.push({ day: k, revenue, cumulative: cum });
  }
  return out;
}

/* ---------- จังหวะทำยอด (เทียบเป้า + เทียบช่วงก่อน) ----------
   แกนหลักคือ "ได้กี่ % ของที่ควรได้ ณ วันนี้" ไม่ใช่ % ของเป้าทั้งเดือน
   เพราะต้นเดือน % ของเป้าย่อมต่ำเสมอ — ดูแล้วตัดสินใจอะไรไม่ได้ */
export function adsSalesPace(cards, monthRange, brands, targets = [], today = null, prevRange = null) {
  const base = adsSalesVsTarget(cards, monthRange, brands, targets, today);
  const ids = new Set(brands.map((b) => b.id));
  const scoped = analyticsCards(cards).filter((c) => ids.has(c.brand_id));
  const daily = adsDailyRevenue(scoped, monthRange);
  const prevDaily = prevRange ? adsDailyRevenue(scoped, prevRange) : [];
  const days = daily.length;
  const revenue = base.revenue;
  const expectedToDate = base.target == null ? null : base.target * base.pace.expected;
  const prevTotal = prevDaily.length ? prevDaily[prevDaily.length - 1].cumulative : null;
  const prevAtSameDay = prevDaily.length ? (prevDaily[Math.min(days, prevDaily.length) - 1]?.cumulative ?? null) : null;
  return {
    ...base,
    days,
    daily,
    prevDaily,
    avgPerDay: days > 0 && revenue != null ? revenue / days : null,
    expectedToDate,
    /** ได้กี่ % ของที่ควรได้ ณ วันนี้ — ตัวเลขหลักบนเกจ */
    pctOfExpected: share(revenue, expectedToDate),
    /** ช้ากว่าแผนเท่าไร (บวก = ยังขาด) */
    behind: revenue == null || expectedToDate == null ? null : expectedToDate - revenue,
    needPerDay: base.pace.remaining == null || base.pace.daysLeft <= 0
      ? null
      : Math.max(0, base.pace.remaining) / base.pace.daysLeft,
    runRate: base.pace.forecast,
    pctOfMonth: base.pace.used,
    prev: {
      total: prevTotal,
      atSameDay: prevAtSameDay,
      delta: revenue == null || prevAtSameDay == null ? null : revenue - prevAtSameDay,
      changePct: change(revenue, prevTotal),
    },
  };
}

/** ป้ายสถานะจังหวะทำยอด — อิง % ของที่ควรได้วันนี้ (สีคู่กับคำเสมอ) */
export function salesPaceStatus(pctOfExpected) {
  if (pctOfExpected == null) return { text: "ยังประเมินไม่ได้", tone: "zinc" };
  if (pctOfExpected >= 1) return { text: "ตามแผน", tone: "emerald" };
  if (pctOfExpected >= 0.85) return { text: "ใกล้เป้า", tone: "amber" };
  return { text: "ช้ากว่าแผน", tone: "rose" };
}

/* ---------- กราฟจังหวะเดือน (สะสมจริง vs เส้นเป้า/งบ + คาดการณ์) ----------
   ตอบ "หลุดแผนตั้งแต่วันไหน · กำลังไล่ทันหรือถ่างออก · งบจะหมดวันไหน"
   monthRange = ตั้งแต่ต้นเดือนถึงวันนี้ (ข้อมูลจริง) · แกนกราฟลากเต็มเดือนเสมอ */
export function adsCompanyPaceChart(cards, monthRange, today, revTarget = null, budget = null) {
  const asOf = today.slice(0, 10);
  const y = Number(asOf.slice(0, 4)), m = Number(asOf.slice(5, 7)), day = Number(asOf.slice(8, 10));
  const daysInMonth = new Date(y, m, 0).getDate();
  const elapsed = Math.min(Math.max(day, 1), daysInMonth);
  const revDaily = adsDailyRevenue(cards, monthRange);
  const spendDaily = adsDailySeries(cards, monthRange);
  let sc = 0;
  const spendCumRaw = spendDaily.map((d) => (sc += d.spend ?? 0));
  const fill = (raw) => Array.from({ length: daysInMonth }, (_, i) =>
    (i < elapsed ? raw[Math.min(i, raw.length - 1)] ?? 0 : null));
  const revCum = fill(revDaily.map((d) => d.cumulative));
  const spendCum = fill(spendCumRaw);
  /* เส้นคาดการณ์ต่อจากจุดจริงวันนี้ (run-rate เชิงเส้น) — เริ่มที่วันนี้เพื่อให้เส้นต่อกัน */
  const proj = (cum) => {
    const last = cum[elapsed - 1] ?? 0;
    const avg = last / elapsed;
    return Array.from({ length: daysInMonth }, (_, i) =>
      (i < elapsed - 1 ? null : last + avg * (i - (elapsed - 1))));
  };
  const revProj = proj(revCum);
  const spendProj = proj(spendCum);
  const targetLine = revTarget == null ? null
    : Array.from({ length: daysInMonth }, (_, i) => revTarget * ((i + 1) / daysInMonth));
  const budgetLine = budget == null ? null : Array.from({ length: daysInMonth }, () => budget);
  /* วันงบหมด — วันแรกที่สะสมจริง (หรือคาดการณ์) ถึงเพดานงบ */
  let exhaustDay = null;
  if (budget != null && budget > 0) {
    for (let i = 0; i < daysInMonth; i++) {
      const v = i < elapsed ? spendCum[i] : spendProj[i];
      if (v != null && v >= budget) { exhaustDay = i + 1; break; }
    }
  }
  return {
    days: Array.from({ length: daysInMonth }, (_, i) => i + 1),
    daysInMonth, elapsed,
    revCum, spendCum, revProj, spendProj, targetLine, budgetLine, exhaustDay,
  };
}

/* ---------- สัดส่วนค่าแอดตามแบรนด์ (แถบแบ่งสี) ----------
   part-to-whole ≤5 ชิ้น · ตัดแบรนด์ที่ยังไม่ใช้เงิน · เลขจริงอยู่ที่ legend ไม่ใช่ในแถบ */
export function adsSpendShareByBrand(brandRows) {
  const rows = brandRows.filter((r) => r.spend > 0).sort((a, b) => b.spend - a.spend);
  const total = rows.reduce((n, r) => n + r.spend, 0);
  return {
    total,
    rows: rows.map((r) => ({ id: r.id, name: r.name, color: r.color, spend: r.spend, share: share(r.spend, total) })),
  };
}

/* ---------- สรุประดับบริษัท (แถวบนสุด) ----------
   คิดต่อจากแถวของ adsByBrandChannel โดยตรง — เลขหัวกับเลขรายแบรนด์มาจากก้อนเดียวกัน ไม่มีทางเหลื่อม
   เป้า/งบ "รวมไม่ได้" ถ้าบางแบรนด์ยังไม่ตั้ง (รวมเฉพาะที่กรอกแล้วจะทำให้ % เพี้ยน) */
export function adsCompanySummary(brandRows, today) {
  const asOf = today.slice(0, 10);
  const total = (pick) => brandRows.reduce((n, r) => n + (pick(r) ?? 0), 0);
  const allOrNull = (pick) => (brandRows.length > 0 && brandRows.every((r) => pick(r) != null)
    ? brandRows.reduce((n, r) => n + pick(r), 0)
    : null);
  const revenue = brandRows.some((r) => r.revenue == null) ? null : total((r) => r.revenue);
  const spend = total((r) => r.spend);
  const revTarget = allOrNull((r) => r.revTarget);
  const budget = allOrNull((r) => r.budget);
  const prevRevenue = allOrNull((r) => r.prevRevenue);
  const prevSpend = allOrNull((r) => r.prevSpend);
  /* กลุ่มสถานะจังหวะทำยอด — ปัญหาขึ้นก่อน (rose → amber → emerald → zinc) ข้ามกลุ่มว่าง */
  const byTone = new Map();
  for (const r of brandRows) {
    const st = salesPaceStatus(r.revPace?.pctOfExpected ?? null);
    if (!byTone.has(st.tone)) byTone.set(st.tone, { ...st, brands: [] });
    byTone.get(st.tone).brands.push({ id: r.id, name: r.name, color: r.color, logo: r.logo });
  }
  const revPace = budgetPace(revenue, revTarget, asOf); // expectedSpend = ควรได้ ณ วันนี้ · vsPace = นำ/ตามแผนกี่บาท
  return {
    brands: brandRows.length,
    revenue, revTarget,
    revPct: share(revenue, revTarget),
    revPace,
    /* ได้กี่ % ของที่ควรได้ ณ วันนี้ — เลขเดียวกับเกจรายแบรนด์ แต่คิดจากยอดรวม */
    revPctOfExpected: share(revenue, revPace.expectedSpend),
    prevRevenue,
    revChangePct: change(revenue, prevRevenue),
    prevSpend,
    spendChangePct: change(spend, prevSpend),
    spend, budget,
    pace: budgetPace(spend, budget, asOf),
    byStatus: ["rose", "amber", "emerald", "zinc"].map((t) => byTone.get(t)).filter(Boolean),
  };
}

/* ---------- เกณฑ์ตัดสินใจ Scale / Fix / Stop ----------
   ตั้งไว้ที่เดียว ปรับได้เมื่อเกณฑ์ธุรกิจเปลี่ยน — หน้าจอไม่ตัดสินเอง */
export const ACTION_RULES = {
  scaleRoas: 3,          // ROAS ตั้งแต่นี้ = ของดี ควรเติมงบ
  fixRoas: 2,            // ต่ำกว่านี้ = ยังไม่คุ้ม ต้องแก้ก่อนเติมเงิน
  stopRoas: 1,           // ต่ำกว่านี้ = จ่ายมากกว่าที่ได้กลับ ควรหยุด
  wasteSpend: 500,       // ใช้เงินเกินนี้แล้วยังไม่มีผลลัพธ์เลย = หยุด
  highCpl: 500,          // ต้นทุนต่อผลลัพธ์สูงกว่านี้ = ต้องแก้
  fatigueFreq: 2.5,      // คนกลุ่มเดิมเห็นซ้ำเกินนี้ = เริ่มล้า
  fatigueCtrDrop: 0.25,  // CTR ครึ่งหลังตกจากครึ่งแรกเกินนี้ = เริ่มล้า
  fatigueMinImpressions: 1000, // แต่ละครึ่งต้องเห็นอย่างน้อยเท่านี้ CTR ตกถึงนับ — ตัวเลขน้อยแกว่งเกิน 25% ได้เอง (เคยติดธงล้า 24 แคมเปญ)
  fatigueSpendShare: 0.5,      // แคมเปญล้าเมื่อครีเอทีฟที่ล้ากินค่าแอดเกินสัดส่วนนี้ ไม่ใช่ชิ้นเล็กชิ้นเดียว
};

/** ตัดสินว่าควรทำอะไรต่อ — คืนทั้งคำสั่ง เหตุผล และสิ่งที่ควรลงมือ */
export function decideAction(row, rules = ACTION_RULES) {
  const { spend, leads, roas, cpl, fatigue, complete } = row;
  if (!complete) {
    return { action: "ข้อมูลไม่ครบ", tone: "zinc", rank: 2,
      why: "ยังกรอกผลลัพธ์ไม่ครบ", next: "เติมข้อมูลผลลัพธ์ให้ครบก่อน ค่อยตัดสินใจ" };
  }
  if (spend > rules.wasteSpend && leads === 0) {
    return { action: "Stop", tone: "rose", rank: 4,
      why: `ใช้เงินไปแล้ว ${fmtMoney(spend)} ยังไม่ได้ผลลัพธ์เลย`,
      next: "ปิดตัวนี้ แล้วย้ายงบไปตัวที่ยังได้ผล" };
  }
  if (roas != null && roas < rules.stopRoas) {
    return { action: "Stop", tone: "rose", rank: 4,
      why: `ROAS ${fmtNum(roas, 2)}× — ได้กลับน้อยกว่าที่จ่าย`, next: "ปิดก่อน แล้วตรวจว่ากลุ่มเป้าหมายหรือข้อเสนอผิดตรงไหน" };
  }
  if (fatigue) {
    return { action: "Fix", tone: "amber", rank: 3,
      why: "คนกลุ่มเดิมเห็นซ้ำจน CTR ตก", next: "เปลี่ยนชิ้นงานใหม่ หรือขยายกลุ่มเป้าหมาย" };
  }
  if (roas != null && roas < rules.fixRoas) {
    return { action: "Fix", tone: "amber", rank: 3,
      why: `ROAS ${fmtNum(roas, 2)}× — ยังไม่ถึงจุดคุ้ม`, next: "ลองแก้ข้อเสนอหรือหน้าปลายทางก่อนเติมงบ" };
  }
  if (cpl != null && cpl > rules.highCpl) {
    return { action: "Fix", tone: "amber", rank: 3,
      why: `ต้นทุนต่อผลลัพธ์ ${fmtMoney(cpl)} สูงกว่าเกณฑ์`,
      next: "แคบกลุ่มเป้าหมาย หรือเปลี่ยนชิ้นงานให้ตรงคนมากขึ้น" };
  }
  if (roas != null && roas >= rules.scaleRoas) {
    return { action: "Scale", tone: "emerald", rank: 1,
      why: `ROAS ${fmtNum(roas, 2)}× — คุ้มกว่าเกณฑ์`, next: "เติมงบทีละน้อย แล้วดูว่า CPL ยังนิ่งไหม" };
  }
  return { action: "ติดตาม", tone: "zinc", rank: 0, why: "ผลอยู่ในช่วงปกติ", next: "ดูต่ออีก 2–3 วัน ยังไม่ต้องแตะ" };
}

/* ---------- ครีเอทีฟ: ตัวไหนเวิร์ค · ควรทำอะไรต่อ ----------
   จับกลุ่มตามชิ้นงานจริง (แบรนด์ × แพลตฟอร์ม × ครีเอทีฟ) เพราะนั่นคือหน่วยที่ลงมือแก้ได้
   "เริ่มล้า" ดูจากความถี่สูง หรือ CTR ครึ่งหลังตกจากครึ่งแรก */
/** คีย์ของ "เฉลี่ยแบรนด์" = แบรนด์ × แพลตฟอร์ม (อาร์ตเคาะ 27 ก.ย.) — ผลลัพธ์ต่างแพลตฟอร์มคนละชนิด เฉลี่ยรวมกันเพี้ยน
    และไม่ขยับตามตัวกรองช่องทาง → หน้าแคมเปญกับหน้า Creative ได้ตัวเลขเดียวกันเสมอ */
export const cplKey = (brandId, platform) => `${brandId}|${platform}`;

/** ค่าเฉลี่ย CPL ต่อแบรนด์ × แพลตฟอร์ม (ชุดเดียวทั้งระบบ — ตรวจรอบละเอียด 26 ก.ย.)
    Σค่าแอด ÷ Σผลลัพธ์ นับเฉพาะการ์ดที่รู้ทั้งค่าแอดและผลลัพธ์ · ไม่มีผลลัพธ์เลย = null
    ใช้ทั้งหน้าแคมเปญ มุมกลุ่มเป้าหมาย คลัง Creative และการ์ดในแผงแคมเปญ → ป้าย "เฉลี่ยแบรนด์" หมายถึงตัวเลขเดียวกันทุกที่ */
export function brandCplIndex(cards, range) {
  const sum = new Map();
  for (const c of adFactRows(cards, range)) {
    const m = c.metrics ?? {};
    if (m.spend == null || m.leads == null) continue;
    const key = cplKey(c.brand_id, adPlatformOf(c));
    const t = sum.get(key) ?? { spend: 0, leads: 0 };
    t.spend += Number(m.spend) || 0; t.leads += Number(m.leads) || 0;
    sum.set(key, t);
  }
  return new Map([...sum].map(([id, t]) => [id, t.leads > 0 ? t.spend / t.leads : null]));
}

/** roasFromMeta = false (ข้อมูลจริง): คำแนะนำไม่ใช้ ROAS ของ Meta (ชิ้นทักแชท Meta แทบไม่เห็นยอดขาย) — หลักเดียวกับหน้าแคมเปญ
    แต่เทียบ CPL กับค่าเฉลี่ยแบรนด์แทน · ตัวเลข ROAS ยังคืนตามจริงเพื่อแสดง (อาร์ตเคาะ 26 ก.ย.) */
export function adsCreativeRows(cards, range, brands = [], rules = ACTION_RULES, { roasFromMeta = true, brandCpl = null } = {}) {
  const names = new Map(brands.map((b) => [b.id, b.name]));
  const mid = new Date((new Date(range.start).getTime() + new Date(range.end).getTime()) / 2).toISOString();
  const acc = new Map();
  for (const c of adFactRows(cards, range)) {
    const asset = creativeAssetOf(c.creative_data ?? c.ad_creative);
    /* แถวค่าแอดทั้งบัญชี (ไฟล์/ระดับ account) ไม่มีโฆษณา ไม่มีชื่อ ไม่มีรูป — ไม่ใช่ชิ้นงาน
       เดิมรวมกันเป็นการ์ด "ไม่ระบุชิ้นงาน · ยังไม่มีภาพ" ที่รอรูปไม่มีวันมา (อาร์ตเจอ 10 ธ.ค. 69) · ยอดยังนับในภาพรวม/ช่องทางตามเดิม */
    if (!asset && !c.creative && !c.ad_id && !c.brief?.creative) continue;
    const creative = c.creative ?? asset?.name ?? c.brief?.creative ?? "ไม่ระบุชิ้นงาน";
    const platform = adPlatformOf(c);
    /* ชื่อโฆษณาซ้ำกันได้ จึงยึดโพสต์จริงก่อน แล้วค่อย Meta creative/ad id
       mock เก่าที่ไม่มี id จึงค่อยรวมตามชื่อ */
    const stableId = asset?.storyId
      ? `${asset.connectionId ?? c.connection_id ?? ""}:story:${asset.storyId}`
      : asset?.instagramMediaId
        ? `${asset.connectionId ?? c.connection_id ?? ""}:instagram:${asset.instagramMediaId}`
        : asset?.creativeId
        ? `${asset.connectionId ?? c.connection_id ?? ""}:creative:${asset.creativeId}`
        : (asset?.adId || c.ad_id)
          ? `${asset?.connectionId ?? c.connection_id ?? ""}:ad:${asset?.adId ?? c.ad_id}`
          : `name:${creative}`;
    const key = `${c.brand_id}|${platform}|${stableId}`;
    let row = acc.get(key);
    if (!row) {
      row = {
        key, creative, platform, brandId: c.brand_id, brand: names.get(c.brand_id) ?? c.brand_id,
        campaigns: new Set(), resultEvents: new Set(), resultLabels: new Set(), currencies: new Set(), asset,
        spend: 0, leads: 0, revenue: 0, purchases: undefined, impressions: 0, clicks: 0, linkClicks: null, linkImpressions: 0, linkSpend: 0, reach: 0,
        early: { imp: 0, clk: 0 }, late: { imp: 0, clk: 0 }, complete: true, byCampaign: new Map(), spendDays: new Set(),
      };
      acc.set(key, row);
    }
    // Several ads can share one post. Use the freshest available rendition of that post.
    if (asset && asset !== row.asset) {
      const hasImage = Boolean(asset.media?.length);
      const hadImage = Boolean(row.asset?.media?.length);
      const newer = (Date.parse(asset.statusAt) || 0) > (Date.parse(row.asset?.statusAt) || 0);
      if (!row.asset || (hasImage !== hadImage ? hasImage : newer)) row.asset = asset;
    }
    if (!asset && platform === "Meta Ads" && c.connection_id && c.ad_id)
      row.mediaLookup = { connectionId: c.connection_id, adId: c.ad_id };
    const m = c.metrics ?? {};
    if (m.spend == null || m.leads == null) row.complete = false;   // รายได้ไม่รู้ ≠ ไม่ครบ (แค่ ROAS เป็น null) — ชุด A 26 ก.ย.
    const campName = c.campaign ?? c.brief?.campaign ?? "ไม่ระบุแคมเปญ";
    row.campaigns.add(campName);
    /* ยอดแยกตามแคมเปญ — หน้าต่างครีเอทีฟแสดง "อยู่ใน N แคมเปญ" (สเปก 2026-09-25) · กติกา null เหมือนยอดรวมของชิ้น */
    let pc = row.byCampaign.get(campName);
    if (!pc) { pc = { campaign: campName, spend: 0, leads: 0, revenue: 0, purchases: undefined, impressions: 0, clicks: 0, linkClicks: null, linkImpressions: 0, adsets: new Set(), status: null, statusAt: null }; row.byCampaign.set(campName, pc); }
    pc.spend += m.spend ?? 0;
    pc.leads += m.leads ?? 0;
    pc.revenue = pc.revenue == null || m.revenue == null ? null : pc.revenue + m.revenue;
    pc.purchases = pc.purchases === null || m.purchases == null ? null : (pc.purchases ?? 0) + m.purchases;
    pc.impressions = addMetric(pc.impressions, m.impressions);
    pc.clicks = addMetric(pc.clicks, m.clicks);
    /* คลิกลิงก์: นับเฉพาะวันที่ Meta ส่งมา · ไม่มีเลยทั้งแถว = null (ห้ามเดาจากคลิกทั้งหมด) — สเปก 2026-09-26 */
    if (m.link_clicks != null) {   // ตัวหารนับเฉพาะวันที่มีข้อมูลคลิกลิงก์ (ชุด A ข้อ 15)
      pc.linkClicks = (pc.linkClicks ?? 0) + m.link_clicks; pc.linkImpressions = addMetric(pc.linkImpressions, m.impressions);
      row.linkClicks = (row.linkClicks ?? 0) + m.link_clicks; row.linkImpressions = addMetric(row.linkImpressions, m.impressions); row.linkSpend = addMetric(row.linkSpend, m.spend);
    }
    if (c.ad_group) pc.adsets.add(c.ad_group);
    // โพสต์เดียวอาจอยู่หลายชุดโฆษณาในแคมเปญเดียว — มีตัวไหนเปิด = ถือว่าเปิดในแคมเปญนั้น
    if (asset?.status && (pc.status == null || asset.status === "ACTIVE")) { pc.status = asset.status; pc.statusAt = asset.statusAt ?? null; }
    if (c.result_verified === false) row.unverified = true;
    if (c.result_event ?? m.result_event) row.resultEvents.add(c.result_event ?? m.result_event);
    if (c.result_label ?? m.result_label) row.resultLabels.add(c.result_label ?? m.result_label);
    if (c.currency) row.currencies.add(c.currency);
    row.spend += m.spend ?? 0;
    row.leads += m.leads ?? 0;
    if ((m.spend ?? 0) > 0) row.spendDays.add(String(cardAnchorISO(c) ?? "").slice(0, 10));
    row.revenue = row.revenue == null || m.revenue == null ? null : row.revenue + m.revenue;
    // การซื้อ: แถวไหนไม่รู้ (บัญชีไม่วัด) ทั้งชิ้น = ไม่รู้ ไม่ใช่ 0 (กติกาเดียวกับยอด)
    row.purchases = row.purchases === null || m.purchases == null ? null : (row.purchases ?? 0) + m.purchases;
    row.impressions = addMetric(row.impressions, m.impressions);
    row.clicks = addMetric(row.clicks, m.clicks);
    row.reach = addMetric(row.reach, m.reach);
    const half = (cardAnchorISO(c) ?? "") < mid ? row.early : row.late;
    half.imp = addMetric(half.imp, m.impressions);
    half.clk = addMetric(half.clk, m.clicks);
  }
  const rows = [...acc.values()].map(({ early, late, campaigns, resultEvents, resultLabels, currencies, byCampaign, spendDays, ...row }) => {
    const comparable = row.complete && !row.unverified && resultEvents.size <= 1 && resultLabels.size <= 1 && currencies.size <= 1;
    const ctr = share(row.clicks, row.impressions);
    const ctrEarly = share(early.clk, early.imp), ctrLate = share(late.clk, late.imp);
    const ctrDrop = ctrEarly == null || ctrLate == null || ctrEarly === 0 ? null : (ctrEarly - ctrLate) / ctrEarly;
    const enoughVolume = early.imp >= (rules.fatigueMinImpressions ?? 0) && late.imp >= (rules.fatigueMinImpressions ?? 0);
    /* reach รายวันบวกข้ามวันไม่ได้ในความหมาย unique reach ทั้งช่วง
       อัตรานี้จึงเป็นค่าเฉลี่ยรายวันแบบถ่วงด้วย reach ไม่ใช่ period frequency ของ Meta */
    const frequency = share(row.impressions, row.reach);
    const highFrequency = frequency != null && frequency > rules.fatigueFreq;
    const fallingCtr = enoughVolume && ctrDrop != null && ctrDrop > rules.fatigueCtrDrop;
    const fatigue = highFrequency || fallingCtr;
    const base = {
      ...row,
      campaigns: [...campaigns],
      perCampaign: [...byCampaign.values()].map(({ clicks, adsets, linkImpressions, ...p }) => ({
        ...p, cpl: comparable ? share(p.spend, p.leads) : null, ctr: share(clicks, p.impressions), roas: salesRoas(p.revenue, p.purchases, p.spend),
        linkCtr: share(p.linkClicks, linkImpressions), adsets: [...adsets],
        cpa: p.purchases > 0 ? p.spend / p.purchases : null,
      })).sort((a, b) => b.spend - a.spend),
      resultEvents: [...resultEvents], resultLabels: [...resultLabels], currencies: [...currencies],
      resultLabel: resultLabels.size === 1 ? [...resultLabels][0] : resultLabels.size > 1 ? "ผลลัพธ์หลายแบบ" : "ผลลัพธ์",
      currency: currencies.size === 1 ? [...currencies][0] : currencies.size > 1 ? null : "THB",
      ctr, ctrEarly, ctrLate, ctrDrop, frequency, fatigue, highFrequency, fallingCtr, enoughVolume,
      cpc: share(row.spend, row.clicks),
      linkCtr: share(row.linkClicks, row.linkImpressions), linkCpc: share(row.linkSpend, row.linkClicks),
      cpl: comparable ? share(row.spend, row.leads) : null,
      cpa: row.purchases > 0 ? row.spend / row.purchases : null,
      cpm: row.impressions > 0 ? (row.spend / row.impressions) * 1000 : null,
      roas: salesRoas(row.revenue, row.purchases, row.spend),
    };
    return { ...base, days: spendDays.size, roasFromMeta, ...(roasFromMeta ? decideAction(base, rules) : realCreativeAction({ ...base, days: spendDays.size }, rules)) };
  });
  return (roasFromMeta ? rows : withBrandCplAdvice(rows, brandCpl ?? brandCplIndex(cards, range), rules)).sort((a, b) => b.rank - a.rank || b.spend - a.spend);
}

/* ข้อมูลจริง: เกณฑ์ข้อมูลขั้นต่ำเท่าแคมเปญ (campaignDecision: 3 วัน · 5 ผลลัพธ์ เว้นแต่ใช้เงินเกินเกณฑ์แล้วไม่ได้ผลเลย)
   และไม่ตัดสินด้วย ROAS ของ Meta — ตรวจรอบละเอียด 26 ก.ย.: แคมเปญรัน 2 วันขึ้น "รอข้อมูล" แต่ครีเอทีฟของมันขึ้น "ควรหยุด" */
const CREATIVE_MIN_DAYS = 3, CREATIVE_MIN_LEADS = 5;
function realCreativeAction(row, rules) {
  const noRoas = { ...row, roas: null };
  if (!row.complete) return decideAction(noRoas, rules);
  const wait = { action: "รอข้อมูล", tone: "zinc", rank: 0, why: `รันมา ${row.days} วัน · ผลลัพธ์ ${row.leads}`, next: `รอให้ครบ ${CREATIVE_MIN_DAYS} วัน และ ${CREATIVE_MIN_LEADS} ผลลัพธ์ก่อนตัดสิน` };
  if (row.days < CREATIVE_MIN_DAYS) return wait;
  const wasted = row.spend > rules.wasteSpend && row.leads === 0;
  if (row.leads < CREATIVE_MIN_LEADS && !wasted) return wait;
  const d = decideAction(noRoas, rules);
  // ต้นทุนเกินเกณฑ์ (ไม่ใช่ล้า) แต่ Meta เห็นยอดขายถึงจุดคุ้ม = แพงแต่ขายได้ — กติกาเดียวกับหน้าแคมเปญ (ตรวจรอบ 27 ก.ย. ดึก)
  return d.action === "Fix" && !row.fatigue && creativeSells(row, rules) ? sellsAction(row, d.why) : d;
}
const creativeSells = (row, rules) => row.roas != null && row.roas >= rules.fixRoas;
const sellsAction = (row, costWhy) => ({ action: "Sells", tone: "zinc", rank: 1,
  why: `${costWhy} แต่ Meta เห็นยอดขาย ROAS ${fmtNum(row.roas, 2)}×`, next: "อย่าเพิ่งปิด — เทียบยอดขายจริงของแบรนด์ในหน้าภาพรวมก่อน แล้วค่อยลดต้นทุน" });

/* CPL เทียบค่าเฉลี่ยแบรนด์ — เกณฑ์เดียวกับ campaignDecision (≥ 1.5 เท่า = ควรแก้ · ≤ 0.8 เท่า = ต้นทุนดี)
   แตะเฉพาะชิ้นที่ยัง "ติดตาม" (กฎที่หนักกว่า เช่น ใช้เงินไม่มีผล/ล้า ชนะ) · ผลลัพธ์ < 5 = ตัวเลขน้อยแกว่งง่าย ยังไม่เทียบ */
const CPL_HIGH = 1.5, CPL_STOP = 2.5, CPL_LOW = 0.8, CPL_MIN_LEADS = 5;
function withBrandCplAdvice(rows, brandCpl, rules = ACTION_RULES) {
  return rows.map((r) => {
    const avg = brandCpl.get(cplKey(r.brandId, r.platform)) ?? null;
    if (r.action !== "ติดตาม" || !r.complete || r.cpl == null || !avg || r.leads < CPL_MIN_LEADS) return r;
    const ratio = r.cpl / avg;
    if (ratio >= CPL_HIGH && creativeSells(r, rules)) return { ...r, ...sellsAction(r, `CPL ${fmtMoney(r.cpl)} แพงกว่าเฉลี่ยแบรนด์ ${fmtMoney(avg)} อยู่ ${fmtPct(ratio - 1)}`) };
    // ≥ 2.5 เท่า = ควรหยุด เกณฑ์เดียวกับแคมเปญ (รีวิวโค้ด 28 ก.ย.: แคมเปญขึ้นควรหยุด แต่ครีเอทีฟชิ้นเดียวกันขึ้นแค่ควรแก้)
    if (ratio >= CPL_STOP) return { ...r, action: "Stop", tone: "rose", rank: 4,
      why: `CPL ${fmtMoney(r.cpl)} แพงกว่าเฉลี่ยแบรนด์ ${fmtMoney(avg)} อยู่ ${fmtPct(ratio - 1)}`, next: "ปิดชิ้นนี้ แล้วย้ายงบไปชิ้นที่ CPL ต่ำกว่า" };
    if (ratio >= CPL_HIGH) return { ...r, action: "Fix", tone: "amber", rank: 3,
      why: `CPL ${fmtMoney(r.cpl)} แพงกว่าเฉลี่ยแบรนด์ ${fmtMoney(avg)} อยู่ ${fmtPct(ratio - 1)}`, next: "ย้ายงบไปชิ้นที่ CPL ต่ำกว่า หรือทำชิ้นใหม่แทน" };
    if (ratio <= CPL_LOW) return { ...r, action: "Good", tone: "emerald", rank: 1,
      why: `CPL ${fmtMoney(r.cpl)} ถูกกว่าเฉลี่ยแบรนด์ ${fmtMoney(avg)} อยู่ ${fmtPct(1 - ratio)}`, next: "ทำชิ้นแนวนี้เพิ่ม · ดูยอดขายของแบรนด์ประกอบก่อนเติมงบ" };
    return r;
  });
}


/* ---------- กระดานตัวชี้วัดและแนวโน้ม ----------
   หนึ่งการ์ดต่อหนึ่งตัวชี้วัดของขอบเขต+ช่วงที่เลือก พร้อม series รายวันไว้วาดเส้น
   กติกา: สรุปไม่ได้ = คืน null พร้อม "เหตุผล" เสมอ — ห้ามเดา ห้ามโชว์เลขที่ซ้ำกับการ์ดอื่น */
export function adsMetricBoard(cards, range, prev = null) {
  const build = (r) => {
    const rows = adFactRows(cards, r);
    const metrics = adReportMetrics(rows);
    const resultTypes = [...new Set(metrics.platforms.map(resultLabelOf))];
    /* คนทัก: นับเฉพาะฟิลด์จริง — fallback เป็นลีดจะได้เลขซ้ำกับการ์ด Leads */
    const realInquiry = rows.filter((c) => (c.metrics?.inquiries ?? c.metrics?.chats) != null);
    const inquiry = realInquiry.length === rows.length && rows.length > 0
      ? realInquiry.reduce((n, c) => n + (c.metrics.inquiries ?? c.metrics.chats), 0)
      : null;
    /* CPR: ผลลัพธ์คนละชนิดรวมกันไม่ได้ · เป็นลีดล้วน = เลขเดียวกับ CPL ไม่โชว์ซ้ำ */
    let cpr = null, cprReason = null;
    if (rows.length === 0) cprReason = "ไม่มีรายการในช่วงนี้";
    else if (resultTypes.length > 1) cprReason = "ผลลัพธ์หลายชนิด (ลีด/ออเดอร์/คอนเวอร์ชัน) รวมกันไม่ได้";
    else if (resultTypes[0] === "ลีด") cprReason = "ผลลัพธ์ตอนนี้คือลีดทั้งหมด — ค่าเดียวกับ CPL";
    else {
      const field = resultTypes[0] === "ออเดอร์" ? "orders" : "conversions";
      const results = completeSum(rows, c => c.metrics?.[field]);
      cpr = share(metrics.spend, results);
      if (cpr == null) cprReason = "ข้อมูลผลลัพธ์ยังไม่ครบ";
    }
    return { rows: rows.length, ...metrics, inquiry, cpr, cprReason };
  };
  const now = build(range);
  const before = prev ? build(prev) : null;
  const days = adsDailySeries(cards, range);
  const prevDays = prev ? adsDailySeries(cards, prev) : [];
  const line = (field) => days.map((d) => d[field] ?? null);
  const prevLine = (field) => prevDays.map((d) => d[field] ?? null);
  const empty = now.rows === 0 ? "ไม่มีรายการในช่วงนี้" : null;
  const crossPlatform = "คนอาจซ้ำกันข้ามแพลตฟอร์ม — ดูได้เมื่อเลือกช่องทางเดียว";
  const card = (key, label, thai, sense, fmt, value, over = {}) => ({
    key, label, thai, sense, fmt, value,
    before: before?.[key] ?? null,
    series: line(key), prevSeries: prevLine(key),
    reason: null, ...over,
  });
  return [
    card("spend", "Spend", "เงินโฆษณา", "neutral", "money", now.spend,
      { reason: now.spend == null ? empty ?? "ข้อมูลค่าแอดยังไม่ครบทุกใบ" : null }),
    card("roas", "ROAS", "ผลตอบแทนค่าแอด", "higher", "roas", now.roas,
      { reason: now.roas == null ? empty ?? "ข้อมูลรายได้ยังไม่ครบ สรุปผลตอบแทนไม่ได้" : null }),
    card("inquiry", "Inquiry", "คนทัก", "higher", "int", now.inquiry,
      { series: [], prevSeries: [], reason: now.inquiry == null ? empty ?? "ยังไม่เก็บคนทักแยกจากลีด — กันเลขซ้ำกับ Leads" : null }),
    card("leads", "Leads", "ลีดจากแอด", "higher", "int", now.leads,
      { reason: now.leads == null ? empty ?? "ข้อมูลลีดยังไม่ครบทุกใบ" : null }),
    card("cpl", "CPL", "ต้นทุนต่อลีด", "lower", "money", now.cpl,
      { reason: now.cpl == null ? empty ?? "ยังไม่มีลีดในช่วงนี้" : null }),
    card("cpr", "CPR", "ต้นทุนต่อผลลัพธ์", "lower", "money", now.cpr,
      { series: [], prevSeries: [], reason: now.cprReason }),
    card("ctr", "CTR", "อัตราคลิกทั้งหมด", "higher", "pct2", now.ctr,
      { reason: now.ctr == null ? empty ?? "ไม่มีข้อมูลการแสดงผล/คลิก" : null }),
    card("cpc", "CPC", "ต้นทุนต่อคลิก", "lower", "money", now.cpc,
      { reason: now.cpc == null ? empty ?? "ไม่มีข้อมูลคลิก" : null }),
    card("cpm", "CPM", "ต้นทุนต่อพันครั้งที่เห็น", "lower", "money", now.cpm,
      { reason: now.cpm == null ? empty ?? "ไม่มีข้อมูลการแสดงผล" : null }),
    card("reach", "Reach", "คนเห็นโฆษณา", "neutral", "compact", now.single ? now.reach : null,
      { reason: now.single ? (now.reach == null ? empty ?? "ไม่มีข้อมูล Reach" : null) : crossPlatform }),
    card("frequency", "Frequency", "ความถี่เฉลี่ย", "neutral", "freq", now.frequency,
      { reason: now.frequency == null ? (now.single ? empty ?? "ไม่มีข้อมูล Reach" : crossPlatform) : null }),
    card("impressions", "Impressions", "จำนวนแสดงผล", "neutral", "compact", now.impressions,
      { reason: now.impressions == null ? empty ?? "ไม่มีข้อมูลการแสดงผล" : null }),
    card("clicks", "Clicks", "คลิกทั้งหมด", "higher", "int", now.clicks,
      { reason: now.clicks == null ? empty ?? "ไม่มีข้อมูลคลิก" : null }),
  ];
}

/* ---------- Sale pipeline (แนวนอน) ----------
   ตัวเลขหลักของเส้นทางขาย + ROAS/%Ads พร้อมค่าช่วงก่อนไว้บอก "ดีขึ้น/แย่ลง"
   ใช้ได้ทั้งระดับขอบเขตและรายแบรนด์ — ส่ง cards ที่กรองแล้วเข้ามา */
export function adsSalePipeline(cards, range, prev = null) {
  const f = adsFunnel(cards, range, prev);
  const ratio = (r) => {
    const rows = adFactRows(cards, r);
    const spend = completeSum(rows, (c) => c.metrics?.spend);
    const revenue = adsRevenue(cards, r);
    return { roas: roasOf(revenue, spend), pctAds: share(spend, revenue) };
  };
  const now = ratio(range);
  const before = prev ? ratio(prev) : { roas: null, pctAds: null };
  /* อัตราแปลงจากขั้นก่อน (ขั้นแรกไม่มี) + ขั้นที่แปลงต่ำสุด = จุดที่หล่นแรงสุดของเส้นทางขาย */
  const stageItems = f.stages.map((st, i) => ({
    key: st.key, label: st.label, value: st.value, before: st.before, sense: "higher", fmt: "int",
    conv: i === 0 ? null : st.rate,
  }));
  const withConv = stageItems.filter((s) => s.conv != null);
  const worstKey = withConv.length ? withConv.reduce((a, b) => (b.conv < a.conv ? b : a)).key : null;
  return {
    estimated: f.estimated,
    worstKey,
    items: [
      ...stageItems,
      { key: "roas", label: "ROAS", value: now.roas, before: before.roas, sense: "higher", fmt: "roas" },
      { key: "pctAds", label: "%Ads", value: now.pctAds, before: before.pctAds, sense: "lower", fmt: "pct1" },
    ],
  };
}
