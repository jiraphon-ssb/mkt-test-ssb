/* ============================================================
   optimizeModel — หน้า Optimize แอด: แคมเปญ Meta ตัวไหนควร เพิ่มงบ / ลดงบ / ปิด / คงไว้ (pure · มีเทส)
   สเปก docs/superpowers/specs/2026-12-11-ads-optimize-design.md ข้อ 5 · อาร์ตอนุมัติ 11 ธ.ค. 69
   แถวมาจาก campaignRows (ตัวเลขเดียวกับหน้าแคมเปญ) + งบจริงจาก Meta (ad_campaign_budgets)
   ลำดับ: งบ (ไม่มี/ชุดโฆษณา/ปิดอยู่) → รอข้อมูล → ปิด → ลด → (ล้า/ROAS) คงไว้ → เพิ่ม → คงไว้
   ต้นทุนมาก่อนความล้า (ต่างจากหน้าแคมเปญที่บอก "ควรแก้ — เปลี่ยนชิ้นงาน"): แพง ≥ 2.5 เท่าแล้วล้าด้วย ควรปิด ไม่ใช่รอชิ้นงานใหม่
   เว็บไม่เปลี่ยนอะไรใน Meta — ทุกคำตัดสินคือสิ่งที่ทีมไปทำเองใน Ads Manager
   ============================================================ */
import { fmtMoney, fmtNum, fmtPct, trunc2 } from "../dash/charts/theme.js";
import { OPTIMIZE_LABEL } from "../ads/glossary.js";
import { ACTION_RULES, adFactRows, adPlatformOf } from "../adsOverview.js";
import { isoDay } from "../adsScope.js";
import { cardAnchorISO } from "../mktAnalytics.js";
import { CPL_ONLY_NOTE, campaignDecision, campaignGroupKey, campaignKeyOf, campaignRows } from "../adsCampaigns.js";
import { OPTIMIZE_RULES } from "./optimizeRules.js";
import { applyMoves } from "./optimizeExtras.js";

export { OPTIMIZE_RULES };

const TONE = { pause: "rose", decrease: "amber", increase: "emerald", move: "emerald", keep: "zinc", learning: "zinc", wait: "zinc", nobudget: "zinc", unsupported: "zinc", off: "zinc" };
const ORDER = { pause: 0, decrease: 1, increase: 2, move: 3, keep: 4, learning: 5, wait: 6, nobudget: 7, unsupported: 8, off: 9 };
const DAY_MS = 86_400_000;
const MIN_LEADS = 5;
const MIN_DAYS = 3;             // เท่าหน้าแคมเปญ (adsCampaigns MIN_DAYS)
const NO_RESULT_SPEND_X = 3;     // สเปกกฎ 1: ใช้เงิน ≥ 3 เท่าของเฉลี่ยแล้วไม่มีผลลัพธ์ = ปิด

const cents = (n) => Math.round(n * 100) / 100;
const ceilTens = (n) => Math.ceil(cents(n) / 10) * 10;
const floorTens = (n) => Math.floor(cents(n) / 10) * 10;

/** แถว snapshot ล่าสุดต่อแคมเปญ */
export function latestBudgets(snapshots = [], keyOf = (row) => row.campaign_id) {
  const latest = new Map();
  for (const row of snapshots) {
    const key = keyOf(row);
    const prev = latest.get(key);
    if (!prev || String(row.observed_at) > String(prev.observed_at)) latest.set(key, row);
  }
  return latest;
}

/** งบต่อวันตอนนี้ · งบตลอดแคมเปญ = งบคงเหลือ ÷ วันที่เหลือถึงวันจบ · ไม่มีวันจบ = null (คำตัดสินอย่างเดียว) */
export function dailyBudgetOf(budget, today) {
  if (!budget) return null;
  if (budget.daily_budget != null) return Number(budget.daily_budget);
  if (budget.lifetime_budget == null || budget.budget_remaining == null || !budget.stop_time) return null;
  const daysLeft = Math.ceil((Date.parse(budget.stop_time) - Date.parse(`${today}T00:00:00+07:00`)) / DAY_MS);
  return daysLeft > 0 ? cents(Number(budget.budget_remaining) / daysLeft) : null;
}

