import { calendarIssue, factDay } from "../campaigns/comparisonCoverage.js";
import { dayText, spanText } from "../campaigns/campaignInsights.js";
import { addDays, bangkok, eventOf } from "./optimizeAnalysis.js";

export function adjacentPair(to, days) {
  return { from: addDays(to, 1 - days), to, before: addDays(to, 1 - 2 * days), until: addDays(to, -days), days };
}

// One entry per campaign day. Keep unusable days in the map so another ad on
// the same day cannot turn an incomplete measurement into a complete one.
export function comparisonDays(cards, provider, w, demo = false) {
  const byDay = new Map();
  for (const c of cards) {
    const day = demo ? factDay(c) : c.fact_date;
    if (!day || c.account_level || day > w.end || day < w.before || day >= w.today) continue;
    const unit = provider === "google" ? "conversions" : c.result_event ?? c.metrics?.result_event ?? (demo ? "demo" : null);
    const valid = unit && (!provider || demo || eventOf(provider, unit)) && !c.provisional && !c.sourceIssue && !c.live &&
      c.result_verified !== false && (provider !== "openai" || demo || c.result_verified === true) && !c.syncHeld &&
      [c.metrics?.spend, c.metrics?.leads].every(n => Number.isFinite(n) && n >= 0);
    const key = valid ? JSON.stringify([unit, c.currency ?? "THB"]) : null;
    const prev = byDay.get(day);
    byDay.set(day, prev === undefined || prev === key ? key : null);
  }
  return byDay;
}

// Candidate only. The normal report rechecks Google, the date windows and source status.
export function availableWindow(row, w, cards = row.node?.cards) {
  if (!cards || !w.days || w.invalid || row.comparable || row.stale || row.syncHeld || row.sourceIssue || row.liveOnly) return null;
  const byDay = comparisonDays(cards, row.provider, w);
  // A paused campaign can end before the report. Never skip a failed check on its last recorded day.
  const end = [...byDay.keys()].sort().at(-1);
  if (!end || end < w.start) return null;
  let length = 0;
  const last = byDay.get(end);
  while (last && length < w.days * 2 && byDay.get(addDays(end, -length)) === last) length++;
  const days = Math.floor(length / 2);
  if (!days) return null;
  const pair = adjacentPair(end, days);
  return pair.from === w.start && end === w.end && pair.before === w.before && pair.until === w.until ? null : pair;
}

// Collapse consecutive calendar dates only, including runs across month boundaries.
export function dateSpans(days) {
  const spans = [];
  for (const day of days) {
    const last = spans.at(-1);
    if (last && addDays(last[1], 1) === day) last[1] = day;
    else spans.push([day, day]);
  }
  return spans.map(([from, to]) => spanText(from, to));
}

function side(start, days, observed) {
  const missing = Array.from({ length: days }, (_, i) => addDays(start, i)).filter(d => !observed.has(d));
  return { start, end: addDays(start, days - 1), days, count: days - missing.length, missing };
}

export function startDay(value) {
  if (typeof value !== "string") return null;
  if (/(?:Z|[+-]\d\d:?\d\d)$/.test(value) && Number.isFinite(Date.parse(value))) return bangkok(new Date(value));
  const day = value.slice(0, 10);
  return Number.isFinite(Date.parse(day)) && addDays(day, 0) === day ? day : null;
}

const accountKey = (provider, brand, connection) => JSON.stringify([provider, brand, connection]);
export function accountEvidence(cards) {
  const accounts = new Map();
  for (const c of cards) {
    if (!c.connection_id || !c.brand_id || !c.fact_date || c.sourceIssue || c.syncHeld || c.provisional) continue;
    const key = accountKey(c.source, c.brand_id, c.connection_id);
    if (!accounts.has(key)) accounts.set(key, { totals: new Set(), detail: new Set() });
    const days = accounts.get(key);
    if (c.account_level) days.totals.add(c.fact_date);
    else if (c.campaign_id) days.detail.add(c.fact_date);
  }
  return accounts;
}

// Use the same campaign/child selection as analyze(). Counts describe recorded days,
// independently of whether their metrics, units and source are safe to compare.
export function comparisonInfo(row, w, selection, accounts) {
  if (!w.days || w.invalid || row.comparable) return null;
  const cards = row.node?.cards?.filter(c => !c.account_level && (!selection || selection.has(c)));
  const observed = new Set(cards?.map(factDay).filter(Boolean) ?? row.rows.map(f => f.day));
  const now = side(w.start, w.days, observed);
  const prev = side(w.before, w.previousDays ?? w.days, observed);
  const missing = [...new Set([...prev.missing, ...now.missing])];
  const kind = !missing.length ? "other" : !now.missing.length ? "prev" : !prev.missing.length ? "now" : "both";
  const launch = startDay(row.node?.profile?.start_time);
  const start = launch && ![...observed].some(d => d < launch) ? launch : null;
  const reasons = [];
  const issue = row.sourceIssue || calendarIssue(w) || (row.stale && "ต้องตรวจสถานะการซิงก์") ||
    (row.mixed && row.title) || row.previousEventIssue || (row.now?.provisional || row.prev?.provisional ? "มีข้อมูลที่ยังไม่เต็มวัน" : null);
  if (issue) reasons.push(issue);
  if (start && missing.some(d => d < start)) {
    reasons.push("แคมเปญเริ่ม " + dayText(start) + (start > w.end ? " หลังช่วงที่เลือก" : start > w.until ? " หลังจบช่วงก่อน" : " ระหว่างช่วงก่อน"));
  }
  const account = accounts?.get(accountKey(row.provider, row.brandId, row.account));
  const afterStart = missing.filter(d => !start || d >= start);
  const fileDays = afterStart.filter(d => account?.totals.has(d) && !account.detail.has(d)).sort();
  if (fileDays.length) reasons.push(dateSpans(fileDays).join(", ") + " มีเฉพาะยอดรวมบัญชี แยกยอดรายแคมเปญไม่ได้");
  if (row.group === "off" && now.count && now.missing.includes(w.end)) {
    reasons.push("แคมเปญหยุดอยู่ มีรายงานล่าสุด " + dayText([...observed].filter(d => d <= w.end).sort().at(-1)));
  } else if (!issue && afterStart.length && afterStart.every(d => account?.detail.has(d))) {
    reasons.push("วันที่ขาดมีรายงานอื่นในบัญชีเดียวกัน แต่ไม่พบข้อมูลของรายการนี้");
  }
  if (!reasons.length) {
    if (cards?.some(c => c.fact_date >= w.before && c.fact_date <= w.until && (c.currency ?? "THB") !== row.currency)) {
      reasons.push("สกุลเงินต่างกันระหว่างช่วง");
    } else if (!missing.length) reasons.push("มีรายงานครบวัน แต่ยังยืนยันชนิดผล จำนวนผล หรือค่าแอดได้ไม่ครบ");
    else reasons.push("ไม่พบรายงานรายวันของรายการนี้ ตรวจประวัติการส่งโฆษณาและการซิงก์");
  }
  return { now, prev, kind, reasons, start, fileDays, pair: availableWindow(row, w, cards) };
}

// Explain a fall in units without attributing causality or double-counting the parent.
export function firstCreative(row) {
  if (!row.comparable || row.intervention || row.group !== "check" || row.now.results >= row.prev.results) return null;
  return row.signals.filter(s => s.node.kind === "ad" && s.diff.leads < 0 && s.now.leads != null)
    .sort((a,b) => a.diff.leads - b.diff.leads)[0] ?? null;
}
