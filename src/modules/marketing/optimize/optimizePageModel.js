/* ตัวเลขทั้งหน้า Optimize แอด จากข้อมูล + แบรนด์ที่เลือก — logic ล้วน (แยกจาก component ให้เทสได้)
   ช่วงตัดสิน = 7 วันล่าสุดที่ข้อมูลเข้าครบ (สเปก 2026-12-11 ads-optimize ข้อ 4) · ไม่มีตัวเลือกช่วงวัน: คำแนะนำต้องเป็นของ "วันนี้" เสมอ */
import { scopeFreshness } from "../ads/adsFreshness.js";
import { analyticsCards } from "../mktAnalytics.js";
import { adChannelsByBrand, adFactRows, adPlatformOf, budgetPace, revenueBasisCards } from "../adsOverview.js";
import { campaignKeyOf, latestSpendDay } from "../adsCampaigns.js";
import { compareRange, dataCutoff, isoDay, periodRange, syncedThrough } from "../adsScope.js";
import { plansFromTargets } from "../adsTargets.js";
import { plansFromSalesGoals } from "../ads/salesOverview.js";
import { budgetKey, optimizeRows, OPTIMIZE_RULES } from "./optimizeModel.js";
import { budgetBridge, budgetEvents, campaignDaily, cplTrend, dailyPlan, formatWinner, measureEvent, projectOutcome, refreshList, staleDays } from "./optimizeExtras.js";
import { demoMetaBudgets } from "./demoBudgets.js";
import { creativeVerdicts } from "./optimizeCreatives.js";

const DAY_MS = 86_400_000;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const bangkokDay = isoDay;
/** วันแรกที่หน้านี้ต้องมีค่าแอด: ต้นเดือน (แผนงบเดือน) หรือ 28 วันก่อน (ตัดสิน 7 + ย้อนดูค้าง 7 + วัดผล 7 + ก่อนปรับ 7) แล้วแต่อันไหนเก่ากว่า */
export const optimizeNeedFrom = (today) => { const back = addDays(today, -28), month = `${today.slice(0, 7)}-01`; return back < month ? back : month; };

/* แผงรายละเอียดใช้คำตัดสินของหน้านี้ (ไม่ใช่ของหน้าแคมเปญ) — เดิมแถวบอก "คงไว้" แต่แผงบอก "ขยาย" ขัดกันเอง */
const NEXT = {
  pause: "ปิดแคมเปญนี้ใน Ads Manager", decrease: "ตั้งงบรายวันใหม่ใน Ads Manager แล้วดูผลอีก 3 วัน", increase: "เพิ่มงบรายวันใน Ads Manager แล้วดูว่าต้นทุนยังนิ่งไหม",
  move: "ลดงบตัวที่ให้เงิน แล้วเพิ่มงบตัวนี้ในวันเดียวกัน", keep: "ยังไม่ต้องแก้งบ", learning: "รอให้ Meta เรียนรู้เสร็จก่อนแตะงบ", wait: "รอแชทเพิ่มก่อนตัดสิน",
  nobudget: "รอดึงงบในรอบ sync ถัดไป", unsupported: "ดูงบที่ชุดโฆษณาใน Ads Manager", off: "แคมเปญปิดอยู่ใน Meta แล้ว",
};
export const detailDecisionOf = (d) => ({ tag: d.action === "wait" ? "wait" : d.action, tone: d.tone, label: d.label, why: d.why.join(" · "), next: d.note ?? NEXT[d.action] });

const ACTIONS = ["pause", "decrease", "increase", "move", "keep", "learning", "wait", "nobudget", "unsupported", "off"];

/* "งบ ณ" ของหน้านี้ = ต่อบัญชีเอาเวลาดึงล่าสุด แล้วเลือกบัญชีที่เก่าที่สุดในบรรดาบัญชีของแคมเปญที่เห็น
   (sync เขียนวันละแถวต่อแคมเปญ → observed_at ล่าสุดของบัญชี = วันที่ดึงสำเร็จจริง) · บัญชีหนึ่งพังจะไม่ถูกบัญชีที่สดบังไว้ */
