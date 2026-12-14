import { daysInclusive, isoDay } from "../adsScope.js";

// Demo cards can have a timestamp without a daily fact. Use the report's local calendar.
export function factDay(card) {
  if (card.fact_date) return card.fact_date;
  const at = card.brief?.publish_at ?? card.metrics?.measured_at;
  return Number.isFinite(Date.parse(at)) ? isoDay(new Date(at)) : null;
}

// The reporting windows use inclusive dates. The range objects below use an exclusive end.
export function calendarIssue({ start, until, days, previousDays = days }) {
  if (until >= start) return "ช่วงเทียบซ้อนกัน";
  if (previousDays !== days) return "จำนวนวันไม่เท่ากัน";
  return null;
}
// A measured zero counts as a day. Never infer zeros for a missing day.
export function comparisonCoverage(periods, now, before, partial = false) {
  const { days, previousDays = days } = periods;
  const issue = calendarIssue(periods) ?? (partial ? "มีข้อมูลวันที่ยังไม่เต็มวัน"
    : !days || now !== days || before !== previousDays ? "ข้อมูลรายวันไม่ครบ" : null);
  return { days, previousDays, now, before, issue };
}

const first = (range) => isoDay(new Date(range.start));
const last = (range) => isoDay(new Date(Date.parse(range.end) - 1));
export const rangeDays = (range) => daysInclusive(first(range), last(range));

export function rangeCoverage(range, prevRange, now, before) {
  if (!prevRange) return null;
  const coverage = comparisonCoverage({
    start: first(range), until: last(prevRange), days: rangeDays(range), previousDays: rangeDays(prevRange),
  }, now.days, before.days, range.provisional || prevRange.provisional || now.provisional || before.provisional);
  return { ...coverage, issue: now.sourceIssue || before.sourceIssue || coverage.issue };
}

export function coverageText({ before, previousDays, now, days }) {
  return "ช่วงก่อน " + before + "/" + previousDays + " วัน · ช่วงล่าสุด " + now + "/" + days + " วัน";
}
