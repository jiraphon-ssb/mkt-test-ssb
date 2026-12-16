/* ตารางสามระดับ + ป๊อปอัปการตั้งค่าตาม mockup · ตารางคงอยู่ขณะดูรายละเอียด */
import { useLocation } from "react-router-dom";
import { useCallback, useEffect, useMemo } from "react";
import { exampleSettings } from "./campaignExamples.js";
import { useCampaignSnapshots } from "./useCampaignSnapshots.js";
import { useCampaignResults, useCampaignSources } from "./useCampaignSources.js";
import { CampaignDesk } from "./CampaignDesk.jsx";
import { CompareControl } from "../ui/CompareControl.jsx";
import { useApp } from "../useMkt.jsx";
import { addDays, bangkok } from "../optimize/optimizeAnalysis.js";
import { reportWindow } from "../optimize/changeTracking.js";
import { optimizeDefaults } from "../optimize/activeComparison.js";
import { panelFields, panelFilters } from "./campaignNavigation.js";
import { factsNeedFrom, isoDay, periodRange, rangeLabel, shiftDay } from "../adsScope.js";
import { DataPending, isDataPending } from "../ads/DataPending.jsx";
import { buildCampaignsModel, campaignBudgetIndex } from "./campaignsModel.js";
import { useReportFilters } from "../ui/useReportFilters.js";
import { DateRangePicker } from "../ui/DateRangePicker.jsx";
import { useAdsData } from "../ads/useAdsData.js";
import { latestBudgets } from "../optimize/optimizeModel.js";
import { demoMetaBudgets } from "../optimize/demoBudgets.js";

import { buildCampaignInventory, findInventoryNode } from "./campaignExplorer.js";
import "../ads/adsWorkspace.css";
import "./campaignExplorer.css";
import "./campaignLedger.css";
import "./campaignDesk.css";

const CAMPAIGN_FILTERS = {
  ...panelFilters,
  optRange: { default: "", allowed: ["coverage", "short", "balanced", "week"] },
  span: { default: "", allowed: ["7", "14", "28"] },
  c: { default: "" },
  s: { default: "" },
  a: { default: "" },
  view: { default: "settings", allowed: ["settings", "results"] },
  q: { default: "" },
  status: { default: "all", allowed: ["all", "active", "paused"] },
  // รับลิงก์จากหน้าครีเอทีฟ/แท็บรุ่นก่อน แล้วแปลงมาเป็นรายการที่เลือก
  open: { default: "" },
  columns: { default: "results", allowed: ["results", "delivery"] },
  tab: { default: "", allowed: ["", "adset", "ad"] },
  fc: { default: "" },
  fs: { default: "" },
};
const closedDetail = { c: "", s: "", a: "", open: "", view: "settings" };
const campaignCalendar = {
  onEntry: (filters, today, search) => filters.panel === "optimize" && !search.has("compare")
    ? { ...filters, ...optimizeDefaults(filters, today) } : filters,
  localPeriod: filters => !!filters.optRange,
};