export const confidenceOf = (results, rules = OPTIMIZE_RULES) => (results >= rules.confidentResults ? "high" : results >= MIN_LEADS ? "ok" : "low");

/** ROAS 7 วันล่าสุด vs 7 วันก่อน ของแคมเปญเดียว (ตาม campaign_id) — รายได้ไม่รู้ = null ไม่ใช่ 0 */
export function roasTrendOf(cards, campaignId, range, prevRange, rules = OPTIMIZE_RULES) {
  const sum = (r) => {
    const list = r ? adFactRows(cards, r).filter((c) => c.campaign_id === campaignId) : [];
    let spend = 0, revenue = 0, purchases = 0, knownRevenue = list.length > 0;
    for (const c of list) {
      spend += c.metrics?.spend ?? 0;
      if (c.metrics?.revenue == null) knownRevenue = false; else revenue += c.metrics.revenue;
      purchases += c.metrics?.purchases ?? 0;
    }
    return { roas: knownRevenue && spend > 0 ? revenue / spend : null, purchases: Math.round(purchases * 100) / 100 };
  };
  const now = sum(range), prev = sum(prevRange);
  const up = prev.roas != null && prev.roas > 0 && now.roas != null
    && now.roas >= prev.roas * (1 + rules.roasRiseMin) - 1e-9 && now.purchases >= rules.roasRiseMinPurchases;
  return { up, now: now.roas, prev: prev.roas, purchases: now.purchases };
}

/* วันที่ (เวลาไทย) ที่เห็นงบปัจจุบันครั้งแรก — เฉพาะเมื่อเคยเห็นงบอื่นมาก่อน (snapshot แถวเดียว = ไม่รู้ว่าเปลี่ยนเมื่อไหร่ → null) */
const bkkDay = (iso) => new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);
const amountOf = (s) => `${s.budget_level}|${s.daily_budget == null ? "" : Number(s.daily_budget)}|${s.lifetime_budget == null ? "" : Number(s.lifetime_budget)}`;
export function budgetChangedOn(snapshots, campaignId) {
  const rows = snapshots.filter((s) => s.campaign_id === campaignId && s.observed_at).sort((a, b) => b.observed_at.localeCompare(a.observed_at));
  if (!rows.length) return null;
  const current = amountOf(rows[0]);
  let first = rows[0];
  for (const r of rows.slice(1)) {
    if (amountOf(r) !== current) return bkkDay(first.observed_at);
    first = r;
  }
  return null;
}
/* ค่าแอดวันเต็มหลังวันที่เห็นงบเปลี่ยน (วันที่เห็นเองข้าม — ปรับระหว่างวัน ยอดปนกัน) ภายในช่วงที่ตัดสิน */
const spendAfter = (cards, campaignId, since, range) => {
  const end = isoDay(range.end), days = new Set();
  let spend = 0;
  for (const c of cards) {
    const day = c.fact_date;
    if (c.campaign_id !== campaignId || !day || day <= since || day >= end) continue;
    spend += c.metrics?.spend ?? 0; days.add(day);
  }
  return { since, spend, days: days.size };
};

const decision = (action, row, budgetNow, budgetNext, why, extra = {}) => ({
  action, label: OPTIMIZE_LABEL[action], tone: TONE[action], budgetNow, budgetNext, why: why.filter(Boolean),
  note: null, confidence: confidenceOf(row.leads ?? 0), roasUp: false, wantsIncrease: null, ...extra,
});
const ratioWhy = (row, avg, ratio, cheaper) => `ต้นทุนต่อแชท ${fmtMoney(row.cpl)} ${cheaper ? "ถูก" : "แพง"}กว่าเฉลี่ยแบรนด์ ${fmtMoney(avg)} (${fmtNum(ratio, 2)} เท่า)`;

