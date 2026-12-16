import { daysInclusive } from "../adsScope.js";
import { dayText } from "../campaigns/campaignInsights.js";
import { calendarIssue } from "../campaigns/comparisonCoverage.js";
import { addDays, channels, staleConnection } from "./optimizeAnalysis.js";
import { adjacentPair, comparisonDays, startDay } from "./queueGuidance.js";

const providers = new Map(Object.entries(channels).map(([key, name]) => [name, key]));
const BALANCED_DAYS = 4;
const WEEK_DAYS = 7;

export function presetFilters(key, { from, to }) {
  return { period: "custom", compare: "previous", from, to, span: "", status: "active", optRange: key };
}

// An explicit report link, a saved view or a drill-down owns its dates.
export function optimizeDefaults(filters, today) {
  if (filters.span || filters.tab || filters.fc || filters.fs || filters.item || filters.context ||
      filters.status === "paused" || filters.channel === "ChatGPT Ads") return {};
  return presetFilters("balanced", adjacentPair(addDays(today, -1), BALANCED_DAYS));
}

function sameDates(pair, w) {
  return pair && pair.from === w.start && pair.to === w.end && pair.before === w.before && pair.until === w.until;
}

const stopped = new Set(["PAUSED", "REMOVED", "DELETED", "ARCHIVED"]);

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
  return planWindows(roots, w, connections, demo, []);
}

function planWindows(roots, w, connections, demo, fixed) {
  if (!w.days || w.invalid) return null;
  const links = new Map((connections ?? []).map(link => [link.id, link]));
  const active = [], waiting = [], unknown = [], blocked = [], series = [];
  for (const node of roots) {
    const provider = providers.get(node.platform);
    if (!provider || node.status.on === false) continue;
    if (node.status.on !== true) {
      if (node.cards.some(c => c.fact_date >= w.start && c.fact_date <= w.end)) unknown.push(node);
      continue;
    }
    const stale = !demo && staleConnection(links.get(node.connectionId), w.today);
    // Keep the identities behind the denominator, including settings-only
    // campaigns. They are not review jobs and must never get synthetic facts.
    active.push({ node, provider, stale });
    const inPeriod = c => c.fact_date >= w.before && c.fact_date <= w.end;
    if (stale || node.cards.some(c => inPeriod(c) && stopped.has(c.liveStatus))) {
      blocked.push(node);
      continue;
    }
    const days = comparisonDays(node.cards, provider, w, demo);
    // Reuse the same daily units across presets. A bad day outside a shorter
    // pair must not invalidate it. Never infer a zero from an absent date.
    const unit = days.get(w.end);
    if (fixed.length && unit) {
      let run = 0;
      while (run < 2 * WEEK_DAYS && days.get(addDays(w.end, -run)) === unit) run++;
      for (const option of fixed) if (option.pair && run >= 2 * option.pair.days) option.count++;
    }
    if (node.cards.some(c => inPeriod(c) && (c.sourceIssue || c.syncHeld || c.live))) {
      blocked.push(node);
    } else if (!days.size) {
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
  const total = active.length;
  if (!total && !unknown.length) return null;
  const summary = { total, active, waiting, unknown, blocked, count: series.length };
  if (blocked.length || !series.length) return { ...summary, pair: null };
  if (coversSelection(series, w)) {
    return { ...summary, current: true, pair: { from: w.start, to: w.end, before: w.before, until: w.until, days: w.days } };
  }
  return { ...summary, pair: latestPair(series, w) };
}

// A short selection must not truncate the other previews. Inspect at least two
// weeks ending on the same completed day, even after choosing a two-day pair.
export function comparisonPresets({ roots, w, connections = [], demo = false, selected }) {
  if (!w.days || w.invalid) return null;
  const earliest = addDays(w.today, -200);
  const days = Math.min(WEEK_DAYS, Math.floor(daysInclusive(earliest, w.end) / 2));
  const scan = adjacentPair(w.end, days);
  const horizon = w.days < days
    ? { ...w, start: scan.from, before: scan.before, until: scan.until, days, previousDays: days } : w;
  const short = { key:"short", pair:adjacentPair(w.end, 2), count:0 };
  const fixed = [
    { key: "balanced", label: "สมดุลที่สุด", pair: adjacentPair(w.end, BALANCED_DAYS), count: 0 },
    { key: "week", label: "ครบสัปดาห์", pair: adjacentPair(w.end, WEEK_DAYS), count: 0 },
  ];
  for (const option of [short,...fixed]) if (option.pair.before < earliest) option.pair = null;
  const common = planWindows(roots, horizon, connections, demo, [short,...fixed]);
  if (!common) return null;
  const coverage = { key: "coverage", label: "ครอบคลุมที่สุด", pair: common.pair, count: common.pair ? common.count : 0 };
  const options = [coverage, ...fixed];
  // The common dates may equal a fixed preset. Highlight only the user's choice.
  const current = [...fixed, coverage].filter(option => sameDates(option.pair, w));
  return { ...common, options, short, selected: (current.find(o => o.key === selected) ?? current[0])?.key };
}
