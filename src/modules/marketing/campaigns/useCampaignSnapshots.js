import { useEffect, useState } from "react";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { shiftDay } from "../adsScope.js";

const EMPTY = { rows: [], failed: false, pending: false };
export function useCampaignSnapshots(ads, today, brands, since = shiftDay(today, -60)) {
  const [result, setResult] = useState(EMPTY);
  const [attempt, retry] = useState(0);
  const ids = (ads.connections ?? []).filter((c) => c.status !== "disabled" && brands.some((b) => b.id === c.brand_id))
    .map((c) => c.id).sort().join(",");
  const ready = ads.source === "meta_pilot" && ads.pilot?.status === "ready" && !!ids;
  const revision = JSON.stringify([ads.pilot?.loadedAt, attempt, since]);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    apiClient.ads.settingSnapshots({ since, connectionIds: ids.split(",") })
      .then((rows) => {
        if (live) setResult({ ...EMPTY, rows, ids, revision, today });
      })
      .catch(() => {
        if (live) setResult({ ...EMPTY, failed: true, ids, revision, today });
      });
    return () => {
      live = false;
    };
  }, [ids, ready, revision, today, since]);
  if (!ready) return EMPTY;
  if (result.ids !== ids || result.revision !== revision || result.today !== today) return { ...EMPTY, pending: true };
  return { ...result, retry: () => retry((n) => n + 1) };
}