/**
 * ตัวตัดสินต่อแคมเปญ
 * opts: budget (BudgetRow ล่าสุด) · today · rules · actionRules · roasFromMeta · targets (เป้า/เพดาน CPL ของแบรนด์)
 *       monthTight (งบเดือนของแบรนด์ใช้เร็วกว่าแผน) · roasTrend (roasTrendOf)
 *       afterChange ({ since, spend, days } ค่าแอดวันเต็มหลังเห็นงบเปลี่ยน — null = ไม่เคยเห็นการเปลี่ยน วัดทั้งช่วง)
 */
export function optimizeDecision(row, { budget = null, today, rules = OPTIMIZE_RULES, actionRules = ACTION_RULES, roasFromMeta = true, targets = null, monthTight = false, roasTrend = null, afterChange = null } = {}) {
  if (!budget) return decision("nobudget", row, null, null, ["ยังไม่มีงบจาก Meta — ดึงในรอบ sync ถัดไป"]);
  if (budget.budget_level === "adset") return decision("unsupported", row, null, null, ["งบตั้งที่ชุดโฆษณา — ยังไม่รองรับ ดูใน Ads Manager"]);
  if (budget.effective_status && budget.effective_status !== "ACTIVE") return decision("off", row, null, null, ["แคมเปญปิดอยู่ใน Meta แล้ว"]);

  const now = dailyBudgetOf(budget, today);
  const base = campaignDecision(row, targets, actionRules, { roasFromMeta, increaseBelow: rules.increaseBelow, cplHigh: rules.decreaseAbove, cplStop: rules.pauseAbove });
  if (base.tag === "wait") {
    /* สเปกกฎ 1: ขั้นต่ำผลลัพธ์ 5 ใช้กับเพิ่ม/ลดเท่านั้น — รันครบวันขั้นต่ำแล้ว ผลลัพธ์น้อยแต่เผาเงินชัดเจน = ปิด */
    const lowResults = row.complete && row.days >= MIN_DAYS && (row.leads ?? 0) < MIN_LEADS && row.brandCpl > 0;
    if (lowResults && !(row.leads > 0) && row.spend >= row.brandCpl * NO_RESULT_SPEND_X)
      return decision("pause", row, now, now == null ? null : 0,
        [`ใช้ไป ${fmtMoney(row.spend)} (≥ ${NO_RESULT_SPEND_X} เท่าของต้นทุนเฉลี่ยแบรนด์ ${fmtMoney(row.brandCpl)}) ยังไม่มีแชท`]);
    if (lowResults && row.cplRatio != null && row.cplRatio >= rules.pauseAbove)
      return decision("pause", row, now, now == null ? null : 0, [ratioWhy(row, row.brandCpl, row.cplRatio, false), `ได้ ${row.leads} แชท ยังน้อย แต่แพงเกิน ${fmtNum(rules.pauseAbove, 1)} เท่าชัดเจน`]);
    return decision("wait", row, now, now, [base.why, base.next]);
  }
  if (base.tag === "idle") return decision("keep", row, now, now, [base.why], { note: base.next });

  const freq = budget.frequency_7d != null ? Number(budget.frequency_7d) : null;
  const tired = freq != null && freq >= actionRules.fatigueFreq;
  const fatigueNote = tired ? `คนกลุ่มเดิมเห็นซ้ำเฉลี่ย ${fmtNum(freq, 2)} ครั้งใน 7 วัน — เตรียมชิ้นงานใหม่` : null;
  const sells = row.roas != null && row.roas >= actionRules.fixRoas;
  const ratio = row.cplRatio;
  const targetOver = targets?.cpl > 0 && row.cpl != null && trunc2(row.cpl) > targets.cpl;

  if (base.tag === "stop" && !sells) return decision("pause", row, now, now == null ? null : 0, [base.why], { note: fatigueNote });
  const costly = !sells && ((ratio != null && ratio >= rules.decreaseAbove) || targetOver || (row.cpl != null && row.cpl > actionRules.highCpl));
  if (costly && ratio != null && ratio >= rules.pauseAbove) return decision("pause", row, now, now == null ? null : 0, [ratioWhy(row, row.brandCpl, ratio, false)], { note: fatigueNote });
  if (costly) {
    const why = targetOver ? `ต้นทุนต่อแชท ${fmtMoney(row.cpl)} เกินเพดานแบรนด์ ${fmtMoney(targets.cpl)}` : ratio != null ? ratioWhy(row, row.brandCpl, ratio, false) : base.why;
    if (budget.learning) return decision("learning", row, now, now, [why, "Meta กำลังเรียนรู้ — ปรับงบตอนนี้จะเริ่มเรียนรู้ใหม่ รอให้ผ่านก่อน"], { note: fatigueNote });
    const next = now == null ? null : Math.max(rules.minDailyBudget, floorTens(now * (1 - rules.decreaseStep)));
    return decision("decrease", row, now, next, [why], { note: fatigueNote });
  }
  const costlyButSells = sells && ((ratio != null && ratio >= rules.decreaseAbove) || targetOver);
  if (base.tag === "sells" || costlyButSells)
    return decision("keep", row, now, now, [ratio != null ? `${ratioWhy(row, row.brandCpl, ratio, false)} แต่ Meta เห็นยอดขาย ROAS ${fmtNum(row.roas, 2)}×` : base.why],
      { note: "แพงแต่ขายได้ — เทียบยอดขายจริงของแบรนด์ก่อนลดงบ" });
  if (base.tag === "fix") return decision("keep", row, now, now, [base.why], { note: fatigueNote ?? base.next });

  const cheap = ratio != null && ratio <= rules.increaseBelow;
  if (cheap || base.tag === "scale" || base.tag === "gate") {
    const why = [cheap ? ratioWhy(row, row.brandCpl, ratio, true) : base.why];
    const roasUp = Boolean(roasTrend?.up);
    if (roasUp) why.push(`ROAS ขึ้นจาก ${fmtNum(roasTrend.prev, 2)}× เป็น ${fmtNum(roasTrend.now, 2)}× (Meta นับซื้อ ${fmtNum(roasTrend.purchases, 0)} ครั้ง)`);
    else if (cheap) why.push(CPL_ONLY_NOTE);
    if (budget.learning) return decision("learning", row, now, now, [...why, "Meta กำลังเรียนรู้ — ปรับงบตอนนี้จะเริ่มเรียนรู้ใหม่ รอให้ผ่านก่อน"], { roasUp });
    if (tired) return decision("keep", row, now, now, why, { roasUp, note: `${fatigueNote}ก่อนเพิ่มงบ` });
    if (afterChange && afterChange.days === 0) return decision("keep", row, now, now, why, { roasUp, note: "เพิ่งปรับงบ — รอดูผลอย่างน้อย 1 วันเต็มก่อนเพิ่มอีก" });
    const utilization = !now ? null : afterChange ? afterChange.spend / afterChange.days / now : row.days > 0 ? row.spend / row.days / now : null;
    if (utilization != null && utilization < rules.minUtilization)
      return decision("keep", row, now, now, why, { roasUp, note: `งบยังใช้ไม่หมด (ใช้ ${fmtPct(utilization)} ต่อวัน) — เพิ่มงบไม่ช่วย` });
    const next = now == null ? null : ceilTens(now * (1 + rules.increaseStep));
    if (base.tag === "gate" || monthTight)
      return decision("keep", row, now, now, why, { roasUp, wantsIncrease: next == null ? null : cents(next - now), note: "งบเดือนใช้เร็วกว่าแผน — เพิ่มได้ถ้าย้ายเงินจากตัวที่ควรลด/ปิด" });
    return decision("increase", row, now, next, why, { roasUp });
  }
  return decision("keep", row, now, now, [base.why], { note: fatigueNote });
}

