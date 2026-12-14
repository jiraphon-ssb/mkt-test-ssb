/* ตารางสามระดับ + ป๊อปอัปการตั้งค่าตาม mockup · ตารางคงอยู่ขณะดูรายละเอียด */
import { useLocation } from "react-router-dom";
import { useCallback, useEffect, useMemo, useState } from "react";
import { exampleSettings } from "./campaignExamples.js";
import { useCampaignSnapshots } from "./useCampaignSnapshots.js";
import { CampaignDesk } from "./CampaignDesk.jsx";
import { CompareControl } from "../ui/CompareControl.jsx";
import { useApp } from "../useMkt.jsx";
import { factsNeedFrom, isoDay, periodRange, rangeLabel, shiftDay } from "../adsScope.js";
import { DataPending, isDataPending } from "../ads/DataPending.jsx";
import { buildCampaignsModel } from "./campaignsModel.js";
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

export function CampaignsView() {
  const { data, inBrandScope, brandFilter, brandIds, currentUser } = useApp();
  const todayLocal = isoDay(new Date());
  const [filters, setFilters] = useReportFilters(CAMPAIGN_FILTERS);
  const { state } = useLocation();
  const [observation] = useState(() => state?.observation);
  const [includeHistory, setIncludeHistory] = useState(Boolean(observation));
  const observedFrom = observation && Number.isFinite(Date.parse(observation.at))
    ? shiftDay(isoDay(new Date(observation.at)), -8) : todayLocal;
  const ads = useAdsData({
    needFrom: [observedFrom, factsNeedFrom(filters, todayLocal), shiftDay(todayLocal, includeHistory ? -75 : -31)].sort()[0],
    media: true,
  });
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
      ads.pilot?.summary?.lastSuccessAt,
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
    () =>
      latestBudgets(
        ads.source === "meta_pilot" ? ads.metaBudgets ?? [] : demoMetaBudgets(v.cards, periodRange("mtd", null, null), todayLocal),
      ),
    [ads.source, ads.metaBudgets, v.cards, todayLocal],
  );
  const snapshot = useCampaignSnapshots(ads, todayLocal, v.brands, observation ? shiftDay(todayLocal, -200) : undefined);
  const examples = useMemo(() => ads.source === "mock" ? exampleSettings(todayLocal) : null, [ads.source, todayLocal]);
  const inventory = useMemo(
    () =>
      buildCampaignInventory(v.cards, {
        brands: v.brands,
        selectedBrand: v.selectedBrand,
        campaignBudgets: budgets,
        snapshots: examples?.rows ?? snapshot.rows,
        connections: examples?.connections ?? ads.connections,
        channel: filters.channel,
        demoDay: ads.source === "mock" ? todayLocal : null,
      }),
    [v.cards, v.brands, v.selectedBrand, budgets, examples, snapshot.rows, ads.connections, filters.channel, ads.source, todayLocal],
  );
  const budgetFor = useCallback((node) => {
    const value = budgets.get(node.externalId) ?? budgets.get(node.c);
    return value && (!node.connectionId || value.connection_id === node.connectionId) ? value : null;
  }, [budgets]);
  const campaignMetaFor = useCallback(
    (node) =>
      ads.source === "meta_pilot"
        ? null
        : (data.campaign_budgets ?? []).find((r) =>
          r.brand_id === node.brandId && r.channel === node.platform && r.campaign === node.name && r.month === todayLocal.slice(0, 7)
        ),
    [ads.source, data.campaign_budgets, todayLocal],
  );
  const matches = filters.open ? inventory.roots.filter((n) => n.name === filters.open) : [];
  const openKey = inventory.aliases.get(filters.open) || (matches.length === 1 ? matches[0].c : null);
  useEffect(() => {
    if (openKey) setFilters({ c: openKey, s: "", a: "", view: "settings", open: "" });
  }, [openKey, setFilters]);
  const effectiveFilters = inventory.aliases.get(filters.fc) ? { ...filters, fc: inventory.aliases.get(filters.fc) } : filters;
  const selected = filters.open && !openKey ? null : findInventoryNode(inventory, filters);
  const onSelect = (node) => setFilters({ c: node.c, s: node.s, a: node.a, view: "settings", open: "" }, { push: true });
  const onClose = () => setFilters(closedDetail);
  const detailOpen = Boolean(filters.c || filters.open) && !v.loading && !v.loadError;
  const shownFrom = isoDay(new Date(v.range.start));
  const shownTo = v.range.end > v.range.start ? isoDay(new Date(new Date(v.range.end).getTime() - 1)) : shownFrom;
  const pendingReport =
    isDataPending({ real: ads.source === "meta_pilot", range: v.range, dataThrough: v.dataThrough, hasData: !v.scopeEmpty })
      ? <DataPending label={rangeLabel(shownFrom, shownTo)} through={v.dataThrough} />
      : null;
  const reportControls = (
    <>
      <CompareControl period={filters.period} value={filters.compare} onChange={(compare) => setFilters({ compare })} />
      <DateRangePicker
        period={filters.period}
        from={shownFrom}
        to={shownTo}
        max={todayLocal}
        through={v.cutoff}
        onChange={({ period, from, to }) => setFilters({ period, from, to })}
      />
    </>
  );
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
        setIncludeHistory,
        observation,
        v,
        filters: effectiveFilters,
        setFilters,
        ads,
        budgetFor,
        campaignMetaFor,
        reportControls,
        pendingReport,
        todayLocal,
        selected,
        detailOpen,
        onSelect,
        onClose,
        closedDetail,
      }}
    />
  );
}
