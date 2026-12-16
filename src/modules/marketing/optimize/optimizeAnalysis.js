import { adPlatformOf } from "../adsOverview.js";
import { comparisonCoverage, factDay } from "../campaigns/comparisonCoverage.js";
import { META_RESULT_EVENTS, OPENAI_RESULT_EVENTS } from "../ads/adsConnectorContract.js";

export const channels = { meta: "Meta Ads", openai: "ChatGPT Ads", google: "Google Ads" };
export const groups = {
  check: "ควรตรวจ",
  test: "น่าทดลอง",
  waiting: "รอวัดผล",
  watch: "ติดตาม",
  limited: "ข้อมูลจำกัด",
  off: "หยุดอยู่",
};
export const addDays = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export const bangkok = (now = new Date()) => new Date(+now + 7 * 3600000).toISOString().slice(0, 10);
export const windowOf = (today, days) => ({
  today,
  days,
  start: addDays(today, -days),
  end: addDays(today, -1),
  before: addDays(today, -2 * days),
  until: addDays(today, -days - 1),
});
const fmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
export const num = (n) => !Number.isFinite(n) ? "—" : n !== 0 && Math.abs(n) < 0.01 ? "<0.01" : fmt.format(n);
export const cash = (n, currency = "THB") =>
  !Number.isFinite(n) ? "—" : (currency === "THB" ? "฿" : currency + " ") + num(n);
const divide = (a, b, m = 1) => Number.isFinite(a) && b > 0 ? a / b * m : null;
export const delta = (now, then) => now != null && then > 0 ? 100 * (now - then) / then : null;
export const percent = (n) => n == null ? "—" : (n > 0 ? "+" : "") + num(n) + "%";
const sum = (rows, key) =>
  rows.length && rows.every((r) => Number.isFinite(r[key]) && r[key] >= 0) ? rows.reduce((n, r) => n + r[key], 0) : null;
export function measure(rows) {
  const [spend, results, clicks, impressions] = ["spend", "results", "clicks", "impressions"].map((k) => sum(rows, k));
  return {
    spend,
    results,
    clicks,
    impressions,
    count: new Set(rows.map((r) => r.day)).size,
    provisional: rows.some((r) => r.provisional),
    cost: divide(spend, results),
    ctr: divide(clicks, impressions, 100),
    cpc: divide(spend, clicks),
    cpm: divide(spend, impressions, 1000),
    per100: divide(results, clicks, 100),
  };
}

export const eventOf = (provider, key) => {
  if (provider === "google") return "Conversion";
  if (provider === "meta" && key === "messaging_conversation_started_7d") return "เริ่มแชท";
  return (provider === "meta" ? META_RESULT_EVENTS : OPENAI_RESULT_EVENTS).find(([k]) => k === key)?.[1];
};
export function googleMatch(report, connection, w) {
  const account = report?.connection;
  return Boolean(
    connection?.id && report?.connected && account?.id === connection.id &&
      [account.provider, connection.provider].every((p) => !p || p === "google") &&
      (!account.brand_id || account.brand_id === connection.brand_id) &&
      (!account.external_account_id || String(account.external_account_id) === String(connection.external_account_id)) &&
      report.range?.startDate === w.start && report.range.endDate === w.end,
  );
}
export function googleDaily(report, connection, w) {
  if (!googleMatch(report, connection, w)) return null;
  const rows = report.result?.daily?.rows;
  if (report.result?.daily?.error || !Array.isArray(rows)) return null;
  const keys = new Set();
  for (const r of rows) {
    const key = JSON.stringify([String(r?.id), r?.day]);
    if (!r?.id || !Number.isFinite(Date.parse(r.day)) || addDays(r.day, 0) !== r.day ||
      r.day < w.before || r.day > w.end || keys.has(key) ||
      [r.spend, r.conversions].some((n) => !Number.isFinite(n) || n < 0) ||
      [r.clicks, r.impressions].some((n) => n != null && (!Number.isFinite(n) || n < 0))) return null;
    keys.add(key);
  }
  return rows.map((r) => ({
    source: "google",
    connection_id: connection.id,
    account_id: connection.external_account_id,
    brand_id: connection.brand_id,
    campaign_id: String(r.id),
    campaign: r.name,
    fact_date: r.day,
    currency: connection.currency,
    metrics: { ...r, leads: r.conversions },
    liveStatus: r.status,
    live: true,
  }));
}

