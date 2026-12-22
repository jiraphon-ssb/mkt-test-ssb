/* ตัวเลขทั้งหน้า Overview จากข้อมูล + ตัวกรอง — logic ล้วน (แยกจาก component ให้เทสได้) */
import { scopeFreshness } from "../ads/adsFreshness.js";
import { analyticsCards } from "../mktAnalytics.js";
import { summarize } from "../campaigns/campaignInsights.js";
import { adFactRows, adsDailySeries, adChannelsByBrand, adsByBrandChannel, adsChannelList, adsCompanySummary, adsSalePipeline, change, filterByChannel, revenueBasisCards, share } from "../adsOverview.js";
import { compareRange, dataCutoff, syncedThrough, effectiveCompare, isoDay, periodRange, sameDatesLastMonth, rangeLabel } from "../adsScope.js";
import { combineTargets, goalsFor, normalizeTargets, periodForTargets, pipelineValues, plansFromTargets } from "../adsTargets.js";
import { applySalesToBrands, applySalesToSummary, cashSummary, salesSpendByBrand, salesTargetsForScope, plansFromSalesGoals, salesFactsByBrand, salesPipeline } from "./salesOverview.js";
import { FUNNEL_STAGE_KEYS, funnelStagesOf, metricCoverage } from "./salesFacts.js";
import { SALES_BRAND_IDS } from "./syncSources.js";
import { monthClockAsOf, paceOf } from "./paceEngine.js";
import { brandAdvice } from "./overviewActions.js";
import { latestSpendDay } from "../adsCampaigns.js";

const totalSpend = (rows, field) => rows.length && rows.every((r) => r[field] != null)
  ? rows.reduce((n, row) => n + row[field], 0) : null;

function channelResult(rows, channel) {
  if (!channel || channel === "all") return null;
  const result = summarize(rows);
  const label = result.event === "messaging_conversation_started_7d" ? "แชท" : result.eventLabel;
  return { ...result, channel, label: label || (channel === "Google Ads" ? "คอนเวอร์ชัน" : "ผลลัพธ์"),
    mixedCurrency: rows.length > 0 && !result.currency };
}

function metaChats(rows) {
  const result = summarize(rows);
  return result.event === "messaging_conversation_started_7d" ? result.leads : null;
}

