// A provider can revise spend after the original import. When the only missing
// evidence is the Meta action type, replay the stored values *only* if the
// provider reproduces every single ad's event count for that attribution window.
// File rows, changed keys, added rows and unknown counts are never eligible.
export function confirmMetaEvents(stored, fresh, event) {
  const key = r => JSON.stringify([r.fact_date,r.campaign_id,r.ad_group_id,r.ad_id]);
  const source = new Map(fresh.map(r => [key(r),r]));
  const finite = value => Number.isFinite(value) && value >= 0;
  if (!event || !stored.length || source.size !== fresh.length || stored.length !== fresh.length ||
    new Set(stored.map(key)).size !== stored.length) return { state:"keys_changed" };
  let diff = 0, largest = 0, changed = 0;
  for (const old of stored) {
    const next = source.get(key(old));
    if (!next || !old.ad_id || !old.campaign_id || old.level !== "ad" || old.import_batch_id ||
      next.level !== "ad" || next.lead_event !== event || !old.attribution_window ||
      old.attribution_window !== next.attribution_window) return { state:"keys_changed" };
    if (![old.leads,next.leads,old.spend,next.spend].every(finite)) return { state:"incomplete" };
    if (old.leads !== next.leads) changed++;
    const delta = Math.round(next.spend*100) - Math.round(old.spend*100);
    diff += delta;
    largest = Math.max(largest, Math.abs(delta));
  }
  return { state:changed ? "events_changed" : "events_match", changed, diff, largest };
}
