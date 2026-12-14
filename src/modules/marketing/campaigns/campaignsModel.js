/* ตัวเลขทั้งหน้าแคมเปญจากข้อมูล + ตัวกรอง — logic ล้วน (แยกจาก component ให้เทสได้) */
import { scopeFreshness } from "../ads/adsFreshness.js";
import { analyticsCards } from "../mktAnalytics.js";
import { adChannelsByBrand, adsChannelList, filterByChannel, revenueBasisCards } from "../adsOverview.js";
import { campaignGroupKey, campaignRows, campaignDecision, campaignsByBrand, latestSpendDay, withSpendShare } from "../adsCampaigns.js";
import { latestBudgets } from "../optimize/optimizeModel.js";
import { demoMetaBudgets } from "../optimize/demoBudgets.js";
import { campaignDeliveryOf, statusSnapshotNote } from "../creatives/creativeStatus.js";
import { compareRange, dataCutoff, effectiveCompare, isoDay, periodRange, syncedThrough } from "../adsScope.js";
import { combineTargets, normalizeTargets, periodForTargets, plansFromTargets } from "../adsTargets.js";
import { campaignSalesSummary, combineGoalTargets, goalTargetsByBrand, plansFromSalesGoals } from "../ads/salesOverview.js";
import { SALES_BRAND_IDS } from "../ads/syncSources.js";
import { campaignRuleOpts, normalizeOptimizeRules } from "../optimize/optimizeRules.js";

export const campaignBudgetIndex = (snapshots) =>
  latestBudgets(snapshots, (row) => row.connection_id && row.campaign_id ? campaignGroupKey(row) : row.campaign_id);

/* เป้ารวมจากระบบขาย: แบรนด์ที่เลือก หรือถ่วงรวมแบรนด์ที่มีแหล่งยอดขาย (แบรนด์รอเชื่อมไม่ดึงเป้ารวมเป็น null) */
function realGoalTargets(brands, selectedBrand, salesTargets, salesGoals, goalMonth) {
  if (selectedBrand !== "all") return salesTargets.get(selectedBrand) ?? {};
  const rows = new Map((salesGoals ?? []).filter((goal) => String(goal.month).slice(0, 10) === goalMonth).map((goal) => [goal.brand_id, goal]));
  return combineGoalTargets(brands.filter((b) => SALES_BRAND_IDS.includes(b.id)).map((b) => ({
    targets: salesTargets.get(b.id) ?? {},
    weights: { budget: rows.get(b.id)?.ad_budget, revenue: rows.get(b.id)?.sales_target, inquiries: rows.get(b.id)?.inquiry_target },
  })));
}

/** ค่าที่ตัวกรองสถานะใช้ — "ไม่มีโฆษณาเปิด" (idle) นับเป็นปิดอยู่ เดิมแถวขึ้นจุดปิดแต่ตัวกรอง "ปิดอยู่" หาไม่เจอ (ทดสอบละเอียด 27 ก.ย.) */
export const deliveryFilterKey = (row) => { const key = campaignDeliveryOf(row).key; return key === "idle" ? "paused" : key; };

/** filters = ตัวกรองรายงาน (useReportFilters) รวมตัวกรองเฉพาะหน้า status · q (ไม่ส่ง = ทั้งหมด)
    สถานะ = ตัวอ่านเดียวกับที่ขึ้นในแถว (โฆษณาใน Meta → ท้ายชื่อ) · เป้าหมาย/งบแคมเปญถอด (ไม่มีข้อมูลจริง — สเปก 2026-09-26) */
