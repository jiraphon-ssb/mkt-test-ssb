import { daysInclusive } from "../adsScope.js";
import { dayText } from "../campaigns/campaignInsights.js";
import { calendarIssue } from "../campaigns/comparisonCoverage.js";
import { addDays } from "./optimizeAnalysis.js";
import { comparisonDays, comparisonInfo, startDay } from "./queueGuidance.js";

// The last calendar day with possible delivery counts, even if delivery ends
// at 21:00. An exact midnight stop leaves the preceding day as the last one.
function lastDay(end) {
  const day = startDay(end);
  if (!day || end.length === 10) return day;
  const midnight = Date.parse(day + "T00:00:00+07:00");
  const at = Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/.test(end) ? end : end + "+07:00");
  if (!Number.isFinite(at)) return null;
  return at === midnight ? addDays(day, -1) : day;
}

function deliveryLimit(node) {
  const campaign = lastDay(node.profile?.end_time);
  // An individual short ad set does not constrain the whole campaign. Only
  // use an earlier deadline if all remaining sets have a known end.
  const sets = (node.children ?? []).filter(child => child.kind === "adset" && child.status?.on !== false);
  const ends = sets.map(child => child.status?.on && lastDay(child.profile?.end_time));
  const last = ends.length && ends.every(Boolean) ? ends.sort().at(-1) : null;
  if (last && (!campaign || last < campaign)) return { end: last, bySets: true };
  return { end: campaign, bySets: false };
}

const check = (reason, note = "ตรวจข้อมูลก่อน") => ({ kind: "check", reason, note });

// A forecast is for a rolling pair ending yesterday, never for changing the
// contents of a historical report. A hole resets the run, even if totals look full.
export function comparisonReadiness(row, gap, w, demo = false) {
  const { node } = row;
  const issue = calendarIssue(w);
  if (issue) return check(issue, "เลือกสองช่วงที่ยาวเท่ากันและไม่ซ้อนกัน");
  if (row.stale || row.syncHeld || row.sourceIssue || row.liveOnly) {
    return check(row.sourceIssue || "รอข้อมูลที่ซิงก์สำเร็จ", "ตรวจการซิงก์");
  }
  if (row.mixed || row.previousEventIssue || gap.fileDays.length || gap.kind === "other") {
    return check(gap.reasons[0]);
  }
  if (!node || node.status?.on !== true || row.group === "off") {
    return check(node?.status?.on === false ? "แคมเปญหยุดอยู่" : "ยังยืนยันสถานะเปิดไม่ได้", "ตรวจสถานะการส่ง");
  }
  if (w.end !== addDays(w.today, -1) || w.until !== addDays(w.start, -1) || ["mtd", "wtd"].includes(w.period)) {
    return check(gap.reasons[0], "เลือกช่วงล่าสุดที่ต่อกันเพื่อดูวันพร้อม");
  }

  const days = comparisonDays(node.cards, row.provider, w, demo);
  if ([...days.values()].some(unit => !unit)) return check("ยังยืนยันผลหรือค่าแอดบางวันไม่ได้");
  if (new Set(days.values()).size > 1) return check("ชนิดผลหรือสกุลเงินต่างกันระหว่างวัน");
  const required = w.days * 2;
  let run = 0;
  while (run < required && days.has(addDays(w.end, -run))) run++;
  if (run >= required) return check(gap.reasons[0]);
  const launch = gap.start;
  const future = launch && launch > w.today;
  const first = future ? launch : addDays(w.today, -run);
  const neededThrough = addDays(first, required - 1);
  const ready = addDays(neededThrough, 1);
  const { end, bySets } = deliveryLimit(node);
  const reason = launch && first === launch
    ? (future ? "กำหนดเริ่ม " : "เริ่ม ") + dayText(launch)
    : run ? "มีรายงานต่อเนื่องตั้งแต่ " + dayText(first)
    : days.size ? "ขาดรายงานวันล่าสุด" : "ยังไม่มีรายงานวันเต็ม";
  if (end && end < neededThrough) {
    const shortfall = Math.min(required, daysInclusive(end, neededThrough) - 1);
    return { kind: "ending", reason, run, required, end, bySets, neededThrough, shortfall };
  }
  if (!run && !future && launch !== w.today && !node.cards.some(c => c.fact_date === w.today && !c.account_level)) {
    return check(reason, "ตรวจการส่งและการซิงก์");
  }
  return { kind: "wait", reason, run, required, ready, wait: daysInclusive(w.today, ready) - 1 };
}

// Reconcile by scoped inventory ID, never by name. Missing jobs remain
// read-only inventory entries and cannot be reviewed or counted as zero.
export function comparisonGapReport({ plan, list, w, accounts, demo = false, activeOnly = true }) {
  const jobs = new Map(list.filter(row => row.node).map(row => [row.node.id, row]));
  // On "all statuses", retain the other campaigns already in this report.
  // A paused campaign without a report should not reappear from old settings.
  const inventory = activeOnly ? plan.active : [
    ...plan.active,
    ...list.filter(row => row.node.status.on !== true),
  ];
  const groups = { ending: [], wait: [], check: [] };
  let ready = 0;
  for (const entry of inventory) {
    const { node } = entry;
    const job = jobs.get(node.id);
    if (job?.comparable) {
      ready++;
      continue;
    }
    const row = job ?? { ...entry, account: node.connectionId, brandId: node.brandId };
    const gap = job?.gap ?? comparisonInfo(row, w, null, accounts);
    const forecast = gap.forecast ?? comparisonReadiness(row, gap, w, demo);
    groups[forecast.kind].push({ node, job, gap, forecast });
  }
  groups.wait.sort((a, b) => a.forecast.wait - b.forecast.wait);
  groups.ending.sort((a, b) => a.forecast.end.localeCompare(b.forecast.end));
  return { groups, ready, total: inventory.length, missing: inventory.length - ready, activeOnly };
}