export function budgetStampOf(snapshots, campaignIds) {
  const latest = new Map();
  for (const s of snapshots) {
    if (!s.observed_at || (campaignIds && !campaignIds.has(s.campaign_id))) continue;
    const key = s.connection_id ?? "-";
    if (!latest.has(key) || s.observed_at > latest.get(key)) latest.set(key, s.observed_at);
  }
  let oldest = null;
  for (const at of latest.values()) if (!oldest || at < oldest) oldest = at;
  return oldest;
}

export function buildOptimizeModel({ data, ads, inBrandScope = () => true, brandFilter = "all", brand = "all", todayLocal = isoDay(new Date()), rules = OPTIMIZE_RULES }) {
  const real = ads.source === "meta_pilot";
  const scoped = revenueBasisCards(analyticsCards(ads.cards ?? []).filter(inBrandScope), "total", { mockFallback: ads.mockFallback });
  const freshness = scopeFreshness(ads.pilot?.summary, inBrandScope, brand);
  const dataThrough = freshness ? freshness.through : (real ? syncedThrough(ads.pilot?.summary?.lastSuccessAt) : null) ?? latestSpendDay(analyticsCards(ads.cards ?? []));
  const cutoff = freshness ? dataThrough : dataCutoff(todayLocal, dataThrough);
  /* วันอ้างอิงมาจาก todayLocal (ไม่ใช่นาฬิกาเครื่อง) — ช่วง 7 วันกับเดือนนี้ต้องตรงวันเดียวกับที่ใช้ตัดสินงบ */
  const now = new Date(`${todayLocal}T12:00:00+07:00`);
  const range = periodRange("7d", null, null, now, cutoff);
  const prevRange = compareRange("7d", range, "prev");
  const brands = (data.brands ?? []).filter((b) => b.active !== false && (brandFilter === "all" || (brandFilter === "multi" ? inBrandScope({brand_id:b.id}) : b.id === brandFilter)));
  const selected = brand !== "all" && brands.some((b) => b.id === brand) ? brand : "all";
  const shownBrands = selected === "all" ? brands : brands.filter((b) => b.id === selected);
  const month = todayLocal.slice(0, 7);

  /* งบ: ข้อมูลจริง = ประวัติจาก Meta (ads-sync) · ข้อมูลตัวอย่าง = งบจำลองจากค่าแอดเอง ห้ามปนกัน */
  const snapshots = real ? (ads.metaBudgets ?? []) : demoMetaBudgets(scoped, range, todayLocal);

  // เพดาน CPL จาก CRM ใช้กับ Lead ที่ผ่านเกณฑ์เท่านั้น
  const settingsTargets = real ? {} : data.settings?.ads_control?.targets ?? {};
  const targetsByBrand = Object.fromEntries(brands.map((b) => [b.id, settingsTargets[b.id] ?? null]));

  /* งบเดือน Meta ต่อแบรนด์ + ใช้ไปแล้ว → แผนงบรายวัน (ค1) และ "งบเดือนตึง" (คาดว่าจะเกิน = เพิ่มได้เฉพาะย้ายเงิน) */
  const mtd = periodRange("mtd", null, null, now, cutoff);
  const { adBudgets } = real
    ? plansFromSalesGoals({ goals: ads.salesGoals, month })
    : plansFromTargets({ targets: settingsTargets, adBudgets: data.ad_budgets ?? [], month, channelsByBrand: adChannelsByBrand(scoped, mtd) });
  const monthBudgets = new Map(), monthSpend = new Map();
  for (const row of adBudgets) {
    if (row.channel === "Meta Ads") monthBudgets.set(row.brand_id, (monthBudgets.get(row.brand_id) ?? 0) + row.amount);
  }
  for (const c of adFactRows(scoped, mtd)) {
    if (adPlatformOf(c) === "Meta Ads") monthSpend.set(c.brand_id, (monthSpend.get(c.brand_id) ?? 0) + (c.metrics?.spend ?? 0));
  }
  const monthBudgetOf = (id) => monthBudgets.get(id) || null;
  const monthSpendOf = (id) => monthSpend.get(id) ?? 0;
  const monthTightByBrand = new Set(brands.filter((b) => {
    const budget = monthBudgetOf(b.id);
    return budget != null && (budgetPace(monthSpendOf(b.id), budget, todayLocal).forecastOver ?? 0) > 0;
  }).map((b) => b.id));

  const opts = { brands, today: todayLocal, dataThrough, roasFromMeta: !real, targetsByBrand, monthTightByBrand, rules };
  const all = optimizeRows(scoped, range, { ...opts, snapshots, prevRange });
  const rows = all.filter((r) => selected === "all" || r.brandId === selected)
    .map((r) => ({ ...r, detailDecision: detailDecisionOf(r.decision) }));

  /* ก7 ค้าง: ตัดสินย้อนหลังทีละวัน (ช่วง 7 วันที่จบวันนั้น · งบที่รู้ ณ เช้าวันถัดไป) แล้วนับวันที่แนะนำเดิมติดกัน */
  const history = new Map(rows.map((r) => [r.lookup, [{ day: dataThrough, action: r.decision.action, budget: r.decision.budgetNow }]]));
  if (dataThrough) {
    for (let i = 1; i < 7; i++) {
      const day = addDays(dataThrough, -i);
      const past = periodRange("custom", addDays(day, -6), day);
      const asOf = addDays(day, 1);
      const known = snapshots.filter((s) => s.observed_at && bangkokDay(s.observed_at) <= asOf);
      if (!known.length) break;
      for (const r of optimizeRows(scoped, past, { ...opts, today: addDays(day, 1), dataThrough: day, snapshots: known })) {
        history.get(r.lookup)?.push({ day, action: r.decision.action, budget: r.decision.budgetNow });
      }
    }
  }
  const grouped = new Map(rows.map((r) => [r.lookup, []]));
  for (const c of scoped) {
    if (adPlatformOf(c) !== "Meta Ads") continue;
    const key = c.campaign_id ? budgetKey(c) : campaignKeyOf(c);
    grouped.get(key)?.push(c.campaign_id ? c : { ...c, campaign_id: key });
  }
  const daily = new Map(rows.map((r) => [r.lookup, campaignDaily(grouped.get(r.lookup), r.campaignId)]));
  const withStale = rows.map((r) => ({ ...r, stale: staleDays(history.get(r.lookup), daily.get(r.lookup)), trend: cplTrend(daily.get(r.lookup), range) }));

  const counts = Object.fromEntries(ACTIONS.map((a) => [a, withStale.filter((r) => r.decision.action === a).length]));
  const byKey = new Map(withStale.map((r) => [r.lookup, r]));
  const visibleSnapshots = snapshots.filter((s) => byKey.has(budgetKey(s)));
  const events = budgetEvents(visibleSnapshots, budgetKey).slice(0, 8).map((e) => {
    const row = byKey.get(e.campaignId);
    const series = daily.get(row.lookup);
    return { ...e, campaignId: row.campaignId, name: row.name,
      after3: measureEvent(e, series, 3), after7: measureEvent(e, series, 7) };
  });

  const plans = shownBrands.map((b) => ({
    brandId: b.id, brand: b.name,
    plan: dailyPlan({ monthBudget: monthBudgetOf(b.id), monthSpend: monthSpendOf(b.id), today: todayLocal,
      activeDailyBudgets: withStale.filter((r) => r.brandId === b.id && r.decision.budgetNow != null && r.decision.action !== "off").map((r) => r.decision.budgetNow) }),
  })).filter((p) => p.plan);
  const winners = shownBrands.map((b) => ({ brandId: b.id, brand: b.name, win: formatWinner(withStale.filter((r) => r.brandId === b.id).flatMap((r) => r.creatives ?? []), rules) })).filter((w) => w.win);

  const budgetsAt = budgetStampOf(visibleSnapshots);
  return {
    rows: withStale, counts, bridge: budgetBridge(withStale), projection: projectOutcome(withStale), creatives: creativeVerdicts(withStale, { rules }), plans, winners, refresh: refreshList(withStale, rules), events,
    moves: withStale.flatMap((r) => (r.decision.moveFrom ?? []).map((m) => ({ ...m, toName: r.name, toId: r.campaignId }))),
    dataThrough, range, real, budgetsAt, budgetsStale: Boolean(budgetsAt) && bangkokDay(budgetsAt) < todayLocal,
    noBudgets: real && snapshots.length === 0, budgetsFailed: real && Boolean(ads.budgetsFailed),
    loading: real && ["idle", "loading"].includes(ads.pilot?.status), loadError: real && ads.pilot?.status === "error",
    scopeEmpty: withStale.length === 0,
  };
}
