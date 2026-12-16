import { addDays, cash, googleDaily, googleMatch, num } from "./optimizeAnalysis.js";

const metrics = [["leads", "ผล"], ["spend", "ค่าแอด"], ["clicks", "คลิก"], ["impressions", "การแสดงผล"]];
const sum = (rows, key) => rows.every((c) => Number.isFinite(c.metrics?.[key]))
  ? rows.reduce((total, c) => total + c.metrics[key], 0) : null;
function groupBy(cards, keyOf) {
  const groups = new Map();
  for (const card of cards) {
    const key = keyOf(card);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(card);
  }
  return groups;
}

// The synced ad rows are numeric(18,4). Bound the possible rounding error by the
// number of contributing rows. Never equate a positive measurement with a zero.
function agrees(total, reported, key, count) {
  if (total == null || reported == null) return false;
  if (total === reported) return true;
  if (!total || !reported || key === "clicks" || key === "impressions") return false;
  return Math.abs(total - reported) <= count * 0.00005 + 1e-9;
}

function discrepancy(saved, latest, w, currency) {
  if (!latest?.length) return "ไม่พบแคมเปญนี้ในรายงาน Google ล่าสุด";
  const byDay = groupBy(saved, (c) => c.fact_date);
  const report = new Map(latest.map((c) => [c.fact_date, c]));
  if (byDay.size !== report.size || saved.some((c) => !report.has(c.fact_date))) {
    return "วันที่มีข้อมูลในรายงาน Google กับยอดซิงก์ไม่ตรงกัน";
  }
  if (saved.some((c) => (c.currency ?? "THB") !== (currency ?? "THB"))) return "สกุลเงินในรายงาน Google กับยอดซิงก์ไม่ตรงกัน";
  for (const [day, rows] of byDay) {
    const row = report.get(day);
    for (const [key, label] of metrics) {
      const a = sum(rows, key), b = row.metrics[key];
      if (a == null && b == null && (key === "clicks" || key === "impressions")) continue;
      if (agrees(a, b, key, rows.length)) continue;
      const current = day >= w.start;
      const side = (card) => (card.fact_date >= w.start) === current;
      const format = (n) => key === "spend" ? cash(n, currency) : num(n);
      const synced = sum(saved.filter(side), key), live = sum(latest.filter(side), key);
      if (synced != null && live != null && format(synced) !== format(live)) {
        return label + (current ? "ช่วงล่าสุด" : "ช่วงก่อนที่ตรวจได้") + " · ซิงก์ " + format(synced) + " · รายงาน Google " + format(live);
      }
      if (format(a) === format(b)) return label + "วันที่ " + day + " ต่างกันก่อนปัดเศษ";
      return label + "วันที่ " + day + " · ซิงก์ " + format(a) + " · รายงาน Google " + format(b);
    }
  }
  return null;
}

// Keep the ad-level source intact for totals, signals, drill-down and follow-up.
// A Google campaign report can check those rows but cannot replace individual ads.
export function googleCampaignSource(cards, report, connection, w) {
  const fallback = { cards, only: [], conflicts: 0, available: false };
  if (!googleMatch(report, connection, w)) return fallback;
  const from = addDays(w.start, -w.days);
  const daily = googleDaily(report, connection, { ...w, before: from });
  const inScope = (c) => c.source === "google" && c.connection_id === connection.id &&
    c.brand_id === connection.brand_id && c.campaign_id && c.fact_date >= w.before && c.fact_date <= w.end &&
    (c.fact_date >= w.start || c.fact_date <= w.until);
  const id = (c) => String(c.campaign_id);
  const saved = groupBy(cards.filter(inScope), id);
  if (!daily) {
    if (report.result?.daily?.error || !Array.isArray(report.result?.daily?.rows)) return fallback;
    const sourceIssue = "รายงาน Google มีข้อมูลรายวันซ้ำหรือไม่สมบูรณ์";
    return { ...fallback, cards: cards.map((c) => inScope(c) && !c.sourceIssue ? { ...c, sourceIssue } : c) };
  }
  const latest = groupBy(daily.filter(inScope), id);
  const hasCurrent = (rows) => rows?.some((c) => c.fact_date >= w.start);
  const issues = new Map();
  for (const [campaign, synced] of saved) {
    if (!hasCurrent(synced)) continue;
    // The API always supplies the adjacent prior days. A calendar comparison can be further back.
    const overlap = synced.filter((c) => c.fact_date >= from);
    const live = latest.get(campaign);
    const reason = discrepancy(overlap, live, w, connection.currency);
    if (reason) issues.set(campaign, reason.startsWith("วันที่มีข้อมูล")
      ? "ช่วงข้อมูล Google ต่างกัน · " + reason
      : "ยอด Google ไม่ตรงกันระดับแคมเปญ · " + reason);
  }
  const only = [];
  for (const [campaign, rows] of latest) {
    if (!hasCurrent(rows) || hasCurrent(saved.get(campaign))) continue;
    for (const c of rows) only.push({
      ...c, sourceIssue: "ช่วงล่าสุดมีเฉพาะรายงาน Google ระดับแคมเปญ · ยังไม่มียอดซิงก์ระดับโฆษณาสำหรับตรวจเทียบ",
    });
  }
  const checked = cards.map((c) => {
    if (!inScope(c)) return c;
    const sourceIssue = c.sourceIssue || issues.get(id(c));
    const liveStatus = latest.get(id(c))?.[0]?.liveStatus;
    return sourceIssue || liveStatus ? { ...c, sourceIssue, liveStatus } : c;
  });
  const dateGaps = [...issues.values()].filter((issue) => issue.startsWith("ช่วงข้อมูล Google")).length;
  return { cards: checked, only, conflicts: issues.size, dateGaps, available: true };
}
