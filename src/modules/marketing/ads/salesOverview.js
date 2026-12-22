/* Overview ads ยึดยอดจริงและเป้าจากระบบขายของพี่ทัช (ข้อ 3–4 ของแผน docs/superpowers/plans/2026-09-17-sales-data-rollout.md)
   pure · เทสใน tests/salesOverview.test.js
   กติกา: ค่าแอดยังเป็นของ Meta (ระดับแพลตฟอร์ม/แคมเปญยังเป็น Meta attribute ได้) แต่ระดับแบรนด์และภาพรวม
   ยอดขาย · ROAS · %Ads · CPL · CAC ต้องมาจากระบบขาย · ไม่มีข้อมูล = null พร้อมเหตุผล ห้ามโชว์ 0 แทน */
import { fmtInt } from "../dash/charts/theme.js";
import { adFactRows, budgetPace, change, revenuePace, roasOf, share } from "../adsOverview.js";
import { isoDay } from "../adsScope.js";
import { FUNNEL_STAGE_KEYS, LEADS_TRACKED_SINCE, metricCoverage } from "./salesFacts.js";
import { SPLIT_STAGES, stageTarget, targetOf } from "./goalValues.js";
export { targetOf };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const nonNegative = (value) => { const n = num(value); return n != null && n >= 0 ? n : null; };
const positive = (value) => { const n = num(value); return n !== null && n > 0 ? n : null; };

/* เกณฑ์ธุรกิจเดิมของ CRM ใช้ลูกค้าใหม่ ส่วน TMK ใช้ยอดรวม
   เกณฑ์นี้แยกจาก ROAS และ %Ads ที่ผู้ใช้เลือกดูตามกลุ่มลูกค้า */
export const PCT_ADS_TOTAL_BASIS = new Set(["b_jt"]);
export const pctAdsOnTotal = (brandId) => PCT_ADS_TOTAL_BASIS.has(brandId);
const businessBasis = (id) => pctAdsOnTotal(id) ? "total" : "new";
export const REVENUE_LABEL = { total: "ยอดรวม", new: "ยอดลูกค้าใหม่", old: "ยอดลูกค้าเก่า" };

// ทั้งสองอัตราใช้ยอดและค่าแอดก้อนเดียวกันเสมอ รวมยอดก่อนหารและปัดเฉพาะตอนแสดงผล
const salesRates = (spend, revenue) => ({ roas: roasOf(revenue, spend), pctAds: share(spend, revenue) });
const completeSum = (rows, pick) => {
  const values = rows.map(pick);
  return values.length && values.every(Number.isFinite) ? values.reduce((sum, value) => sum + value, 0) : null;
};

/** วันที่ไม่มีการยิงแอดอาจไม่มีแถว ให้ตรวจช่วงที่ซิงก์สำเร็จแยกจากจำนวนแถว */
export function missingAdBrands(range, { from, accountHealth, today } = {}) {
  if (from && isoDay(range.start) < from) return null;
  const to = isoDay(+new Date(range.end) - 1);
  const missing = new Set();
  for (const account of accountHealth ?? []) {
    if (account.blocked || !account.through || (to > account.through && to < today)) missing.add(account.brandId);
  }
  return missing;
}

/** ระบบขายละเอียดถึงแบรนด์ × วัน จึงใช้ค่าแอดเต็มแบรนด์ก่อนกรองช่องทางหรือแคมเปญ */
export function salesSpendByBrand(cards, range, coverage = {}) {
  const missing = missingAdBrands(range, coverage);
  if (!missing) return {};
  const byBrand = new Map();
  for (const id of missing) byBrand.set(id, null);
  for (const row of adFactRows(cards, range)) {
    const id = row.brand_id;
    const amount = row.currency && row.currency !== "THB" ? null : num(row.metrics?.spend);
    if (byBrand.get(id) === null) continue;
    byBrand.set(id, amount == null ? null : (byBrand.get(id) ?? 0) + amount);
  }
  return Object.fromEntries(byBrand);
}

export const salesSpend = (ids, spendByBrand) => completeSum(ids, (id) => num(spendByBrand[id]));

/* ฐานยอดขาย 3 แบบ (อาร์ต 9 ธ.ค. 69 — เดิมมีแค่ ยอดใหม่/ยอดรวม):
   total = ทุกออเดอร์ · new = ลูกค้าใหม่ (revenue_new) · old = ลูกค้าเก่า = รวม − ใหม่ (revenue_new เป็นส่วนหนึ่งของ gross_revenue)
   ถ้ายังแยกประเภทลูกค้าไม่ได้ ให้แสดงได้เฉพาะยอดรวม */