export function CampaignsView() {
  const { data, inBrandScope, brandFilter, brandIds, currentUser } = useApp();
  const todayLocal = bangkok();
  const [filters, updateFilters] = useReportFilters(CAMPAIGN_FILTERS, campaignCalendar);
  const setFilters = useCallback((fields, options) => {
    const manual = "period" in fields || "compare" in fields || "status" in fields;
    updateFilters(manual ? { optRange: "", ...fields } : fields, options);
  }, [updateFilters]);
  const { state } = useLocation();
  const observation = state?.observation;
  useEffect(() => {
    if (observation) setFilters(panelFields({ page: "history", days: 7, detail: true, observation }), { state: null });
  }, [observation, setFilters]);
  const analysis = filters.panel === "optimize" || filters.panel === "breakdown";
  const includeHistory = filters.panel === "history" || !!observation;
  const need = reportWindow(filters, todayLocal);
  useEffect(() => {
    if (filters.span) setFilters({ span: "", period: "custom", from: need.from, to: need.to });
  }, [filters.span, need.from, need.to, setFilters]);
  const loaded = useAdsData({
    needFrom: [
      factsNeedFrom(filters, todayLocal),
      shiftDay(todayLocal, includeHistory ? -75 : -31),
      ...(analysis || includeHistory ? [need.before, addDays(need.followFrom, -14)] : []),
    ].sort()[0],
    media: true,
  });
  const ads = { ...loaded, cards: useCampaignResults(loaded) };
  const reportFilters = useMemo(
    () => ({
      period: filters.period,
      from: filters.from,
      to: filters.to,
      compare: filters.compare,
      channel: filters.channel,
      brand: filters.brand,
      basis: filters.basis,
    }),
    [filters.period, filters.from, filters.to, filters.compare, filters.channel, filters.brand, filters.basis],
  );
  // เปิดป๊อปอัปไม่คำนวณตารางใหม่ จึงรักษาการแบ่งหน้าและการเรียงไว้
  const v = useMemo(
    () => buildCampaignsModel({ data, ads, inBrandScope, brandFilter, filters: reportFilters, todayLocal }), // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      data,
      ads.cards,
      ads.metaBudgets,
      ads.mockFallback,
      ads.source,
      ads.pilot?.summary,
      ads.pilot?.status,
      ads.sales,
      ads.salesGoals,
      inBrandScope,
      brandFilter,
      reportFilters,
      todayLocal,
    ],
  );
  // ข้อมูลงบล่าสุดไม่เปลี่ยนตามวันที่ดูผลงาน · โหมดตัวอย่างใช้เดือนปัจจุบันคงที่
  const budgets = useMemo(
    () => ads.source === "meta_pilot"
      ? campaignBudgetIndex(ads.metaBudgets)
      : latestBudgets(demoMetaBudgets(v.cards, periodRange("mtd", null, null), todayLocal)),
    [ads.source, ads.metaBudgets, v.cards, todayLocal],
  );
  const w = useMemo(() => reportWindow(reportFilters, todayLocal, v.cutoff), [reportFilters, todayLocal, v.cutoff]);
  const sources = useCampaignSources(ads, v, filters, w);
  const since = [shiftDay(todayLocal, -60), shiftDay(w.followFrom, -15)].sort()[0];
  const snapshot = useCampaignSnapshots(ads, todayLocal, v.brands, includeHistory ? shiftDay(todayLocal, -200) : since);
  const examples = useMemo(() => ads.source === "mock" ? exampleSettings(todayLocal) : null, [ads.source, todayLocal]);
  const inventory = useMemo(
    () =>
      buildCampaignInventory(sources.cards, {
        resultRange: v.range,
        brands: v.brands,
        selectedBrand: v.selectedBrand,
        campaignBudgets: budgets,
        snapshots: examples?.rows ?? snapshot.rows,
        connections: examples?.connections ?? ads.connections,
        channel: filters.channel,
        demoDay: ads.source === "mock" ? todayLocal : null,
      }),
    [
      sources.cards,
      v.range,
      v.brands,
      v.selectedBrand,
      budgets,
      examples,
      snapshot.rows,
      ads.connections,
      filters.channel,
      ads.source,
      todayLocal,
    ],
  );
  const budgetFor = useCallback((node) => {
    if (ads.source === "meta_pilot" && (node.connectionId || node.accountId)) return budgets.get(node.c) ?? null;
    return budgets.get(node.externalId) ?? budgets.get(node.c) ?? null;
  }, [budgets, ads.source]);
  const campaignMetaFor = useCallback(
    (node) =>
      ads.source === "meta_pilot"
        ? null
        : (data.campaign_budgets ?? []).find((r) =>
          r.brand_id === node.brandId && r.channel === node.platform && r.campaign === node.name &&
          r.month === todayLocal.slice(0, 7)
        ),
    [ads.source, data.campaign_budgets, todayLocal],
  );
  const matches = filters.open ? inventory.roots.filter((n) => n.name === filters.open) : [];
  const openKey = inventory.aliases.get(filters.open) || (matches.length === 1 ? matches[0].c : null);
  useEffect(() => {
    if (openKey) setFilters({ c: openKey, s: "", a: "", view: "settings", open: "" });
  }, [openKey, setFilters]);
  const effectiveFilters = inventory.aliases.get(filters.fc)
    ? { ...filters, fc: inventory.aliases.get(filters.fc) }
    : filters;
  const selected = filters.open && !openKey ? null : findInventoryNode(inventory, filters);
  const detailOpen = Boolean(filters.c || filters.open) && !v.loading && !v.loadError;
  const shownFrom = isoDay(new Date(v.range.start));
  const shownTo = v.range.end > v.range.start ? isoDay(new Date(new Date(v.range.end).getTime() - 1)) : shownFrom;
  const pendingReport =
    isDataPending({ real: ads.source === "meta_pilot", range: v.range, dataThrough: v.dataThrough, hasData: !v.scopeEmpty })
      ? <DataPending label={rangeLabel(shownFrom, shownTo)} through={v.dataThrough} />
      : null;
  const renderReportControls = (fullDays) => {
    const reportTo = !fullDays ? shownTo : w.invalid || !w.days ? w.to : w.end;
    return (
      <>
        <CompareControl period={filters.period} value={filters.compare} onChange={(compare) => setFilters({ compare })} />
        <DateRangePicker
          period={filters.period}
          customLabel={fullDays && filters.optRange && w.days ? "ช่วงละ " + w.days + " วัน" : undefined}
          from={fullDays ? w.from : shownFrom}
          to={fullDays && filters.period === "custom" ? w.to : reportTo}
          displayTo={reportTo}
          max={todayLocal}
          through={v.cutoff ?? (fullDays ? shiftDay(todayLocal, -1) : null)}
          onChange={({ period, from, to }) => setFilters({ period, from, to })}
        />
      </>
    );
  };
  const storeKey = JSON.stringify([
    "ssb.campaigns.workspace.v1",
    currentUser?.id,
    ads.source,
    brandIds?.length ? [...brandIds].sort() : brandFilter,
  ]);
  return (
    <CampaignDesk
      key={storeKey}
      {...{
        storeKey,
        snapshot,
        inventory,
        sources,
        w,
        examples,
        observation,
        v,
        filters: effectiveFilters,
        setFilters,
        ads,
        budgetFor,
        campaignMetaFor,
        renderReportControls,
        pendingReport,
        todayLocal,
        selected,
        detailOpen,
        closedDetail,
      }}
    />
  );
}
