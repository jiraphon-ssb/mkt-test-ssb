import { dayText } from "../campaigns/campaignInsights.js";
import { calendarIssue } from "../campaigns/comparisonCoverage.js";
import { addDays, channels, staleConnection } from "./optimizeAnalysis.js";
import { adjacentPair, comparisonDays, startDay } from "./queueGuidance.js";

const providers = new Map(Object.entries(channels).map(([key, name]) => [name, key]));

// Keep a valid calendar comparison (e.g. MTD), even when its windows are not adjacent.
function coversSelection(series, w) {
  if (calendarIssue(w)) return false;
  const dates = Array.from({ length: w.days }, (_, i) => [addDays(w.start, i), addDays(w.before, i)]).flat();
  return series.every(days => {
    const unit = days.get(w.end);
    return unit && dates.every(day => days.get(day) === unit);
  });
}

// Every campaign must cover the SAME dates. The event/currency must stay fixed
// within each campaign, but Meta and Google need not measure the same thing.
function latestPair(series, w) {
  let end, length = 0;
  for (let day = w.end; day >= w.before && length < w.days * 2; day = addDays(day, -1)) {
    if (length && !series.every(days => days.get(day) === days.get(end))) {
      if (length >= 2) break;
      length = 0;
    }
    if (!length) {
      if (!series.every(days => days.get(day))) continue;
      end = day;
    }
    length++;
  }
  return length < 2 ? null : adjacentPair(end, Math.floor(length / 2));
}

// Start from the scoped inventory, not a queue bucket or the campaigns with spend.
// In particular, allow a newly opened campaign with no facts to remain visible.
export function activeComparison({ roots, w, connections = [], demo = false }) {
  if (!w.days || w.invalid) return null;
  const links = new Map((connections ?? []).map(link => [link.id, link]));
  const waiting = [], unknown = [], blocked = [], series = [];
  for (const node of roots) {
    const provider = providers.get(node.platform);
    if (!provider || node.status.on === false) continue;
    if (node.status.on !== true) {
      if (node.cards.some(c => c.fact_date >= w.start && c.fact_date <= w.end)) unknown.push(node);
      continue;
    }
    const link = links.get(node.connectionId);
    const issue = node.cards.some(c => c.fact_date >= w.before && c.fact_date <= w.end &&
      (c.sourceIssue || c.syncHeld || c.live || ["PAUSED", "REMOVED", "DELETED", "ARCHIVED"].includes(c.liveStatus)));
    if (issue || (!demo && staleConnection(link, w.today))) {
      blocked.push(node);
      continue;
    }
    const days = comparisonDays(node.cards, provider, w, demo);
    if (!days.size) {
      const start = startDay(node.profile?.start_time);
      waiting.push({ node, reason: start && start > w.end ? "เริ่ม " + dayText(start) : "ยังไม่มีรายงานวันเต็ม" });
    } else if (![...days.values()].some(Boolean)) {
      blocked.push(node);
    } else if (days.size === 1) {
      waiting.push({ node, reason: "มีข้อมูลเพียง 1 วัน" });
    } else {
      series.push(days);
    }
  }
  const total = series.length + waiting.length + blocked.length;
  if (!total && !unknown.length) return null;
  const summary = { total, waiting, unknown, blocked, count: series.length };
  if (blocked.length || !series.length) return { ...summary, pair: null };
  if (coversSelection(series, w)) {
    return { ...summary, current: true, pair: { from: w.start, to: w.end, before: w.before, until: w.until, days: w.days } };
  }
  return { ...summary, pair: latestPair(series, w) };
}
