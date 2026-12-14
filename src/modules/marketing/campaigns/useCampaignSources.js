import { useEffect, useMemo, useState } from "react";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { googleMatch } from "../optimize/optimizeAnalysis.js";
import { googleCampaignSource } from "../optimize/googleCampaignSource.js";

// Older in-memory ChatGPT cards only have a configured event. Keep the previous
// day-level check for them. Never override an explicit failed fact/run join.
const needsRun = (c) => c.source === "openai" && !c.account_level && c.result_verified == null;
export function useCampaignResults(ads) {
  const cards = ads.cards;
  const legacy = useMemo(() => ads.source === "meta_pilot" && cards.some(needsRun), [ads.source, cards]);
  const [history, setHistory] = useState(null);
  useEffect(() => {
    if (!legacy) return;
    let cancelled = false;
    apiClient.ads.syncCoverage().then((runs) => {
      if (!cancelled) setHistory({ cards, runs });
    }).catch(() => {
      if (!cancelled) setHistory(null);
    });
    return () => { cancelled = true; };
  }, [legacy, cards]);
  return useMemo(() => {
    if (ads.source !== "meta_pilot") return cards;
    const runs = history?.cards === cards ? history.runs : [];
    return cards.map((c) => {
      if (c.result_verified !== false && !needsRun(c)) return c;
      const event = c.result_event ?? c.metrics?.result_event;
      if (needsRun(c) && event && runs.find((r) => r.connection_id === c.connection_id &&
        r.range_from <= c.fact_date && r.range_to >= c.fact_date)?.lead_event === event) {
        return { ...c, result_verified: true };
      }
      const unknown = { result_event: null, result_label: "ผลลัพธ์ (ยังไม่ยืนยัน)" };
      return {
        ...c, ...unknown, result_verified: false,
        metrics: { ...c.metrics, ...unknown, leads: null, conversions: null, cpl: null },
      };
    });
  }, [cards, history, ads.source]);
}

// Hold one account/date-specific response while navigating from Optimize to its evidence.
// Campaign totals from Google never become ad or ad-set measurements.
export function useCampaignSources(ads, v, filters, w) {
  const [record, setRecord] = useState(null);
  const [retry, setRetry] = useState(0);
  const linked = useMemo(() => ads.source === "meta_pilot" &&
      v.brands.some((b) => b.id === "b_td" && (v.selectedBrand === "all" || v.selectedBrand === b.id))
    ? (ads.connections ?? []).filter((c) => c.provider === "google" && c.brand_id === "b_td" && c.status !== "disabled")
    : [], [ads.source, ads.connections, v.selectedBrand, v.brands]);
  const key = linked.length && !w.invalid && w.days > 0
    ? JSON.stringify([linked.map((c) => c.id), w.end, w.days, ads.pilot?.loadedAt, retry]) : null;
  const active = filters.panel === "optimize" || (["breakdown", "history", "compare"].includes(filters.panel) &&
    ["all", "Google Ads"].includes(filters.channel));
  const loading = !!key && active && record?.key !== key;
  useEffect(() => {
    if (!loading) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      let data = null;
      try {
        data = await apiClient.ads.googleReports(w.days, true, w.end);
      } catch { /* The synchronized rows remain available. */ }
      if (!cancelled) setRecord({ key, data });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, loading, w.days, w.end]);
  const report = key && record?.key === key ? record.data : null;
  const google = linked.find((c) => c.id === report?.connection?.id);
  const matched = googleMatch(report, google, w);
  const result = useMemo(() => {
    if (!loading) return googleCampaignSource(v.cards, report, google, w);
    const checking = new Set(linked.map((link) => link.id));
    const cards = v.cards.map((c) => c.source === "google" && checking.has(c.connection_id)
      ? { ...c, sourceIssue: "กำลังตรวจยอด Google" } : c);
    return { cards, only: [], conflicts: 0, available: false };
  }, [v.cards, loading, report, google, linked, w]);
  return { ...result, report, loading, linked, google, matched, retry: () => setRetry((n) => n + 1) };
}
