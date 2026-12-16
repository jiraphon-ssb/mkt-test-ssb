import { addDays } from "./optimizeAnalysis.js";

// Candidate only. The normal report rechecks Google, the date windows and source status.
export function availableWindow(row, w) {
  if (!row.node || !w.days || row.stale || row.syncHeld || row.liveOnly || row.group !== "limited") return null;
  const byDay = new Map();
  for (const c of row.node.cards) {
    if (!c.fact_date || c.account_level || c.fact_date > w.end || c.fact_date < w.before) continue;
    const unit = row.provider === "google" ? "conversions" : c.result_event;
    const valid = unit && !c.provisional && c.result_verified !== false && !c.syncHeld &&
      Number.isFinite(c.metrics?.spend) && Number.isFinite(c.metrics?.leads);
    const key = valid ? JSON.stringify([unit, c.currency ?? "THB"]) : null;
    const prev = byDay.get(c.fact_date);
    byDay.set(c.fact_date, prev === undefined || prev === key ? key : null);
  }
  let length = 0;
  const last = byDay.get(w.end);
  while (last && length < Math.min(28, w.days * 2) && byDay.get(addDays(w.end, -length)) === last) length++;
  const days = Math.floor(length / 2);
  const before = addDays(w.end, 1 - 2 * days);
  if (!days || (days === w.days && before === w.before)) return null;
  return { from: addDays(w.end, 1 - days), to: w.end, before, until: addDays(w.end, -days), days };
}

// Explain a fall in units without attributing causality or double-counting the parent.
export function firstCreative(row) {
  if (!row.comparable || row.intervention || row.group !== "check" || row.now.results >= row.prev.results) return null;
  return row.signals.filter(s => s.node.kind === "ad" && s.diff.leads < 0 && s.now.leads != null)
    .sort((a,b) => a.diff.leads - b.diff.leads)[0] ?? null;
}
