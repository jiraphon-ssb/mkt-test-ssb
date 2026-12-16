/* ข้อมูลงวดเทียบใช้วันเต็ม สิ่งที่วัดไม่ได้ต้องไม่กลายเป็น 0 */
import { periodRange, shiftDay } from "../adsScope.js";
import { adFactRows } from "../adsOverview.js";
import { costPerNoun } from "../ads/glossary.js";
import { factDay, rangeCoverage } from "./comparisonCoverage.js";

export const LEVELS = { campaign: "แคมเปญ", adset: "กลุ่มโฆษณา", ad: "โฆษณา" };
export const DAYS = [1, 3, 7, 14];
export const DEFAULT_RULES = { cpl: 20, leads: 20, linkCpc: 15, min: 10 };
export const SIGNALS = { cpl: "ต้นทุนต่อผลลัพธ์สูงขึ้น", leads: "ผลลัพธ์ลดลง", linkCpc: "ต้นทุนต่อคลิกลิงก์สูงขึ้น" };
export const ADDITIVE = ["leads", "linkClicks", "clicks", "impressions", "spend"];
export const METRICS = [
  "spend",
  "leads",
  "cpl",
  "impressions",
  "clicks",
  "ctr",
  "cpc",
  "linkClicks",
  "linkCtr",
  "linkCpc",
  "frequency",
  "roas",
];
const moneyFields = new Set(["spend", "cpl", "cpc", "linkCpc", "daily", "budget", "revenue", "cpm", "lifetime"]);
const unique = (values) => [...new Set(values.filter(Boolean))];
export const isAsset = (node) => node.pmax && node.kind === "ad";
export const reportingNode = (node) => isAsset(node) ? node.parent : node;
export const dayText = (day) =>
  day ? new Date(day + "T12:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short" }) : "—";
export const spanText = (a, b) =>
  a === b ? dayText(a) : (a.slice(0, 7) === b.slice(0, 7) ? Number(a.slice(-2)) : dayText(a)) + "–" + dayText(b);
export const resultName = (node) =>
  node?.resultLabel ||
  ({ "Meta Ads": "แชท", "Google Ads": "คอนเวอร์ชัน", "ChatGPT Ads": "ผลลัพธ์ pixel", "Shopee Ads": "ออเดอร์" }[node?.platform] ?? "ผลลัพธ์");
export const metricLabels = (noun) => ({
  name: "ชื่อ",
  status: "สถานะ",
  platform: "ช่องทาง",
  brand: "แบรนด์",
  id: "รหัส",
  parent: "ต้นทาง",
  spend: "ใช้ไป",
  leads: noun,
  cpl: costPerNoun(noun),
  linkClicks: "คลิกลิงก์",
  linkCtr: "CTR ลิงก์",
  clicks: "คลิกทั้งหมด",
  ctr: "CTR ทั้งหมด",
  cpc: "CPC ทั้งหมด",
  linkCpc: "CPC ลิงก์",
  frequency: "ความถี่",
  impressions: "การแสดงผล",
  reach: "เข้าถึงรวมรายวัน",
  revenue: "ยอดขาย (แพลตฟอร์ม)",
  roas: "ROAS (แพลตฟอร์ม)",
  cpm: "CPM",
  budget: "งบเดือน",
  daily: "งบต่อวัน",
  usage: "ใช้งบรายวัน",
  event: "ประเภทผลลัพธ์",
  objective: "วัตถุประสงค์",
  strategy: "กลยุทธ์ประมูล",
  location: "พื้นที่",
  audience: "กลุ่มเป้าหมาย",
  placement: "ตำแหน่ง",
  keywords: "คีย์เวิร์ด",
  context: "บริบท",
  headline: "หัวข้อ",
  format: "รูปแบบ",
  destination: "ปลายทาง",
  currency: "สกุลเงิน",
});
const numeric = (n, digits = 2) => n.toLocaleString("en-US", { maximumFractionDigits: digits });
export function metricText(key, value, currency = "THB") {
  if (value == null || value === "") return "—";
  if (typeof value === "string") return value;
  if (!Number.isFinite(value)) return "—";
  if (moneyFields.has(key)) {
    if (!currency) return "—";
    const prefix = currency === "THB" ? "฿" : currency === "USD" ? "$" : currency + " ";
    return prefix + value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (key === "linkCtr" || key === "ctr" || key === "usage") return numeric(value * 100) + "%";
  return numeric(value) + (key === "frequency" || key === "roas" ? "×" : "");
}
export const pctChange = (now, before) => Number.isFinite(now) && before > 0 ? 100 * (now / before - 1) : null;
export const signedPct = (n) =>
  !Number.isFinite(n) ? "—" : n === 0 ? "คงเดิม" : (n > 0 ? "+" : "−") + (Math.abs(n) < .05 ? "<0.1" : numeric(Math.abs(n), 1)) + "%";
export const changeText = (key, n, currency) =>
  n == null ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "") + metricText(key, Math.abs(n), currency);