export function buildOverviewModel({ data, ads, inBrandScope, brandFilter, filters }) {
  /* เดือนนี้มีเป้า/จังหวะ/คาดการณ์รายเดือน · ช่วงอื่นคิดเฉพาะวันที่เลือกและเทียบช่วงก่อน
     ห้ามเอายอดช่วงสั้นไปหารเป้าทั้งเดือน — AdsWorkspace แยกการนำเสนอตาม monthView */
  const { period = "mtd", from: customFrom = null, to: customTo = null, compare: chosenCompare, channel, basis: revenueBasis = "total" } = filters;
  const compare = effectiveCompare(period, chosenCompare);
    const brands = (data.brands ?? []).filter(({ id, active }) => active !== false &&
      (brandFilter === "all" || brandFilter === id || (brandFilter === "multi" && inBrandScope({ brand_id: id }))));
    const brandIds = new Set(brands.map((b) => b.id));
    const connectedIds = SALES_BRAND_IDS.filter((id) => brandIds.has(id));
    const scopedAll = revenueBasisCards(analyticsCards(ads.cards).filter((c) => brandIds.has(c.brand_id) && inBrandScope(c)), revenueBasis, { mockFallback: ads.mockFallback });
    const scoped = filterByChannel(scopedAll, channel);
    const today = isoDay(new Date());
    // ข้อมูลครบถึง = วันก่อนรอบดึงสำเร็จล่าสุด · ไม่รู้เวลารอบดึง = วันล่าสุดที่มีค่าแอด (รีวิวโค้ด 28 ก.ย.)
    const freshness = scopeFreshness(ads.pilot?.summary, inBrandScope, filters.brand);
    const dataThrough = freshness ? freshness.through : ads?.source === "meta_pilot" ? syncedThrough(ads.pilot?.summary?.lastSuccessAt) ?? latestSpendDay(scopedAll) : null;
    /* ช่วง "ล่าสุด/นี้" จบที่วันที่มีข้อมูล แล้วช่วงเทียบคิดจากช่วงนั้น (ตรวจรอบ 28 ก.ย.: เดือนนี้ ▼5.60% ทั้งที่จริง ▲0.51%) */
    const cutoff = freshness ? dataThrough : dataCutoff(today, dataThrough);
    const range = periodRange(period, customFrom, customTo, new Date(), cutoff);
    const before = compareRange(period, range, compare);
    /* จังหวะคิดถึงวันที่ข้อมูลครบ (เมื่อวาน) ไม่ใช่วันนี้ — อาร์ตเคาะ 27 ก.ย. · วันที่ 1 ใช้วันนี้ (นาฬิกาหลักตอบ "ยังเร็วไป") */
    /* ข้อมูลจริงดึงวันละครั้ง 09:00 — หลังเที่ยงคืนก่อนรอบนั้น ข้อมูลยังถึงแค่ก่อนเมื่อวาน (ตรวจรอบ 27 ก.ย. ดึก)
       dataThrough = วันล่าสุดที่มีค่าแอดทั้งระบบ (ไม่ขึ้นกับแบรนด์ที่กรอง) · ข้อมูลตัวอย่างไม่มีรอบดึง ใช้เมื่อวานตามเดิม */
    const paceClock = monthClockAsOf(today, dataThrough, { confirmed: !!freshness });
    const paceDay = paceClock.asOf ?? today;
    const monthRange = periodRange("mtd", null, null, new Date(), cutoff);
    /* โหมดช่วงเวลา: "เดือนนี้" = ยอด + เป้า + จังหวะรายเดือน · ช่วงอื่น (วันนี้/7 วัน/กำหนดเอง) = ทุกยอดคิดจากช่วงที่เลือกล้วน
       และเทียบกับช่วงก่อน — เป้า/จังหวะรายเดือนไม่มีความหมายกับช่วง 1 วันหรือ 7 วัน จึงไม่แสดง */
    const monthView = period === "mtd";
    const sumRange = monthView ? monthRange : range;
    const prevRange = monthView ? sameDatesLastMonth(monthRange) : before;
    // ช่วงว่าง (สัปดาห์นี้วันจันทร์ก่อนข้อมูลเข้า) = ป้ายเป็นวันเริ่ม ไม่ใช่ "28 – 27 ก.ย."
    const shownFrom = isoDay(new Date(range.start)), shownTo = range.end > range.start ? isoDay(new Date(new Date(range.end).getTime() - 1)) : shownFrom;
    /* ช่วงว่าง: shownTo ใช้ทำป้ายเท่านั้น — ข้อมูลต้องเป็นช่วงว่างจริง ไม่ใช่วันเริ่ม 1 วัน (รีวิวโค้ด 28 ก.ย.:
       "สัปดาห์นี้" วันจันทร์ กล่อง funnel/เป้าเคยอ่านข้อมูลครึ่งวันของวันนี้) */
    const dataTo = range.end > range.start ? shownTo : isoDay(new Date(new Date(range.start).getTime() - 86_400_000));
    /* ยังไม่มีวันไหนของเดือนนี้ที่ข้อมูลครบ (วันที่ 1 · วันที่ 2 ก่อน 09:00) = เป้ายังไม่คาดหวังอะไร ไม่ใช่ 1 วัน */
    const targetPeriod = monthView && !paceClock.asOf ? { mode: "month", elapsed: 0, monthDays: paceClock.daysTotal }
      : periodForTargets({ monthView, from: shownFrom, to: dataTo, today: paceDay });
    /* ข้อมูลจริง = ยึดระบบขายของพี่ทัช: ยอดขาย · funnel · เป้า · งบ Meta มาจากระบบขายทั้งหมด (แผน 2026-09-17 ข้อ 3–4)
       ค่าแอดยังเป็นของ Meta · ระดับแพลตฟอร์ม/แคมเปญยังเป็น Meta attribute (ยอดจริงมาถึงแค่แบรนด์×วัน)
       ข้อมูลจำลอง (สาธิต) ใช้เป้าจากหน้าตั้งค่าเดิมต่อ ไม่ผสมกับยอดจริง */
    const real = ads.source === "meta_pilot";
    const goalMonth = `${(monthView ? today : shownTo).slice(0, 7)}-01`;
    const planMonth = (monthView ? today : shownTo).slice(0, 7);
    const plans = real
      ? plansFromSalesGoals({ goals: ads.salesGoals, month: planMonth, basis: revenueBasis })
      : plansFromTargets({
        targets: data.settings?.ads_control?.targets ?? {}, adBudgets: data.ad_budgets ?? [], salesTargets: data.sales_targets ?? [],
        month: planMonth, channelsByBrand: adChannelsByBrand(scopedAll, monthView ? monthRange : range),
      });
    const planDay = monthView ? paceDay : shownTo;
    const spendCoverage = { today, accountHealth: ads.pilot?.summary?.accountHealth, from: ads.pilot?.summary?.from };
    const currentSpend = real ? salesSpendByBrand(scopedAll, sumRange, spendCoverage) : null;
    const previousSpend = real ? salesSpendByBrand(scopedAll, prevRange, spendCoverage) : null;
    const metaTotals = adsByBrandChannel(scopedAll, sumRange, brands, plans.adBudgets, planDay, plans.salesTargets, prevRange).map((row) => {
      if (!real) return row;
      const spend = currentSpend[row.id] ?? null;
      const prevSpend = previousSpend[row.id] ?? null;
      const incompleteAds = spend == null && !row.channels.some((c) => c.foreignCurrency);
      return { ...row, spend, prevSpend, incompleteAds, spendChangePct: change(spend, prevSpend) };
    });
    const selectedRows = adFactRows(scoped, sumRange);
    const dayRange = (r) => ({ requireComplete: true, from: isoDay(new Date(r.start)), to: isoDay(new Date(new Date(r.end).getTime() - 1)), today });
    const salesRows = (ads.sales ?? []).filter((f) => connectedIds.includes(f.brand_id) &&
      (!f.source || f.source === (f.brand_id === "b_jt" ? "tmk" : "crm")));
    const salesRange = dayRange(sumRange);
    const sales = real ? salesFactsByBrand(salesRows, salesRange) : null;
    const reportedBrands = new Set(salesRows.filter((r) => r.fact_date >= salesRange.from && r.fact_date <= salesRange.to).map((r) => r.brand_id));
    const prevSales = real ? salesFactsByBrand(salesRows, dayRange(prevRange)) : null;
    const brandTotals = real ? applySalesToBrands(metaTotals, { sales, prevSales, basis: revenueBasis, sourceBrandIds: SALES_BRAND_IDS }) : metaTotals;
    const filteredBrands = channel === "all" ? brandTotals : adsByBrandChannel(scoped, sumRange, brands, plans.adBudgets, planDay, plans.salesTargets, prevRange);
    const filteredById = new Map(filteredBrands.map((brand) => [brand.id, brand]));
    const summary = real ? applySalesToSummary(adsCompanySummary(brandTotals, paceDay), brandTotals, paceDay) : adsCompanySummary(brandTotals, paceDay);
    summary.incompleteAds = brandTotals.some((b) => b.incompleteAds);
    summary.foreignCurrency = brandTotals.some((b) => b.channels.some((c) => c.foreignCurrency));
    summary.selectedChannel = channelResult(selectedRows, channel);
    let pipelines, overallPipeline;
    let goals;
    let funnelBrandIds = null, funnelExcludedNames = [];   // กราฟแนวโน้มใช้ชุดเดียวกับกล่อง funnel (ตรวจรอบ 28 ก.ย.)
    if (real) {
      const coverage = metricCoverage(salesRows);
      const pipeSales = sales;
      const previousRange = dayRange(before);
      const pipePrev = salesFactsByBrand(salesRows, previousRange);
      const metaRows = adFactRows(filterByChannel(scopedAll, "Meta Ads"), range);
      const byId = new Map(brandTotals.map((brand) => [brand.id, brand]));
      /* ค่าแอดใช้ยอดระดับแบรนด์ที่คิดไว้แล้ว (ทุกแพลตฟอร์ม) — ยอดขายจริงไม่มีมิติแพลตฟอร์มโฆษณาให้แยก */
      pipelines = Object.fromEntries(brands.map((brand) => {
        const row = byId.get(brand.id);
        return [brand.id, salesPipeline({
          sales: pipeSales.get(brand.id) ?? null, prevSales: pipePrev.get(brand.id) ?? null,
          metaInquiries: metaChats(metaRows.filter((c) => c.brand_id === brand.id)),
          spend: row?.spend ?? null, prevSpend: row?.prevSpend ?? null,
          basis: revenueBasis, depositsSince: coverage.get(brand.id)?.deposits ?? null, from: shownFrom, to: dataTo, previousRange,
          waiting: !SALES_BRAND_IDS.includes(brand.id),
          // ระบบขายของบางแบรนด์ไม่มีครบทุกขั้น (JUNTAKARN ไม่มี Lead/มัดจำ) — ขั้นที่ไม่มีต้องขึ้น "—" ไม่ใช่ 0
          stages: funnelStagesOf(brand.id),
        })];
      }));
      /* ภาพรวม: รวมเฉพาะแบรนด์ที่มีแหล่งยอดขาย — ค่าแอดของแบรนด์ที่รอเชื่อมไม่นับ ไม่งั้น ROAS ภาพรวมต่ำเกินจริง */
      const mergeIds = (map, ids) => {
        const rows = ids.map((id) => map.get(id)).filter(Boolean);
        if (!rows.length || rows.length !== ids.length) return null;
        // ตัวไหนมีแบรนด์ที่ไม่รู้ (null เช่น Lead ก่อนระบบขายเก็บจริง) ภาพรวมตัวนั้น = ไม่รู้ ไม่ใช่นับเป็น 0
        return rows.reduce((acc, row) => Object.fromEntries(Object.keys(row).map((key) => [key, acc[key] === null || row[key] == null ? null : (acc[key] ?? 0) + row[key]])), {});
      };
      /* funnel ภาพรวม: นับเฉพาะแบรนด์ที่ระบบขายเก็บครบทุกขั้น — JUNTAKARN มี 2 ขั้น (คนทัก → ยืนยันออเดอร์)
         ถ้าเอามารวม คนทักของ JK จะเข้าไปอยู่ในตัวหารแต่ Lead เป็น 0 → %Lead ภาพรวมต่ำกว่าความจริง
         (ยอดขาย · ROAS · %Ads · งบ ยังรวม JUNTAKARN ตามปกติ) */
      const funnelIds = connectedIds.filter((id) => funnelStagesOf(id).length === FUNNEL_STAGE_KEYS.length);
      const funnelExcluded = connectedIds.filter((id) => !funnelIds.includes(id)).map((id) => brands.find((brand) => brand.id === id)?.name).filter(Boolean);
      const sourceCards = metaRows.filter((card) => funnelIds.includes(card.brand_id));
      const starts = funnelIds.map((id) => coverage.get(id)?.deposits).filter(Boolean).sort();
      const sourceRows = funnelIds.map((id) => byId.get(id)).filter(Boolean);
      overallPipeline = salesPipeline({
        sales: mergeIds(pipeSales, funnelIds), prevSales: mergeIds(pipePrev, funnelIds),
        metaInquiries: metaChats(sourceCards),
        spend: totalSpend(sourceRows, "spend"), prevSpend: totalSpend(sourceRows, "prevSpend"),
        basis: revenueBasis, depositsSince: starts[starts.length - 1] ?? null, from: shownFrom, to: dataTo, previousRange,
        stages: FUNNEL_STAGE_KEYS,   // แบรนด์ที่เข้า funnel ภาพรวมเก็บครบ 4 ขั้นทุกแบรนด์
      });
      if (funnelExcluded.length) overallPipeline = { ...overallPipeline, excluded: funnelExcluded };
      funnelBrandIds = funnelIds; funnelExcludedNames = funnelExcluded;
      /* ROAS · %Ads · CAC ภาพรวมต้องนับ "ทุกแบรนด์ที่มีแหล่งยอดขาย" ตามกติกาที่เขียนไว้ใน README
         ต่างจากขั้น funnel ที่นับเฉพาะแบรนด์ที่เก็บครบ — ไม่งั้นบนหน้าเดียวกันจะมี ROAS สองค่า
         (แผงประสิทธิภาพนับ 3 แบรนด์ = 9.05× แต่กราฟแนวโน้มกับ %Ads นับ 4 แบรนด์ = 8.04×)
         CPL ไม่รวม เพราะตัวหารคือ Lead ซึ่งมีเฉพาะแบรนด์ที่เก็บครบขั้นนั้น */
      const allRows = connectedIds.map((id) => byId.get(id));
      const allPipeline = salesPipeline({
        sales: mergeIds(pipeSales, connectedIds), prevSales: mergeIds(pipePrev, connectedIds),
        metaInquiries: null,
        spend: summary.includedSpend, prevSpend: totalSpend(allRows, "prevSpend"),
        basis: revenueBasis, depositsSince: starts[starts.length - 1] ?? null, from: shownFrom, to: dataTo,
        stages: FUNNEL_STAGE_KEYS,
      });
      const allRatios = new Map(["roas", "pctAds", "cac"].map((key) => [key, allPipeline.items.find((item) => item.key === key)]));
      overallPipeline = { ...overallPipeline, items: overallPipeline.items.map((item) => allRatios.get(item.key) ?? item) };
      /* เป้าภาพรวมต้องนับ "ชุดแบรนด์เดียวกับตัวเลขจริงที่มันเทียบ" — ซึ่งบนการ์ดภาพรวมมีสองชุด
           · ขั้น funnel + CPL = แบรนด์ที่เก็บครบทุกขั้น (JUNTAKARN ไม่มี Lead/มัดจำ)
           · ROAS + %Ads = ทุกแบรนด์ที่มีแหล่งยอดขาย (เหมือนตัวเลขจริงที่รวม JUNTAKARN)
         ถ้าใช้ชุดเดียวกันหมด จะได้เป้าคนทัก 6,566 เทียบของจริง 2,769 หรือเป้า ROAS 8.76 เทียบของจริง 8.04 */
      const targetsFor = salesTargetsForScope(ads.salesGoals, goalMonth, revenueBasis);
      const funnelTargets = targetsFor(funnelIds);
      const allTargets = targetsFor(connectedIds);
      /* เป้า ROAS/%Ads ตั้งบนฐานธุรกิจ (เช่น TEAMDEE ลูกค้าใหม่) — จังหวะต้องเทียบกับอัตราฐานเดียวกัน (businessRates)
         ไม่ใช่อัตราของกลุ่มที่กำลังดู ไม่งั้นดู "รวม" แล้ว ROAS ยอดรวมจะผ่านเป้าลูกค้าใหม่ง่ายเกินจริง (อาร์ตขอ pace คืน 22 ธ.ค.) */
      const progress = (pipeline, targets, rates) => ({
        ...goalsFor(pipelineValues(pipeline), targets, targetPeriod),
        business: targets.business ? {
          ...targets.business,
          progress: goalsFor({ roas: rates?.roas ?? null, pctAds: rates?.pctAds ?? null }, { roas: targets.business.roas, pctAds: targets.business.pctAds }, targetPeriod),
        } : null,
      });
      goals = {
        overall: progress(overallPipeline, { ...funnelTargets, roas: allTargets.roas, pctAds: allTargets.pctAds, business: allTargets.business }, summary.businessRates),
        byBrand: Object.fromEntries(brandTotals.map(({ id, businessRates }) => [id, progress(pipelines[id], targetsFor([id]), businessRates)])),
      };
    } else {
      /* ข้อมูลจำลอง: เป้าจากหน้าตั้งค่าเดิม */
      pipelines = Object.fromEntries(brands.map((brand) => [brand.id, adsSalePipeline(scopedAll.filter((card) => card.brand_id === brand.id), range, before)]));
      overallPipeline = adsSalePipeline(scopedAll, range, before);
      const savedTargets = data.settings?.ads_control?.targets ?? {};
      const demoTargets = (targets) => revenueBasis === "total" ? targets : { ...targets, roas: null, pctAds: null };
      goals = {
        overall: goalsFor({ ...pipelineValues(overallPipeline), pctAds: share(summary.spend, summary.revenue) }, demoTargets(combineTargets(brands.map((brand) => savedTargets[brand.id]))), targetPeriod),
        byBrand: Object.fromEntries(brandTotals.map((brand) => [brand.id, goalsFor({ ...pipelineValues(pipelines[brand.id]), pctAds: brand.pctAds }, demoTargets(normalizeTargets(savedTargets[brand.id])), targetPeriod)])),
      };
    }
    /* ---------- ชั้นตัดสินใจของหน้า Overview (รื้อ 21 ก.ย. 69) ----------
       ทุกการ์ดอ่านจากชุดนี้ชุดเดียว — จังหวะ · คำแนะนำ · เรื่องที่ต้องทำวันนี้
       ค่าแอดจาก Meta มาช้ากว่ายอดขาย 1 วันเสมอ จึงตั้งเพดานความเก่าไว้ 2 วัน
       (1 วันจะทำให้จังหวะงบขึ้น "ยังตัดสินใจไม่ได้" ทุกเช้า · เกิน 2 วัน = ท่อมีปัญหาจริง) */
    const clock = paceClock;
    const spendDays = adsDailySeries(scopedAll, monthRange).filter((day) => day.spend > 0);
    const spendThrough = freshness ? dataThrough : spendDays.at(-1)?.day ?? null;
    const paceSet = (row) => {
      const rev = paceOf({ actual: row.revenue, target: row.revTarget, clock });
      const budget = paceOf({ actual: row.spend, target: row.budget, clock, direction: "spend", freshThrough: spendThrough, staleAfterDays: 2 });
      return { rev, budget, advice: brandAdvice({ revPace: rev, budgetPace: budget }) };
    };
    const brandRows = brandTotals.map((brand) => ({
      ...brand, revShare: share(brand.revenue, summary.revenue), spendShare: share(brand.spend, summary.spend),
      incomplete: brand.salesSource === "none" && reportedBrands.has(brand.id),
      foreignCurrency: brand.channels.some((c) => c.foreignCurrency),
      allChannels: brand.channels, selectedChannel: channelResult(selectedRows.filter((c) => c.brand_id === brand.id), channel),
      channels: filteredById.get(brand.id)?.channels ?? [], pace2: monthView ? paceSet(brand) : null,
    }));
    const overallPace = monthView ? paceSet({ revenue: summary.revenue, revTarget: summary.revTarget, spend: summary.spend, budget: summary.budget }) : null;
    const partialPace = monthView && summary.partialTarget
      ? paceOf({ actual: summary.partialTarget.revenue, target: summary.partialTarget.target, clock }) : null;

    return {
      scoped,
      scopedAll, // ทุกช่องทาง — กราฟแนวโน้มแท็บที่ใช้ระบบขายหารด้วยค่าแอดทุกช่องทาง (ยอดขายไม่แยกตามแพลตฟอร์มโฆษณา)
      range,
      before,
      monthView,
      rangeLabel: rangeLabel(shownFrom, shownTo),
      beforeLabel: before.end > before.start ? rangeLabel(isoDay(before.start), isoDay(+new Date(before.end) - 1)) : null,
      compareLabel: compare === "lastMonth" ? "วันเดียวกันเดือนก่อน" : "ช่วงก่อนหน้า",
      revenueBasis,
      channelList: adsChannelList(scopedAll),
      summary,
      brands: brandRows,
      pipelines,
      overallPipeline, funnelBrandIds, funnelExcluded: funnelExcludedNames,
      goals,
      clock, asOf: paceClock.asOf,
      spendThrough, dataThrough, cutoff, spendCoverage,
      overallPace, partialPace,
      /* เงินจริงจากระบบขาย (สเปก 2026-09-26) — ข้อมูลตัวอย่างไม่มีระบบขาย = null (ไม่แสดงกล่อง) */
      cash: real ? cashSummary({ sales, brands: brandTotals }) : null,
    };
}