const investigate = {
  google: "ตรวจการนับ Conversion และเทียบคำค้นจริงกับข้อเสนอและหน้าแรกที่เข้า",
  meta: "เทียบผลที่ Meta นับกับรายการที่ทีมได้รับ แล้วตรวจชิ้นงานและปลายทาง",
  openai: "ทดสอบลิงก์ LINE โทร หรือฟอร์ม ตรวจว่า Pixel ส่งเพียงครั้งเดียวต่อการกด",
};
function checkResult(r) {
  if (r.provider === "meta") {
    if (r.event === "messaging_conversation_started_7d") return "เทียบแชทที่ได้รับกับยอดที่ Meta นับ แล้วตรวจข้อความแรก";
    if (r.event === "lead" || r.event === "onsite_conversion.lead_grouped") return "เทียบ Lead ที่ทีมได้รับกับยอดที่ Meta นับ แล้วทดสอบการส่งข้อมูล";
  }
  return investigate[r.provider];
}
const creative = {
  meta: "ลองเปลี่ยนภาพหรือประโยคเปิดหนึ่งอย่าง คงกลุ่มเดิม แล้วเทียบ CTR และต้นทุนต่อผล",
  google: "ลองเขียนหัวโฆษณาให้ตรงเจตนาค้นหนึ่งกลุ่ม คงหน้าเดิม แล้วเทียบ CTR และต้นทุนต่อผล",
  openai: "ลองเปลี่ยนหัวข้อให้เจาะปัญหาของผู้ถาม คงปลายทางเดิม แล้วเทียบ CTR และต้นทุนต่อผล",
};
// Triage rules, not statistical significance. No budget instruction derives from a platform event.
function diagnose(r, w) {
  const { now: a, prev: b, provider: p, change, latest } = r;
  const result = (group, title, action) => ({ group, title, action });
  if (r.syncHeld) return result("limited", r.sourceIssue, "ตรวจรายงานต้นทางแล้วดึงช่วงนี้ใหม่ก่อนประเมินผล");
  if (r.sourceIssue) {
    const zero = a.count === w.days && !a.provisional && !r.stale && a.spend > 0 && a.results === 0;
    return result(zero ? "check" : "limited", r.sourceIssue,
      (zero ? "จ่ายแล้วได้ 0 ผลในข้อมูลที่แสดง · " : "") +
      (r.liveOnly ? "ใช้ดูยอดรายงานเท่านั้น" : "แสดงยอดซิงก์ · ตรวจแหล่งข้อมูลก่อนสรุปผล"));
  }
  if (latest.status && ["PAUSED", "REMOVED", "DELETED", "ARCHIVED", "CAMPAIGN_PAUSED"].includes(latest.status)) {
    return result("off", "แคมเปญหยุดอยู่", "ใช้ผลย้อนหลังเป็นข้อมูลอ้างอิง ตรวจสถานะในบัญชีก่อนวางแผนใหม่");
  }
  if (r.rows.some((f) => f.unverified && f.day >= w.start)) {
    return result(
      "limited",
      "ยืนยันชนิดผลของ " + channels[p] + " ไม่ครบ",
      "ตรวจชนิดผลลัพธ์ที่บันทึกไว้ในรอบซิงก์ของแต่ละวันก่อนรวมผลหรือเทียบต้นทุน",
    );
  }
  if (!r.complete) {
    return result(
      "limited",
      r.stale ? "ต้องตรวจสถานะการซิงก์" : a.provisional ? "มีข้อมูลวันที่ยังไม่เต็มวัน"
        : a.count < w.days ? `พบข้อมูล ${a.count} จาก ${w.days} วัน` : "ข้อมูลผลลัพธ์หรือต้นทุนไม่ครบ",
      "ดูวันที่มีข้อมูลและการตั้งค่าเหตุการณ์ก่อน วันที่ไม่มีแถวอาจหยุดส่งโฆษณาหรือยังไม่ซิงก์",
    );
  }
  if (latest.learning) return result("watch", "Meta อยู่ระหว่างเรียนรู้", "รอให้พ้นช่วงเรียนรู้แล้ววัดใหม่ เก็บชิ้นงานและกลุ่มเดิมไว้เทียบ");
  if (!a.spend) return result("watch", "ยังไม่พบค่าใช้จ่าย", "ตรวจสถานะการส่งโฆษณาและวันที่เริ่มรัน");
  if (a.results === 0) {
    return result("check", `ใช้ ${cash(a.spend, r.currency)} แพลตฟอร์มนับได้ 0 ผล`, checkResult(r) + " ผลอาจเข้าย้อนหลัง");
  }
  if (r.previousEventIssue) {
    return result("limited", r.previousEventIssue, "ตรวจชนิดผลในประวัติการซิงก์ แล้วเลือกช่วงที่นับเหตุการณ์เดียวกัน");
  }
  if (!r.comparable) {
    return result("limited", "ฐานเปรียบเทียบยังไม่ครบ", "ตรวจช่วงก่อนหน้าและวันเริ่มแคมเปญ ลองเปลี่ยนเป็นช่วงสั้นที่มีข้อมูลครบ");
  }
  if (Math.min(a.results, b.results) < 10 || b.cost <= 0) {
    return result("watch", "ฐานผลลัพธ์ยังน้อย", "ขยายช่วงดูข้อมูลหรือรอให้มีอย่างน้อย 10 ผลทั้งสองช่วง แล้วตรวจคุณภาพกับทีมขาย");
  }
  if (change >= 20) {
    const ctr = delta(a.ctr, b.ctr), cpc = delta(a.cpc, b.cpc), rate = delta(a.per100, b.per100);
    if (rate != null && rate <= -15) return result("check", "ต้นทุนสูงขึ้น ผลต่อ 100 คลิกลดลง", checkResult(r));
    if (ctr != null && ctr <= -15) return result("check", "ต้นทุนสูงขึ้น อัตราคลิกลดลง", creative[p]);
    if (cpc >= 15) {
      return result(
        "check",
        "ต้นทุนต่อคลิกสูงขึ้นพร้อมต้นทุนต่อผล",
        "แยกดูตำแหน่งแสดงผลและกลุ่มเป้าหมายที่คลิกแพงขึ้น คงข้อเสนอเดิมเพื่อเทียบผล",
      );
    }
    return result("check", "ต้นทุนต่อผลสูงขึ้น", checkResult(r));
  }
  if (change <= -20 && a.results >= b.results) {
    return result(
      "test",
      "ต้นทุนต่อผลลดลง ปริมาณไม่ลด",
      "สุ่มตรวจคุณภาพกับทีมขายก่อน แล้วทดสอบข้อเสนอเดียวกันกับอีกกลุ่ม วัดทั้งต้นทุนต่อผลและงานที่ปิดได้",
    );
  }
  if (delta(a.results, b.results) <= -20) {
    return result("watch", "จำนวนผลลัพธ์ลดลง", "เทียบการใช้เงินและจำนวนครั้งที่แสดงก่อน ตรวจว่าโฆษณาถูกจำกัดการส่งหรือไม่");
  }
  return result("watch", "ยังไม่มีสัญญาณชัดให้เปลี่ยน", "คงเงื่อนไขเดิม เก็บคุณภาพผลลัพธ์และตรวจซ้ำในรอบถัดไป");
}