export function buildCampaignsModel({ data, ads, inBrandScope, brandFilter, filters, todayLocal = isoDay(new Date()) }) {
  const { period, from: customFrom, to: customTo, compare: chosenCompare, channel, brand: brandSel = "all", status = "all", basis: revenueBasis, q: query = "" } = filters;
  const compare = effectiveCompare(period, chosenCompare);
    /* หน้าแคมเปญไม่มีปุ่ม "คิดจาก ยอดใหม่/ยอดรวม" — ค่าที่เลือกจากหน้าภาพรวมติดมาทาง URL/session ต้องไม่ถูกรับ
       (ตรวจรอบละเอียด 26 ก.ย.: เลือกยอดใหม่แล้วทุกแคมเปญกลายเป็น "รอข้อมูล" โดยหาสาเหตุไม่เจอ) */
    const scopedAll = revenueBasisCards(analyticsCards(ads.cards).filter(inBrandScope), "total", { mockFallback: ads.mockFallback });
    const scoped = filterByChannel(scopedAll, channel);
    // วันล่าสุดที่มีค่าแอดทั้งระบบ (ไม่ขึ้นกับแบรนด์/ช่องทางที่กรอง) — ตัดช่วง "ล่าสุด/นี้" (ตรวจรอบ 28 ก.ย.) และตัดสิน "หยุดใช้เงินแล้ว"
    const freshness = scopeFreshness(ads.pilot?.summary, inBrandScope, brandSel);
    const dataThrough = freshness ? freshness.through : (ads.source === "meta_pilot" ? syncedThrough(ads.pilot?.summary?.lastSuccessAt) : null) ?? latestSpendDay(analyticsCards(ads.cards));
    const cutoff = freshness ? dataThrough : ads.source === "meta_pilot" ? dataCutoff(todayLocal, dataThrough) : null;
    const now = new Date(todayLocal + "T12:00:00+07:00");
    const range = periodRange(period, customFrom, customTo, now, cutoff);
    const before = compareRange(period, range, compare);
    const brands = (data.brands ?? []).filter((b) => b.active !== false && (brandFilter === "all" || b.id === brandFilter || (brandFilter === "multi" && inBrandScope({brand_id:b.id}))));
    const selectedBrand = brandSel === "all" || brands.some((b) => b.id === brandSel) ? brandSel : "all";
    const month = todayLocal.slice(0, 7);
    const shownFrom = isoDay(new Date(range.start)), shownTo = range.end > range.start ? isoDay(new Date(new Date(range.end).getTime() - 1)) : shownFrom;
    const dataTo = range.end > range.start ? shownTo : isoDay(new Date(new Date(range.start).getTime() - 86_400_000));   // ช่วงว่าง = ไม่มีข้อมูล (shownTo ไว้ทำป้าย)
    /* ข้อมูลจริง = เป้าและงบ Meta จากระบบขายของพี่ทัช (แท็บเป้าของเราถอดแล้ว) · ข้อมูลจำลอง = ค่าที่เคยบันทึกไว้ในตั้งค่า (สาธิตอย่างเดียว) */
    const real = ads.source === "meta_pilot";
    const goalMonth = `${(period === "mtd" ? todayLocal : shownTo).slice(0, 7)}-01`;
    const salesTargets = real ? goalTargetsByBrand(ads.salesGoals, goalMonth) : null;
    const targets = real ? Object.fromEntries(salesTargets) : data.settings?.ads_control?.targets ?? {};
    const { adBudgets } = real
      ? plansFromSalesGoals({ goals: ads.salesGoals, month })
      : plansFromTargets({ targets, adBudgets: data.ad_budgets ?? [], month, channelsByBrand: adChannelsByBrand(scopedAll, periodRange("mtd", null, null, now)) });
    const all = campaignRows(scoped, range, {
      brands, adBudgets, campaignBudgets: data.campaign_budgets ?? [],
      today: todayLocal, prevRange: before, roasFromMeta: !real, dataThrough,
    });
    const q = query.trim().toLowerCase();
    const filtered = all.filter((r) =>
      (selectedBrand === "all" || r.brandId === selectedBrand)
      && (status === "all" || deliveryFilterKey(r) === status)
      && (!q || r.name.toLowerCase().includes(q))
    );
    /* ข้อมูลจริง: ตัดสินรายแคมเปญด้วยเพดาน CPL จากระบบขายเท่านั้น — ROAS เป้าเป็นยอดจริงระดับแบรนด์ ส่วน ROAS แคมเปญเป็นยอดที่ Meta เห็น
       เทียบกันตรงๆ จะติด "ตรวจแก้" ทุกแคมเปญ · ไม่มีเพดาน = กฎกลาง */
    const decisionTargets = (brandId) => real ? (targets[brandId]?.cpl != null ? { cpl: targets[brandId].cpl } : null) : targets[brandId] ?? null;
    /* เกณฑ์เพิ่ม/ลด/ปิดชุดเดียวกับหน้า Optimize (แท็บกฎ · 11 ธ.ค.) — สองหน้าต้องไม่ตัดสินขัดกัน */
    const rules = normalizeOptimizeRules(data.settings?.ads_control?.optimizeRules);
    const ruleOpts = campaignRuleOpts(rules);
    const rows = withSpendShare(filtered).map((r) => ({ ...r, decision: campaignDecision(r, decisionTargets(r.brandId), undefined, { roasFromMeta: !real, ...ruleOpts }) }));
    const brandSums = campaignsByBrand(all);
    /* หน้าแคมเปญเจาะ 3 ชั้น (สเปก 2026-12-11-campaign-drilldown): งบ Meta ล่าสุดต่อแคมเปญ
       ข้อมูลจริง = snapshot จาก ads-sync · ข้อมูลตัวอย่าง = งบจำลองชุดเดียวกับหน้า Optimize · ไม่มี = null */
    const budgets = real ? campaignBudgetIndex(ads.metaBudgets) : latestBudgets(demoMetaBudgets(scoped, range, todayLocal));
    const legacyIds = new Map();
    for (const card of scoped) {
      if (!card.campaign_id || (real && (card.connection_id || card.account_id))) continue;
      const key = campaignGroupKey(card);
      if (!legacyIds.has(key)) legacyIds.set(key, card.campaign_id);
    }
    const budgetFor = (row) => {
      if (budgets.has(row.key)) return budgets.get(row.key);
      const id = legacyIds.get(row.key);
      return id ? budgets.get(id) ?? null : null;
    };
    return {
      rows, rules, brands, selectedBrand, byBrand: brandSums.byBrand, cards: scoped, prevRange: before, budgetFor,
      /* เป้า: แบรนด์ที่เลือก หรือรวมทุกแบรนด์ในขอบเขต — ตัวเลขจริงเทียบใน CampaignsTable (ตามมุมมองที่กรองอยู่) */
      goalTargets: real ? realGoalTargets(brands, selectedBrand, salesTargets, ads.salesGoals, goalMonth)
        : selectedBrand === "all" ? combineTargets(brands.map((b) => targets[b.id])) : normalizeTargets(targets[selectedBrand]),
      targetPeriod: periodForTargets({ monthView: period === "mtd", from: shownFrom, to: dataTo, today: todayLocal }),
      salesSummary: real ? campaignSalesSummary({
        sales: ads.sales, from: shownFrom, to: dataTo, sourceBrandIds: SALES_BRAND_IDS, basis: revenueBasis,
        brandIds: (selectedBrand === "all" ? brands : brands.filter((b) => b.id === selectedBrand)).map((b) => b.id),
        names: Object.fromEntries(brands.map((b) => [b.id, b.name])),
        spendByBrand: Object.fromEntries(brands.map((b) => [b.id, filtered.filter((r) => r.brandId === b.id).reduce((n, r) => n + (r.spend ?? 0), 0)])),
      }) : null,
      channelList: adsChannelList(scopedAll), scopeEmpty: all.length === 0, dataThrough, cutoff,
      range: dataTo >= todayLocal ? { ...range, provisional: true } : range,
      statuses: ["active", "paused"].filter((k) => all.some((r) => deliveryFilterKey(r) === k)),
      loading: real && ["idle", "loading"].includes(ads.pilot?.status),
      loadError: real && ads.pilot?.status === "error",   // ชุด A ข้อ 5 — ห้ามบอกว่าไม่มีข้อมูลแคมเปญ
      // สถานะเปิด/ปิดเป็นของตอนดึงเช้า — ทุกตัวปิดแต่เมื่อวานยังใช้เงิน = ต้องบอก (ทดสอบแบบผู้ใช้จริง 27 ก.ย.)
      statusNote: real ? statusSnapshotNote(all.flatMap((r) => r.creatives ?? []), scopedAll, todayLocal) : null,
      compareLabel: compare === "lastMonth" ? "วันเดียวกันเดือนก่อน" : "ช่วงก่อนหน้า",
    };
}