export const currencyOf = (cards) => {
  const all = unique(cards.map((card) => card.currency ?? "THB"));
  return all.length === 1 ? all[0] : null;
};
export function fullPeriods(today, through, count) {
  const days = DAYS.includes(Number(count)) ? Number(count) : 3;
  const last = shiftDay(today, -1);
  const to = through && through < last ? through : last;
  const from = shiftDay(to, 1 - days), prevFrom = shiftDay(from, -days), prevTo = shiftDay(from, -1);
  return {
    days,
    from,
    to,
    prevFrom,
    prevTo,
    label: spanText(from, to),
    previous: spanText(prevFrom, prevTo),
    range: periodRange("custom", from, to),
    prevRange: periodRange("custom", prevFrom, prevTo),
  };
}
const ratio = (a, b) => a != null && b > 0 ? a / b : null;
const sum = (rows, k) =>
  rows.length && rows.every((r) => Number.isFinite(r.metrics?.[k])) ? rows.reduce((n, r) => n + r.metrics[k], 0) : null;

export function summarize(rows) {
  const money = currencyOf(rows);
  const spend = money ? sum(rows, "spend") : null;
  const events = rows.map((r) => r.result_event || r.metrics?.result_event || r.result_label || r.metrics?.result_label);
  const labels = unique(events);
  const incompleteEvent = labels.length > 0 && events.some((value) => !value);
  const unverified = rows.some((r) => r.result_verified === false);
  const leads = unverified || labels.length > 1 || incompleteEvent ? null : sum(rows, "leads");
  const impressions = sum(rows, "impressions"), reach = sum(rows, "reach"), linkClicks = sum(rows, "link_clicks");
  const clicks = sum(rows, "clicks");
  const revenue = money ? sum(rows, "revenue") : null;
  return {
    spend,
    leads,
    impressions,
    linkClicks,
    reach,
    revenue,
    clicks,
    ctr: ratio(clicks, impressions),
    cpc: ratio(spend, clicks),
    cpl: ratio(spend, leads),
    linkCtr: ratio(linkClicks, impressions),
    linkCpc: ratio(spend, linkClicks),
    frequency: ratio(impressions, reach),
    roas: ratio(revenue, spend),
    cpm: ratio(spend == null ? null : spend * 1000, impressions),
    currency: money,
    event: labels.join("|"),
    eventLabel: leads == null ? null : rows[0]?.result_label || rows[0]?.metrics?.result_label,
    unverified,
    mixedEvents: labels.length > 1 || incompleteEvent,
    sourceIssue: rows.find((r) => r.sourceIssue)?.sourceIssue,
    count: rows.length,
    days: new Set(rows.map(factDay).filter(Boolean)).size,
    provisional: rows.some((r) => r.provisional),
  };
}
function resultIssueFor(now, before) {
  if (now.unverified || before.unverified) return "ยืนยันชนิดผลลัพธ์ไม่ได้ในบางวัน";
  const mixed = now.mixedEvents || before.mixedEvents;
  if (!mixed && (!now.count || !before.count || now.event === before.event)) return null;
  const reason = !mixed && now.eventLabel && before.eventLabel && now.eventLabel !== before.eventLabel
    ? "ช่วงก่อนนับ " + before.eventLabel + " · ช่วงล่าสุดนับ " + now.eventLabel
    : "ผลลัพธ์คนละประเภท";
  return reason + " · เทียบจำนวนผลและต้นทุนต่อผลไม่ได้";
}
export function periodPair(node, periods) {
  const rows = isAsset(node) ? [] : node.cards;
  const now = summarize(adFactRows(rows, periods.range));
  const before = summarize(periods.prevRange ? adFactRows(rows, periods.prevRange) : []);
  const coverage = rangeCoverage(periods.range, periods.prevRange, now, before);
  const sameEvent = now.event === before.event, sameMoney = !!now.currency && now.currency === before.currency;
  const resultIssue = resultIssueFor(now, before);
  const diff = {}, pct = {};
  for (const k of [...METRICS, "reach", "revenue", "cpm"]) {
    const ok = coverage && !coverage.issue && (!["leads", "cpl"].includes(k) || sameEvent) && (!moneyFields.has(k) || sameMoney);
    diff[k] = ok && now[k] != null && before[k] != null ? +(now[k] - before[k]).toFixed(8) : null;
    pct[k] = diff[k] == null ? null : pctChange(now[k], before[k]);
  }
  return { node, now, before, diff, pct, coverage, resultIssue };
}
export function validRules(rules) {
  return !!rules && Object.keys(SIGNALS).some((k) => rules[k] > 0) &&
    Object.keys(DEFAULT_RULES).every((k) =>
      Number.isInteger(rules[k]) && rules[k] >= (k === "min" ? 1 : 0) && rules[k] <= (["min", "leads"].includes(k) ? 100 : 500)
    );
}
export const lowVolumeSignal = ({ hits, now, before }) =>
  hits.some((key) => key !== "linkCpc") && Math.min(before.leads, now.leads) < 10;