// The lookup key is scoped by connection even when two exports reuse an id.
export const budgetKey = (row) => row.connection_id && row.connection_id !== "demo"
  ? JSON.stringify([row.connection_id, String(row.campaign_id)]) : row.campaign_id;

const latestNames = (cards, budgets) => {
  const byId = new Map();
  for (const c of cards) {
    if (!c.campaign_id || !c.campaign) continue;
    const key = budgetKey(c);
    const prev = byId.get(key);
    if (!prev || cardAnchorISO(c) > cardAnchorISO(prev)) byId.set(key, c);
  }
  return (id) => budgets.get(id)?.campaign_name || byId.get(id)?.campaign || null;
};

/**
 * แถวหน้า Optimize — เฉพาะ Meta · จับคู่งบด้วย campaign_id (ชื่อเปลี่ยนได้) และใช้ชื่อล่าสุดรวมแถวที่ถูกเปลี่ยนชื่อ
 * targetsByBrand: { [brandId]: { cpl } } · monthTightByBrand: Set ของแบรนด์ที่งบเดือนใช้เร็วกว่าแผน
 */
export function optimizeRows(cards, range, { brands = [], snapshots = [], today, dataThrough = null, roasFromMeta = true, prevRange = null,
  targetsByBrand = {}, monthTightByBrand = new Set(), rules = OPTIMIZE_RULES, actionRules = ACTION_RULES } = {}) {
  const budgets = latestBudgets(snapshots, budgetKey);
  const changes = new Map();
  for (const row of snapshots) {
    const key = budgetKey(row);
    if (!changes.has(key)) changes.set(key, []);
    changes.get(key).push(row);
  }
  const meta = cards.filter((c) => adPlatformOf(c) === "Meta Ads");
  const nameOf = latestNames(meta, budgets);
  const latest = meta.map((c) => { const name = c.campaign_id ? nameOf(budgetKey(c)) : null; return name && name !== c.campaign ? { ...c, campaign: name } : c; });
  /* ชื่อเดียวกันแต่ id ต่างกัน (ทำซ้ำแคมเปญใน Meta) = คนละแคมเปญ — แถวรวมตามชื่อ จึงเติมเลขท้าย id ให้ชื่อไม่ชนกัน */
  const idsByKey = new Map();
  for (const c of latest) if (c.campaign_id) idsByKey.set(campaignKeyOf(c), (idsByKey.get(campaignKeyOf(c)) ?? new Set()).add(c.campaign_id));
  const renamed = latest.map((c) => (c.campaign_id && idsByKey.get(campaignKeyOf(c))?.size > 1 ? { ...c, campaign: `${c.campaign} (…${c.campaign_id.slice(-4)})` } : c));
  const byCampaign = new Map();
  for (const card of renamed) {
    const key = campaignGroupKey(card);
    if (!byCampaign.has(key)) byCampaign.set(key, []);
    byCampaign.get(key).push(card);
  }
  const rows = campaignRows(renamed, range, { brands, today, roasFromMeta, dataThrough });
  const decided = rows.map((row) => {
    const own = byCampaign.get(row.key);
    const first = own.find((c) => c.campaign_id) ?? own[0];
    const campaignId = first.campaign_id ?? row.key;
    const lookup = first.campaign_id ? budgetKey(first) : row.key;
    const budgetRow = budgets.get(lookup) ?? null;
    const roasTrend = prevRange ? roasTrendOf(own, campaignId, range, prevRange, rules) : null;
    const since = budgetChangedOn(changes.get(lookup) ?? [], campaignId);
    const d = optimizeDecision(row, {
      budget: budgetRow, today, rules, actionRules, roasFromMeta,
      targets: targetsByBrand[row.brandId] ?? null, monthTight: monthTightByBrand.has(row.brandId), roasTrend,
      afterChange: since && since >= isoDay(range.start) ? spendAfter(own, campaignId, since, range) : null,
    });
    return { ...row, campaignId, accountId: first.account_id ?? null, lookup, budgetRow, decision: d };
  });
  /* งบเดือนตึง: ตัวที่อยากเพิ่ม (wantsIncrease) รับเงินจากตัวที่ลด/ปิดในแบรนด์×ช่องทางเดียวกัน → ย้ายงบ (ฟีเจอร์ ก2) */
  return applyMoves(decided, rules).sort((a, b) => ORDER[a.decision.action] - ORDER[b.decision.action]
    || Number(b.decision.roasUp) - Number(a.decision.roasUp) || b.spend - a.spend);
}