export const REVENUE_BASES = ["total", "new", "old"];
export function revenueOf(x, basis = "total") {
  if (!x) return null;
  if (basis === "new") return x.revenueNew ?? null;
  if (basis === "old") return x.revenue == null || x.revenueNew == null ? null : x.revenue - x.revenueNew;
  return x.revenue ?? null;
}
const dateLabel = (iso) => {
  try { return new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" }).format(new Date(`${iso}T00:00:00Z`)); }
  catch { return iso; }
};

/** เป้าดิบตามเกณฑ์ธุรกิจของแต่ละแบรนด์ ตัวเลือกกลุ่มมีผลกับจำนวนใน funnel เท่านั้น
    ก่อนเทียบอัตรากับหน้าจอ ต้องเลือกฐานผ่าน salesTargetsForScope
    CPL ใช้เพดาน (caps.cpl) ก่อน เพราะเป็นเส้นที่หน้าเป้าหมายของพี่ทัชบอกว่า "ต้องคุม" · ไม่มีค่อยใช้ CPL ที่ต้องทำได้ */
const ratioOf = (a, b) => { const x = nonNegative(a), y = positive(b); return x == null || y == null ? null : x / y; };
export function goalTargetsByBrand(goalRows = [], month, basis = "total") {
  const out = new Map();
  for (const goal of goalRows ?? []) {
    if (!goal?.brand_id || String(goal.month ?? "").slice(0, 10) !== month) continue;
    out.set(goal.brand_id, {
      roas: nonNegative(goal.roas),
      pctAds: nonNegative(goal.pct_ads_new) ?? (pctAdsOnTotal(goal.brand_id) ? ratioOf(goal.ad_budget, goal.sales_target) : null),
      cpl: nonNegative(goal.caps?.cpl) ?? nonNegative(goal.cpl),
      inquiries: nonNegative(goal.inquiry_target),
      ...Object.fromEntries(Object.entries(SPLIT_STAGES).map(([stage, metric]) => [stage, stageTarget(goal, metric, basis)])),
    });
  }
  return out;
}

const COUNT_KEYS = ["inquiries", "qualified", "deposits", "closed"];
const RATIO_WEIGHT = { roas: "budget", pctAds: "revenue", cpl: "inquiries" };

/** เป้าภาพรวมจากเป้ารายแบรนด์ — จำนวนรวมกัน · อัตราส่วนถ่วงน้ำหนัก (ROAS ด้วยงบ · %Ads ด้วยเป้ายอด · CPL ด้วยเป้าคนทัก)
    แบรนด์ที่ "ยังไม่ตั้งเป้าเลย" ไม่นับเป็นตัวถ่วง (JUNTAKARN ยังไม่มีแถวใน ad_sales_goals — ถ้านับด้วยเป้ารวมจะหายทั้งกระดาน)
    แต่แบรนด์ที่ตั้งเป้าแล้วขาดบางตัว เป้ารวมตัวนั้นยังเป็น null (รวมบางแบรนด์แล้วเรียกว่าภาพรวมจะหลอกตา)
    ผู้เรียกต้องบอกบนจอว่าเป้ารวมไม่รวมแบรนด์ไหน (summary.targetExcluded) */
export function combineGoalTargets(all = [], { requireAll = false } = {}) {
  const list = requireAll ? all : (all ?? []).filter((item) => item?.targets && Object.values(item.targets).some((value) => value != null));
  const out = {};
  for (const key of COUNT_KEYS) {
    out[key] = list.length && list.every((item) => item.targets?.[key] != null) ? list.reduce((n, item) => n + item.targets[key], 0) : null;
  }
  for (const [key, weightKey] of Object.entries(RATIO_WEIGHT)) {
    if (!list.length || list.some((item) => item.targets?.[key] == null)) { out[key] = null; continue; }
    const weights = list.map((item) => positive(item.weights?.[weightKey]));
    const weighted = weights.every((w) => w != null);
    // เมื่อขาดฐานถ่วงน้ำหนัก ห้ามแทนด้วยค่าเฉลี่ยรายแบรนด์
    if (!weighted && list.length > 1 && (key === "pctAds" || key === "roas")) { out[key] = null; continue; }
    const total = weighted ? weights.reduce((a, b) => a + b, 0) : list.length;
    out[key] = list.reduce((n, item, i) => n + item.targets[key] * (weighted ? weights[i] : 1), 0) / total;
  }
  return out;
}

/** เป้าอัตราผลตอบแทน/เพดานใช้ได้เฉพาะเมื่อฐานตรงกันทุกแบรนด์
    เก็บเป้าตามเกณฑ์ธุรกิจไว้เทียบกับตัวเลขของเกณฑ์นั้นเอง แม้กำลังดูอีกกลุ่ม */
export function salesTargetsForScope(goals, month, basis = "total") {
  const raw = goalTargetsByBrand(goals, month, basis);
  const entries = new Map();
  for (const goal of goals ?? []) {
    if (!goal?.brand_id || String(goal.month ?? "").slice(0, 10) !== month) continue;
    const id = goal.brand_id;
    entries.set(id, {
      targets: raw.get(id),
      weights: { budget: goal.ad_budget, revenue: targetOf(goal, businessBasis(id)), inquiries: goal.inquiry_target },
    });
  }
  return (ids) => {
    const bases = new Set(ids.map(businessBasis));
    const source = bases.size === 1 ? businessBasis(ids[0]) : "mixed";
    const targets = combineGoalTargets(ids.map((id) => entries.get(id) ?? {}), { requireAll: true });
    const { roas, pctAds } = targets;
    if (!ids.length || basis === source) return targets;
    return { ...targets, roas: null, pctAds: null, business: { basis: source, roas, pctAds } };
  };
}

/* คีย์แพลตฟอร์มในเป้าระบบขาย → ชื่อช่องทางที่การ์ดและ budgetOf ใช้
   (ระบบขายเรียก ChatGPT ว่า chatgpt · ฝั่งเราเก็บ provider เป็น openai — รับทั้งสองชื่อ) */
const GOAL_PLATFORMS = [["meta", "Meta Ads"], ["google", "Google Ads"], ["tiktok", "TikTok Ads"], ["chatgpt", "ChatGPT Ads"], ["openai", "ChatGPT Ads"]];

/** งบรายแพลตฟอร์มและเป้ายอดของเดือน จากเป้าระบบขาย — รูปเดียวกับ plansFromTargets เดิม เพื่อให้ตัวคำนวณ pace ใช้ต่อได้
    งบแพลตฟอร์ม = งบที่ตั้งไว้ของแพลตฟอร์มนั้นในหน้าเป้าหมาย (ไม่หารเฉลี่ย) · ไม่มีก็คิดจากงบรวม × % ของแพลตฟอร์ม
    งบ 0 หรือไม่มี = ไม่ได้วางงบช่องทางนั้น (การ์ดขึ้น "ยังไม่ตั้งงบ")
    10 พ.ย. 69: เดิมสร้างงบให้ Meta อย่างเดียว — งบ Google/ChatGPT ที่ตั้งไว้ถูกทิ้ง และงบรวมของแบรนด์คิดไม่ได้ */
export function plansFromSalesGoals({ goals = [], month, basis = "total" } = {}) {
  const adBudgets = [];
  const salesTargets = [];
  for (const goal of goals ?? []) {
    if (!goal?.brand_id || String(goal.month ?? "").slice(0, 7) !== month) continue;
    const done = new Set();
    for (const [key, channel] of GOAL_PLATFORMS) {
      if (done.has(channel)) continue;
      const pct = num(goal.platform_pct?.[key]);
      const amount = nonNegative(goal.platform_budgets?.[key])
        ?? (nonNegative(goal.ad_budget) != null && pct != null ? nonNegative(goal.ad_budget * pct / 100) : null);   // ไม่ปัด
      if (amount == null || (amount === 0 && !(key === "meta" && goal.sources?.ad_budget === "manual"))) continue;
      done.add(channel);
      adBudgets.push({ brand_id: goal.brand_id, channel, month, amount });
    }
    if (!done.size && nonNegative(goal.ad_budget) != null && !Object.keys(goal.platform_budgets ?? {}).length && !Object.keys(goal.platform_pct ?? {}).length) {
      adBudgets.push({ brand_id: goal.brand_id, channel: "Meta Ads", month, amount: num(goal.ad_budget) });
    }
    const target = targetOf(goal, basis);
    if (target != null) salesTargets.push({ brand_id: goal.brand_id, month, amount: target });
  }
  return { adBudgets, salesTargets };
}

// วันใดขาดข้อมูลแยกกลุ่ม เก็บยอดรวมไว้ แต่ห้ามนับทั้งวันเป็นลูกค้าเก่า
function addNewCount(previous, value, total) {
  const n = nonNegative(value);
  if (previous == null || total == null) return null;
  if (n == null) return total === 0 ? previous : null;
  return n > total ? null : previous + n;
}

function stageCount(s, metric, basis) {
  const all = s?.[metric], fresh = s?.[metric + "New"];
  if (all == null) return null;
  if (basis === "new") return fresh ?? null;
  if (basis === "old") return fresh == null ? null : all - fresh;
  return all;
}

/** ยอดจริงรายแบรนด์ในช่วงวัน (from–to รวมหัวท้าย) — แบรนด์ที่ไม่มีแถวเลย = ไม่มีคีย์ */
export function salesFactsByBrand(facts = [], { from, to, today = null, requireComplete = false } = {}) {
  const out = new Map();
  const dates = new Map();
  const invalid = new Set();
  /* วันนี้และเมื่อวานที่ทีมยังไม่กรอก ไม่นับเป็นวันขาด — วันนี้ยังไม่จบ · ทีมกรอกของเมื่อวานตอนเช้า
     (รีวิวโค้ด 28 ก.ย.: เกณฑ์เดียวกับหน้าสถานะ Sync · เดิมหน้าภาพรวมขึ้น "ทีมกรอก 26/27" ขณะหน้า Sync ขึ้นครบ) */
  const [ty, tm, td] = String(today ?? "").split("-").map(Number);
  const grace = Number.isFinite(td) ? new Date(Date.UTC(ty, tm - 1, td - 1)).toISOString().slice(0, 10) : null;
  const pending = (day) => grace != null && day >= grace;
  for (const fact of facts ?? []) {
    const day = fact?.fact_date;
    if (!fact?.brand_id || !ISO.test(String(day ?? "")) || (from && day < from) || (to && day > to)) continue;
    if (requireComplete) {
      const id = fact.brand_id;
      if (fact.source && fact.source !== (id === "b_jt" ? "tmk" : "crm")) continue;
      const seen = dates.get(id) ?? new Set();
      if (seen.has(day) || num(fact.gross_revenue) == null) invalid.add(id);
      seen.add(day);
      dates.set(id, seen);
    }
    const s = out.get(fact.brand_id) ?? { revenue: 0, revenueNew: 0, adsBase: 0, orders: 0, ordersNew: 0, leads: 0, leadsNew: 0, inquiries: 0, inquiryFilledDays: 0, days: 0, deposits: 0, depositsNew: 0, depositValue: 0, cash: 0, cancelled: 0, cancelledValue: 0, refunds: 0, cashTracked: false };
    const gross = num(fact.gross_revenue);
    const fresh = num(fact.revenue_new);
    s.revenue = s.revenue == null || gross == null ? null : s.revenue + gross;
    // CRM รวม book ที่ไม่รู้ประเภทไว้ในยอดรวม หากลบเฉพาะยอดใหม่จะนับยอดไม่ทราบประเภทเป็นลูกค้าเก่า
    // แถว CRM เก่าที่ยังไม่มีผลตรวจประเภทออเดอร์ ไม่ใช้จำนวนศูนย์แทนผลตรวจ
    // TMK ส่งยอดแยกโดยตรงโดยไม่มีธงนี้
    const legacyUnknown = fact.source === "crm" && fact.orders_split_known === null && (num(fact.orders) > 0 || gross !== 0);
    s.revenueNew = s.revenueNew == null || fresh == null || fact.orders_split_known === false || legacyUnknown
      ? null : s.revenueNew + fresh;
    s.adsBase = revenueOf(s, businessBasis(fact.brand_id));
    s.orders += num(fact.orders) ?? 0;
    s.ordersNew = fact.orders_split_known === false || legacyUnknown ? null : addNewCount(s.ordersNew, fact.orders_new, num(fact.orders));
    const leads = nonNegative(fact.qualified_leads);
    const inquiries = fact.inquiry_filled === true ? nonNegative(fact.inquiries) : null;
    s.leads += leads ?? 0;
    s.leadsNew = fact.leads_split_known === false ? null : addNewCount(s.leadsNew, fact.leads_new, leads);
    // จับคู่ก่อนรวมแบรนด์ วันเดียวกันแบรนด์หนึ่งอาจกรอกแล้วแต่อีกแบรนด์ยังไม่กรอก
    s.inquiryRows = (s.inquiryRows ?? 0) + 1;
    s.leadsOnInquiryDays ??= 0;
    if (s.leadsOnInquiryDaysNew === undefined) s.leadsOnInquiryDaysNew = 0;   // null = ไม่รู้กลุ่มแล้ว ห้ามเริ่มนับใหม่
    if (inquiries != null) {
      s.inquiries += inquiries;
      s.inquiryFilledDays += 1;
      s.leadsOnInquiryDays += leads ?? 0;
      s.leadsOnInquiryDaysNew = fact.leads_split_known === false ? null : addNewCount(s.leadsOnInquiryDaysNew, fact.leads_new, leads);
    }
    // Coverage for comparing two rates. A blank day must not become a zero result.
    if (requireComplete) {
      s.inquiriesIncomplete ||= inquiries == null;
      s.qualifiedIncomplete ||= leads == null;
      s.depositsIncomplete ||= num(fact.deposits) == null;
      s.closedIncomplete ||= num(fact.orders) == null;
    }
    if (day < LEADS_TRACKED_SINCE) s.leadsBeforeTracked = true;
    // ยังไม่ถึงเวลากรอก (วันนี้/เมื่อวาน) และยังไม่กรอก = ไม่นับเป็นวัน (ตัวหาร "ทีมกรอก x/y วัน")
    if (fact.inquiry_filled === true || !pending(day)) s.days += 1;
    s.deposits += num(fact.deposits) ?? 0;
    s.depositsNew = addNewCount(s.depositsNew, fact.deposits_new, num(fact.deposits));
    s.depositValue += num(fact.deposit_value) ?? 0;
    s.cash += num(fact.cash_received) ?? 0;
    /* วันที่ระบบขายไม่ได้กรอกเงินเข้า = ไม่รู้ ไม่ใช่ ฿0 (อาร์ตเคาะ 27 ก.ย.): นับวันที่กรอก + ยอดขายของวันเดียวกันไว้เทียบ */
    if (fact.source !== "tmk") {
      if (fact.cash_received != null) {
        s.cashDays = (s.cashDays ?? 0) + 1; s.cashDaysTotal = (s.cashDaysTotal ?? 0) + 1;
        s.cashRevenue = (s.cashRevenue ?? 0) + (num(fact.gross_revenue) ?? 0);
      } else if (!pending(day)) s.cashDaysTotal = (s.cashDaysTotal ?? 0) + 1;   // ยังไม่ถึงเวลากรอก (วันนี้/เมื่อวาน) = ไม่นับเป็นวันที่ขาด
    }
    s.cancelled += num(fact.cancelled) ?? 0;
    s.cancelledValue += num(fact.cancelled_value) ?? 0;
    s.refunds += num(fact.refunds) ?? 0;
    // ระบบ TMK ไม่มีเงินเข้า/มัดจำ (ส่งมาเป็น 0) — มีแถวจากระบบอื่นเมื่อไหร่ถึงถือว่ารู้เงินเข้า (สเปก 2026-09-26)
    // ช่องเงินเข้าว่าง = ไม่รู้ ไม่ใช่ ฿0 (ชุด A ข้อ 7) — ต้องมีค่าจริงจากระบบที่ไม่ใช่ TMK
    if (fact.source !== "tmk" && fact.cash_received != null) s.cashTracked = true;
    out.set(fact.brand_id, s);
  }
  // Lead ช่วงที่มีวันก่อนระบบขายเก็บจริง = ไม่รู้ (ยอดจาก sheet ที่ย้ายเข้ามาไม่ตรงวัน)
  if (requireComplete) {
    // จำนวนวันของคนทักมีช่วงผ่อนผัน จึงใช้วันที่ขายจริงตรวจความครบแยกกัน
    const expected = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
    for (const [id, seen] of dates) if (invalid.has(id) || seen.size !== expected) out.delete(id);
  }
  for (const s of out.values()) {
    if (s.leadsBeforeTracked || s.qualifiedIncomplete) { s.leads = null; s.leadsNew = null; s.leadsOnInquiryDays = null; s.leadsOnInquiryDaysNew = null; }
    if (s.depositsIncomplete) { s.deposits = null; s.depositsNew = null; }
    if (s.closedIncomplete) { s.orders = null; s.ordersNew = null; }
  }
  return out;
}

/** ทับตัวเลขระดับแบรนด์ด้วยยอดจริง · salesSource: sales (มีข้อมูล) | none (มีแหล่งแต่ช่วงนี้ไม่มีแถว) | waiting (ยังไม่มีแหล่ง) */
export function applySalesToBrands(rows = [], { sales = new Map(), prevSales = new Map(), basis = "total", sourceBrandIds = [] } = {}) {
  return rows.map((row) => {
    const elapsed = row.pace?.expected ?? null;
    const s = sourceBrandIds.includes(row.id) ? sales.get(row.id) ?? null : null;
    const salesSource = !sourceBrandIds.includes(row.id) ? "waiting" : s ? "sales" : "none";
    if (!s) {
      return {
        ...row, salesSource, revenue: null, revenueNew: null, prevRevenue: null, revPct: null, revChangePct: null,
        revPace: revenuePace(null, row.revTarget ?? null, elapsed), roas: null, roasNew: null, pctAds: null, adsBase: null, businessRates: null, cpl: null, cac: null,
        salesLeads: null, salesOrders: null,
      };
    }
    const p = prevSales.get(row.id) ?? null;
    const pick = (x) => revenueOf(x, basis);
    const revenue = pick(s);
    const prevRevenue = p ? pick(p) : null;
    const adsBase = revenueOf(s, businessBasis(row.id));
    return {
      ...row,
      salesSource,
      revenue,
      splitIncomplete: basis !== "total" && revenue == null,
      revenueNew: s.revenueNew,
      prevRevenue,
      revChangePct: change(revenue, prevRevenue),
      revPct: share(revenue, row.revTarget ?? null),
      revPace: revenuePace(revenue, row.revTarget ?? null, elapsed),
      ...salesRates(row.spend, revenue),
      roasNew: roasOf(s.revenueNew, row.spend),
      adsBase,
      businessRates: salesRates(row.spend, adsBase),
      cpl: share(row.spend, s.leads),
      cac: share(row.spend, s.ordersNew),
      salesLeads: s.leads,
      salesOrders: s.orders,
    };
  });
}

/** ภาพรวม: รวมเฉพาะแบรนด์ที่มียอดจริง และบอกว่าไม่รวมใคร (ไม่ปล่อยทั้งหน้าเป็น — เพราะแบรนด์เดียวยังไม่มีแหล่ง) */
export function applySalesToSummary(summary = {}, rows = [], asOf) {
  const connected = rows.filter((row) => row.salesSource !== "waiting");
  const incomplete = connected.some((row) => row.salesSource !== "sales");
  const total = completeSum;
  const missing = (pick) => connected.filter((row) => pick(row) == null).map((row) => row.name);
  const revenue = incomplete ? null : total(connected, (row) => row.revenue);
  const revTarget = total(connected, (row) => row.revTarget);
  // เป้าบางแบรนด์ต้องมีตัวตั้งของตัวเอง ห้ามนำไปหารยอดทุกแบรนด์หรือใช้สั่งปรับงบรวม
  const covered = connected.filter((row) => row.revTarget != null);
  const partialTarget = covered.length && covered.length < connected.length ? {
    count: covered.length, total: connected.length,
    target: total(covered, (row) => row.revTarget),
    revenue: total(covered, (row) => row.salesSource === "sales" ? row.revenue : null),
  } : null;
  const prevRevenue = total(connected, (row) => row.prevRevenue);
  const includedSpend = total(connected, (row) => row.spend);
  const adsBase = incomplete ? null : total(connected, (row) => row.adsBase);
  // งบรวมเทียบค่าแอดทุกแบรนด์ ส่วนผลตอบแทนใช้เฉพาะแบรนด์ที่เชื่อมยอดขาย
  const budget = total(rows, (row) => row.budget);
  const spend = total(rows, (row) => row.spend);
  const revPace = budgetPace(revenue, revTarget, asOf);
  return {
    ...summary,
    revenue, revTarget, partialTarget, budget, prevRevenue, includedSpend, incomplete, spend,
    spendChangePct: change(spend, summary.prevSpend),
    revPct: share(revenue, revTarget),
    revPace,
    revPctOfExpected: share(revenue, revPace.expectedSpend),
    revChangePct: change(revenue, prevRevenue),
    pace: budgetPace(spend, budget, asOf),
    ...salesRates(includedSpend, revenue),
    adsBase, businessRates: salesRates(includedSpend, adsBase),
    splitIncomplete: connected.some((row) => row.splitIncomplete),
    splitExcluded: connected.filter((row) => row.splitIncomplete).map((row) => row.name),
    targetExcluded: missing((row) => row.revTarget),
    budgetExcluded: rows.filter((row) => row.budget == null).map((row) => row.name),
    prevExcluded: missing((row) => row.prevRevenue),
    excluded: rows.filter((row) => row.salesSource !== "sales").map((row) => row.name),
    excludedWaiting: rows.filter((row) => row.salesSource === "waiting").map((row) => row.name),
    excludedNoData: rows.filter((row) => row.salesSource === "none").map((row) => row.name),
  };
}

/** funnel จริงจากระบบขาย ในรูปเดียวกับ adsSalePipeline (SalePipeline ใช้ต่อได้) · คนทักบอกทั้งทีมกรอกและจากแอด Meta */
export function salesPipeline({ sales = null, prevSales = null, metaInquiries = null, spend = null, prevSpend = null, basis = "total", depositsSince = null, from = null, to = null, previousRange = null, waiting = false, stages = FUNNEL_STAGE_KEYS } = {}) {
  const none = waiting ? "รอเชื่อมแหล่งข้อมูล" : "ยังไม่มีข้อมูล";
  /* แบรนด์ที่ระบบขายต้นทางไม่มีบางขั้น (JUNTAKARN: ไม่มี Lead และมัดจำ) — ขั้นนั้นต้องเป็น "—" พร้อมเหตุผล ไม่ใช่ 0
     และอัตราผ่านของขั้นถัดไปต้องข้ามขั้นที่ไม่มี ไม่งั้นหารด้วยศูนย์แล้วได้ "—" ทั้งเส้น */
  const MISSING_STAGE = "ระบบขายของแบรนด์นี้ไม่มีขั้นนี้";
  const has = (key) => stages.includes(key);
  const only = (key, value) => (has(key) ? value : null);
  const inquiriesOf = (s) => (s && s.inquiryFilledDays > 0 ? s.inquiries : null);
  const depositsOf = (s, end = to ?? from) => {
    if (!s || !depositsSince) return null;
    return (end ?? depositsSince) < depositsSince ? null : stageCount(s, "deposits", basis);
  };
  const rates = salesRates(spend, revenueOf(sales, basis));
  const previousRates = salesRates(prevSpend, revenueOf(prevSales, basis));

  const inquiries = only("inquiries", inquiriesOf(sales));
  const split = basis === "new" || basis === "old";
  const leads = only("qualified", stageCount(sales, "leads", basis));
  const deposits = only("deposits", depositsOf(sales));
  const orders = only("closed", stageCount(sales, "orders", basis));
  /* ค่าของขั้นก่อนหน้าที่ "มีอยู่จริง" ใช้เป็นตัวหารของอัตราผ่าน */
  const valueOf = { inquiries, qualified: leads, deposits, closed: orders };
  const previousStage = (key) => {
    const order = FUNNEL_STAGE_KEYS.filter((item) => has(item));
    const at = order.indexOf(key);
    const previous = order[at - 1];
    /* คนทักไม่แยกลูกค้าใหม่/เก่า — กดแยกกลุ่มแล้วหารด้วยคนทักทุกกลุ่ม (อาร์ตขอ 22 ธ.ค.: ห้ามเป็นขีด)
       ใหม่% + เก่า% = รวม% พอดี · จอบอกตัวหารด้วย allSegments · ไม่ใช้ชี้คอขวด (ดู worstKey) */
    return previous ? valueOf[previous] : null;
  };

  const coverage = sales?.inquiryRows > sales?.inquiryFilledDays
    ? `กรอกแล้ว ${sales.inquiryFilledDays}/${sales.inquiryRows} รายการ` : null;
  const leadsOnInquiryDays = leads != null && inquiries > 0 && sales?.inquiriesIncomplete
    ? stageCount(sales, "leadsOnInquiryDays", basis) : null;
  const omittedLeads = leadsOnInquiryDays == null ? 0 : leads - leadsOnInquiryDays;
  const inquirySub = [
    metaInquiries != null ? `จากแอด Meta ${fmtInt(metaInquiries)}` : null,
    !sales ? none : sales.inquiryFilledDays === 0 ? "ทีมยังไม่กรอก"
      : omittedLeads > 0 ? `คนทัก → Lead ไม่นับ ${fmtInt(omittedLeads)} Lead จากวันที่ขาดข้อมูลคนทัก`
      : coverage ? "นับแยกตามแบรนด์และวัน"
      : sales.inquiryFilledDays < sales.days ? `ทีมกรอก ${sales.inquiryFilledDays}/${sales.days} วัน` : null,
  ].filter(Boolean).join(" · ");
  const depositSub = !sales ? none
    : sales.depositsIncomplete ? "ข้อมูลมัดจำไม่ครบช่วง"
    : !depositsSince ? "ยังไม่มีข้อมูล"
      : split && deposits == null && (to ?? from ?? depositsSince) >= depositsSince ? "ยังไม่มีข้อมูลมัดจำแยกกลุ่มครบช่วง"
      : deposits == null ? `ยังไม่มีข้อมูล (มีตั้งแต่ ${dateLabel(depositsSince)})`
        : from && from < depositsSince ? `มีข้อมูลตั้งแต่ ${dateLabel(depositsSince)}` : null;

  const partial = (key, row, start) => !!row && (
    !!row[key + "Incomplete"] ||
    (key === "inquiries" && row.inquiryFilledDays < row.days) ||
    (key === "deposits" && !!start && !!depositsSince && start < depositsSince)
  );
  const stageItems = [
    { key: "inquiries", label: split ? "คนทัก (ทุกกลุ่ม)" : "คนทัก (ทีมกรอก)", value: inquiries, before: inquiriesOf(prevSales), sub: inquirySub || null,
      coverage, leadsOnInquiryDays },
    { key: "qualified", label: "Lead", value: leads, before: only("qualified", stageCount(prevSales, "leads", basis)), conv: share(leads, previousStage("qualified")),
      sub: !has("qualified") ? MISSING_STAGE : !sales ? none : sales.qualifiedIncomplete ? "ข้อมูล Lead ไม่ครบช่วง" : leads == null && sales.leads != null ? "ยังไม่มีข้อมูล Lead แยกกลุ่มครบช่วง" : leads == null ? `มีข้อมูลตั้งแต่ ${dateLabel(LEADS_TRACKED_SINCE)} (ก่อนหน้านั้นกรอกใน sheet)` : null },
    { key: "deposits", label: "มัดจำ", value: deposits, before: only("deposits", depositsOf(prevSales, previousRange?.to)), conv: share(deposits, previousStage("deposits")),
      sub: has("deposits") ? depositSub : MISSING_STAGE },
    { key: "closed", label: "ยืนยันออเดอร์", value: orders, before: only("closed", stageCount(prevSales, "orders", basis)), conv: share(orders, previousStage("closed")), sub: !sales ? none : sales.closedIncomplete ? "ข้อมูลออเดอร์ไม่ครบช่วง" : split && orders == null ? "ข้อมูลออเดอร์แยกกลุ่มไม่ครบ" : null },
  ].map((stage) => ({
    sense: "higher", fmt: "int", conv: null, ...stage,
    unsupported: !has(stage.key),
    allSegments: split && stage.key === "inquiries",
    partial: partial(stage.key, sales, from),
    previousPartial: partial(stage.key, prevSales, previousRange?.from),
  }));
  const supported = stageItems.filter(stage => !stage.unsupported);
  for (const [i, stage] of supported.entries()) {
    if (stage.partial || supported[i - 1]?.partial) stage.conv = null;
  }
  // อัตราที่หารด้วยคนทักทุกกลุ่มต่ำกว่าขั้นอื่นโดยธรรมชาติ เอามาแข่งแล้วจะขึ้น "คอขวด" ผิดทุกครั้ง
  const rated = supported.filter((stage, i) => stage.conv != null && !supported[i - 1]?.allSegments);
  // มีขั้นที่คิด % ได้แค่ขั้นเดียว (ระบบขาย 2 ขั้นอย่าง JUNTAKARN) = ไม่มี "หล่นแรงสุด" ให้เทียบ
  const worstKey = rated.length > 1 ? rated.reduce((a, b) => (b.conv < a.conv ? b : a)).key : null;
  const metaNote = "คิดจากค่าแอดทุกช่องทาง";

  return {
    estimated: false,
    worstKey,
    items: [
      ...stageItems,
      { key: "roas", label: "ROAS", value: rates.roas, before: previousRates.roas, sense: "higher", fmt: "roas", sub: sales ? metaNote : none },
      { key: "pctAds", label: "%Ads", value: rates.pctAds, before: previousRates.pctAds, sense: "lower", fmt: "pct1", sub: sales ? `ต่อ${REVENUE_LABEL[basis]} · ${metaNote}` : none },
      { key: "cpl", label: "CPL ฝ่ายขาย", value: share(spend, only("qualified", sales?.leads ?? null)), before: has("qualified") ? share(prevSpend, prevSales?.leads ?? null) : null, sense: "lower", fmt: "money",
        sub: !has("qualified") ? MISSING_STAGE : sales ? `ต่อ Lead ในระบบขาย · ${metaNote}` : none },
      { key: "cac", label: "CAC", value: share(spend, sales?.ordersNew ?? null), before: share(prevSpend, prevSales?.ordersNew ?? null), sense: "lower", fmt: "money", sub: sales ? `ต่อลูกค้าใหม่ · ${metaNote}` : none },
    ],
  };
}

/** หน้าแคมเปญ: ยอดจริงของแบรนด์ที่อยู่ในขอบเขต — ROAS/%Ads หารด้วยค่าแอดของแบรนด์ที่มียอดเท่านั้น
    (ยอดระดับแคมเปญยังเป็นของ Meta · ยอดจริงมาถึงแค่แบรนด์×วัน) · ไม่มีแบรนด์ไหนมียอด = null ไม่ใช่ ฿0 */
export function campaignSalesSummary({ sales = [], brandIds = [], spendByBrand = {}, names = {}, from, to, sourceBrandIds = [], basis = "total", requireComplete = false } = {}) {
  const byBrand = salesFactsByBrand(sales, { from, to, requireComplete });
  const included = brandIds.filter((id) => sourceBrandIds.includes(id) && byBrand.has(id));
  const excludedWaiting = brandIds.filter((id) => !sourceBrandIds.includes(id)).map((id) => names[id] ?? id);
  const excludedNoData = brandIds.filter((id) => sourceBrandIds.includes(id) && !byBrand.has(id)).map((id) => names[id] ?? id);
  if (!included.length || (requireComplete && excludedNoData.length)) return { basis, revenue: null, revenueTotal: null, revenueNew: null, orders: null, spend: null, roas: null, pctAds: null, excludedWaiting, excludedNoData };
  const sum = (pick) => completeSum(included, pick);
  const revenueTotal = sum((id) => byBrand.get(id).revenue);
  const revenueNew = sum((id) => byBrand.get(id).revenueNew);
  const spend = salesSpend(included, spendByBrand);
  const revenue = revenueOf({ revenue: revenueTotal, revenueNew }, basis);
  return {
    basis, revenue, revenueTotal, revenueNew, orders: sum((id) => stageCount(byBrand.get(id), "orders", basis)), spend,
    ...salesRates(spend, revenue),
    excludedWaiting, excludedNoData,
  };
}

/** แท็บของกราฟแนวโน้มที่ต้องใช้ระบบขาย (ตัวอื่น CTR/CPC/CPM ฯลฯ ยังเป็นของ Meta) */
export const SALES_TREND_KEYS = ["revenue", "roas", "inquiry", "leads", "deposits", "orders", "cpl", "cac", "pctAds"];
/** ตัวที่ต้องหารด้วยค่าแอด Meta */
export const SPEND_TREND_KEYS = ["roas", "cpl", "cac", "pctAds"];

/** ค่าของกราฟแนวโน้มช่วงหนึ่ง (วันเดียวหรือทั้งช่วง) จากระบบขาย — นิยามเดียวกับ hero และ funnel ด้านบน
    ROAS และ %Ads ใช้ยอดกลุ่มที่เลือก · CPL = ค่าแอด ÷ Lead · CAC = ค่าแอด ÷ ออเดอร์ลูกค้าใหม่
    คนทักนับเฉพาะวันที่ทีมกรอก · มัดจำก่อนวันแรกที่ระบบขายมีข้อมูล = null (ไม่มีประวัติสเตจ ไม่ใช่ 0)
    ไม่มีแถว = null (วันที่ยังไม่ sync ไม่ใช่ยอด 0) · key อื่น = undefined ให้ผู้เรียกใช้ของ Meta
    coverage = ผลของ metricCoverage(sales) ส่งมาได้เพื่อไม่ต้องคิดซ้ำทุกจุดบนกราฟ */
export function salesTrendValue({ sales = [], key, brandIds = [], spend = null, basis = "total", from, to, coverage = null, requireComplete = false } = {}) {
  if (!SALES_TREND_KEYS.includes(key)) return undefined;
  const byBrand = salesFactsByBrand(sales, { from, to, requireComplete });
  const ids = brandIds.filter((id) => byBrand.has(id));
  if (!ids.length || ids.length !== brandIds.length) return null;
  const rows = ids.map((id) => byBrand.get(id));
  const sum = (pick) => rows.reduce((n, row) => n + (pick(row) ?? 0), 0);
  const revenue = completeSum(rows, (row) => revenueOf(row, basis));
  switch (key) {
    case "revenue": return revenue;
    case "roas":
    case "pctAds": return salesRates(spend, revenue)[key];
    case "leads":
    case "orders": return rows.some((row) => stageCount(row, key, basis) == null) ? null : sum((row) => stageCount(row, key, basis));
    case "cpl": return rows.some((row) => row.leads == null) ? null : share(spend, sum((row) => row.leads));
    case "cac": return rows.some((row) => row.ordersNew == null) ? null : share(spend, sum((row) => row.ordersNew));
    case "deposits": {
      const since = coverage ?? metricCoverage(sales);
      const ready = ids.every((id) => {
        const start = since.get(id)?.deposits ?? null;
        return start != null && (to ?? from) >= start;
      });
      return ready && rows.every((row) => stageCount(row, key, basis) != null) ? sum((row) => stageCount(row, key, basis)) : null;
    }
    default: {
      const filled = rows.filter((row) => row.inquiryFilledDays > 0);
      return filled.length ? filled.reduce((n, row) => n + row.inquiries, 0) : null;
    }
  }
}

/* ---------- เงินจริง (สเปก 2026-09-26 overview-cash) ----------
   เงินเข้า · มัดจำ · ยกเลิก/คืนเงิน จากระบบขาย เทียบยอดขาย (ยอดรวม) และค่าแอด
   แบรนด์ที่ระบบขายไม่มีเงินเข้า (TMK) = null ไม่ใช่ 0 · ยอดรวมนับเฉพาะแบรนด์ที่รู้เงินเข้า (ค่าแอดก็นับเฉพาะแบรนด์นั้น ให้เทียบกันได้) */
function cashRow(s, spend) {
  const tracked = Boolean(s?.cashTracked);
  const cash = tracked ? s.cash : null;
  // เทียบกับยอดขายของวันที่กรอกเงินเข้าเท่านั้น (ไม่มีข้อมูลวัน = ใช้ยอดทั้งหมดตามเดิม)
  const revenue = s?.cashRevenue ?? s?.revenue ?? null;
  return {
    tracked, spend: spend ?? null, revenue,
    cash, deposits: tracked ? s.deposits : null, depositValue: tracked ? s.depositValue : null,
    gap: tracked && revenue != null ? s.cash - revenue : null,
    cashDays: tracked ? s.cashDays ?? null : null, cashDaysTotal: tracked ? s.cashDaysTotal ?? null : null,
    cashPerSpend: tracked && spend > 0 ? s.cash / spend : null,
    cancelled: s?.cancelled ?? 0, cancelledValue: s?.cancelledValue ?? 0, refunds: s?.refunds ?? 0,
  };
}

/** sales = Map จาก salesFactsByBrand · brands = [{ id, name, spend }] → { byBrand, overall (null เมื่อไม่มีแบรนด์ไหนรู้เงินเข้า) } */
export function cashSummary({ sales = new Map(), brands = [] } = {}) {
  const byBrand = {};
  const total = { cashTracked: true, revenue: 0, cash: 0, deposits: 0, depositValue: 0, cancelled: 0, cancelledValue: 0, refunds: 0 };
  let spend = 0, any = false;
  const excluded = [];
  const partial = [];   // แบรนด์ที่กรอกเงินเข้าไม่ครบทุกวันในช่วง — กล่องต้องบอก
  for (const b of brands) {
    const s = sales.get(b.id);
    if (!s) continue;
    byBrand[b.id] = cashRow(s, b.spend);
    total.cancelled += s.cancelled ?? 0; total.cancelledValue += s.cancelledValue ?? 0; total.refunds += s.refunds ?? 0;
    if (!s.cashTracked) { excluded.push(b.name); continue; }
    any = true;
    if (s.cashDays != null && s.cashDaysTotal != null && s.cashDays < s.cashDaysTotal) partial.push({ name: b.name, days: s.cashDays, total: s.cashDaysTotal });
    total.revenue += s.cashRevenue ?? s.revenue ?? 0; total.cash += s.cash; total.deposits += s.deposits; total.depositValue += s.depositValue;
    spend += b.spend ?? 0;
  }
  return { byBrand, overall: any ? { ...cashRow(total, spend), excluded, partial } : null };
}