// Runs arrive newest first. A backfill can replace an earlier event definition.
export function eventDays(runs, account, w) {
  const events = new Map();
  for (const r of runs) {
    if (r.connection_id !== account || r.range_to < w.before || r.range_from > w.end) continue;
    for (let day = w.before; day <= w.end; day = addDays(day, 1)) {
      if (!events.has(day) && day >= r.range_from && day <= r.range_to) events.set(day, r.lead_event);
    }
  }
  return events;
}

export function staleConnection(link, today) {
  if (!link) return false;
  const lastSync = Date.parse(link.last_success_at);
  return link.status !== "connected" || !!link.last_error_code || !Number.isFinite(lastSync) ||
    lastSync < Date.parse(today + "T00:00:00+07:00");
}

export function campaignFacts({ cards, connections = [], snapshots = [], brands, w, demo = false, coverage = [] }) {
  const buckets = new Map(), facts = [], budgets = new Map(), runs = new Map();
  const conn = new Map((connections ?? []).map((c) => [c.id, c]));
  const names = new Map(brands.map((b) => [b.id, b.name]));
  for (const s of snapshots) {
    const key = JSON.stringify([s.connection_id, String(s.campaign_id)]);
    if (!budgets.has(key) || s.observed_at > budgets.get(key).observed_at) budgets.set(key, s);
  }
  for (const c of cards) {
    if (!names.has(c.brand_id) || (demo && c.track !== "project")) continue;
    const provider = demo ? Object.keys(channels).find((p) => channels[p] === adPlatformOf(c)) : c.source;
    const day = demo ? factDay(c) : c.fact_date;
    if (!Object.hasOwn(channels, provider) || !day || day < w.before || day > w.end) continue;
    const m = c.metrics ?? {},
      currency = c.currency ?? "THB",
      id = String(c.campaign_id || (demo && (c.campaign ?? c.brief?.campaign)) || (demo ? "ไม่ระบุแคมเปญ" : ""));
    const account = c.connection_id ?? c.account_id ?? (demo ? "demo" : null), brandId = c.brand_id;
    const event = provider === "google" ? "conversions" : c.result_event ?? m.result_event;
    const unit = eventOf(provider, event) ?? (demo ? "ผลตัวอย่าง" : null);
    const checkRun = !demo && provider === "openai" && c.result_verified == null && !c.account_level;
    if (checkRun && !runs.has(account)) runs.set(account, eventDays(coverage, account, w));
    const unverified = c.result_verified === false || (checkRun && (!event || runs.get(account).get(day) !== event));
    const fact = {
      day,
      sourceIssue: c.sourceIssue,
      syncHeld: c.syncHeld,
      provisional: c.provisional,
      spend: m.spend,
      clicks: m.clicks,
      impressions: m.impressions,
      results: unverified ? null : m.leads,
      event,
      unit,
      provider,
      currency,
      id,
      ad: c.ad_id,
      creative: c.creative,
      reach: m.reach,
      story: c.creative_data?.storyId,
      format: c.creative_data?.format,
      adStatus: c.creative_data?.status,
      adChecked: c.creative_data?.statusAt,
      unverified,
    };
    facts.push(fact);
    if (!id || (!demo && !account)) continue;
    const key = JSON.stringify([provider, brandId, account, id, event, currency]);
    if (!buckets.has(key)) {
      const link = conn.get(account), budget = provider === "meta" && budgets.get(JSON.stringify([account, id]));
      const fresh = budget && Date.parse(budget.observed_at) >= Date.parse(w.end + "T00:00:00+07:00");
      buckets.set(key, {
        key,
        provider,
        id,
        brandId,
        brand: names.get(brandId),
        liveOnly: !!c.live,
        account,
        accountId: c.account_id,
        event,
        unit,
        currency,
        stale: !c.live && staleConnection(link, w.today),
        latest: {
          status: c.liveStatus || (fresh && (budget.effective_status ?? budget.status)),
          learning: fresh && budget.learning,
        },
        rows: [],
        name: c.campaign || id,
      });
    }
    const item = buckets.get(key);
    if (!item.last || day > item.last) {
      item.last = day;
      item.name = c.campaign || c.brief?.campaign || id;
    }
    item.rows.push(fact);
  }
  return { facts, all: [...buckets.values()] };
}