export function reviewItems(pairs, rules, seen = {}, reason = "all") {
  return pairs.flatMap((pair) => {
    const { node, before, pct } = pair;
    if (node.status.on !== true || isAsset(node)) return [];
    const hits = Object.keys(SIGNALS).filter((k) =>
      rules[k] && pct[k] != null && (k === "linkCpc" ? before.linkClicks >= 30 : before.leads >= rules.min) &&
      (k === "leads" ? -pct[k] : pct[k]) + 1e-8 >= rules[k]
    );
    if (!hits.length || (reason !== "all" && !hits.includes(reason))) return [];
    return [{ ...pair, hits, done: hits.every((k) => seen[node.id]?.includes(k)), lead: reason === "all" ? hits[0] : reason }];
  });
}

// รวมเฉพาะปลายกิ่ง แยกยอดที่ไม่มีคู่เทียบ ไม่สมมติว่าช่วงที่หายไปเป็นศูนย์
export function breakdown(campaign, pairs, key) {
  const rows = [];
  function visit(node) {
    if (isAsset(node)) return;
    const pair = pairs.get(node.id);
    if (!pair) return;
    rows.push({ ...pair, delta: pair.diff[key], leaf: !node.children.some((x) => !isAsset(x)) });
    node.children.forEach(visit);
  }
  visit(campaign);
  const leaves = rows.filter((x) => x.leaf && (x.now.count || x.before.count));
  const ranked = [...leaves].sort((a, b) =>
    (Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0)) || a.node.name.localeCompare(b.node.name, "th")
  );
  const down = ranked.filter((x) => x.delta < 0),
    up = ranked.filter((x) => x.delta > 0),
    missing = ranked.filter((x) => x.delta == null);
  const total = rows[0], losses = down.reduce((a, x) => a + x.delta, 0), gains = up.reduce((a, x) => a + x.delta, 0);
  const residual = total?.delta == null ? null : +(total.delta - losses - gains).toFixed(6);
  return { rows, ranked, down, up, total, missing, losses, gains, residual };
}

export function dailyMetrics(node, start, end) {
  const rows = adFactRows(node.cards, periodRange("custom", start, end));
  const byDay = new Map();
  for (const card of rows) {
    const day = factDay(card);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(card);
  }
  const series = [];
  for (let day = start; day <= end; day = shiftDay(day, 1)) series.push({ day, ...summarize(byDay.get(day) ?? []) });
  return series;
}