export function analyze(input) {
  const { w } = input;
  const { facts, all } = campaignFacts(input);
  // Calendar comparisons (e.g. month-to-date) can leave a gap between windows.
  const prior = new Map();
  const campaign = (r) => JSON.stringify([r.provider, r.brandId, r.account, r.id, r.currency]);
  for (const row of all) {
    row.rows = row.rows.filter((f) => f.day <= w.until || f.day >= w.start);
    const key = campaign(row);
    if (!prior.has(key)) prior.set(key, []);
    for (const fact of row.rows) if (fact.day <= w.until) prior.get(key).push(fact);
  }
  const rows = [];
  for (const r of all) {
    const current = r.rows.filter((f) => f.day >= w.start);
    if (!current.length) continue;
    r.now = measure(current);
    const previous = prior.get(campaign(r));
    // Preserve spend and clicks across an event change, never relabel the old results.
    const changed = previous.some((f) => f.event !== r.event || f.unverified);
    if (changed) {
      r.previousEventIssue = previous.some((f) => f.unverified || !f.unit)
        ? "ช่วงก่อนหน้ายืนยันชนิดผลไม่ได้" : "ชนิดผลลัพธ์ต่างกันระหว่างช่วง";
    }
    r.prev = measure(changed ? previous.map((f) => ({ ...f, results: null })) : previous);
    const held = r.rows.find((f) => f.syncHeld);
    r.syncHeld = !!held;
    r.sourceIssue = held?.sourceIssue || r.rows.find((f) => f.sourceIssue)?.sourceIssue;
    r.coverage = comparisonCoverage(w, r.now.count, r.prev.count, r.now.provisional || r.prev.provisional);
    r.complete = !r.sourceIssue && !r.stale && !!r.unit && !r.now.provisional && r.now.count === w.days &&
      r.now.spend != null && r.now.results != null;
    r.comparable = r.complete && !r.previousEventIssue && !r.coverage.issue && r.prev.spend != null && r.prev.results != null;
    r.change = r.comparable ? delta(r.now.cost, r.prev.cost) : null;
    Object.assign(r, diagnose(r, w));
    rows.push(r);
  }
  const rank = Object.keys(groups);
  rows.sort((a, b) =>
    rank.indexOf(a.group) - rank.indexOf(b.group) || a.currency.localeCompare(b.currency) || b.now.spend - a.now.spend
  );
  const totals = Object.keys(channels).map((provider) => {
    const current = facts.filter((f) => f.day >= w.start && f.provider === provider);
    const units = new Set(current.map((f) => f.unit)), currencies = new Set(current.map((f) => f.currency));
    const unit = units.size === 1 && current.every((f) => f.id) ? current[0].unit : null;
    const currency = currencies.size === 1 ? current[0].currency : null;
    const byDay = new Map();
    for (const fact of current) {
      if (!byDay.has(fact.day)) byDay.set(fact.day, []);
      byDay.get(fact.day).push(fact);
    }
    const daily = Array.from({ length: w.days }, (_, i) => sum(byDay.get(addDays(w.start, i)) ?? [], "spend"));
    const campaigns = rows.filter((r) => r.provider === provider);
    const m = measure(current);
    return {
      provider,
      unit,
      currency,
      daily,
      spend: currency ? m.spend : null,
      results: unit ? m.results : null,
      count: m.count,
      countRows: campaigns.length,
      checks: campaigns.filter((r) => r.group === "check").length,
      partial: current.some((f) => !f.id),
      stale: campaigns.some((r) => r.stale),
    };
  });
  return { rows, totals, all };
}
