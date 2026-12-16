import { expect, it } from "vitest";
import { addDays, analyze } from "../src/modules/marketing/optimize/optimizeAnalysis.js";
import { reportWindow } from "../src/modules/marketing/optimize/changeTracking.js";
import { accountEvidence, availableWindow, comparisonInfo, dateSpans } from "../src/modules/marketing/optimize/queueGuidance.js";

const today = "2026-12-16";
const week = reportWindow({ period: "7d" }, today);
const month = reportWindow({ period: "mtd" }, today);
const daily = (start, length, patch = {}) => Array.from({ length }, (_, i) => ({
  fact_date: addDays(start, i), campaign_id: "a", connection_id: "one", brand_id: "b",
  source: "meta", result_event: "lead", result_verified: true, currency: "THB",
  metrics: { spend: 0, leads: 0 }, ...patch,
}));
const analyzeRow = (cards, w) => analyze({ cards, w, brands: [{ id: "b", name: "Test" }] }).rows[0];
const item = (cards, w, start_time) => ({ ...analyzeRow(cards, w), node: { cards, profile: { start_time } } });

it("counts distinct reporting days including measured zeros and never aligns a missing day with a zero", () => {
  const full = daily(week.before, 14);
  const selected = full.filter((_, i) => i !== 3 && i !== 4);
  const row = item([...selected, selected[0]], week);
  expect(row.comparable).toBe(false);
  expect(row.change).toBeNull();
  const evidence = accountEvidence([...selected, ...full.map(c => ({ ...c, campaign_id: "b" }))]);
  const gap = comparisonInfo(row, week, null, evidence);
  expect(gap).toMatchObject({
    kind:"prev", now:{count:7}, prev:{count:5, missing:["2026-12-05", "2026-12-06"]},
    pair:{days:4, before:"2026-12-08", until:"2026-12-11", from:"2026-12-12", to:"2026-12-15"},
  });
  expect(gap.reasons.join(" ")).toContain("บัญชีเดียวกัน");
  expect(dateSpans(gap.prev.missing)).toHaveLength(1);
  expect(dateSpans(["2026-11-30", "2026-12-01", "2026-12-03"])).toHaveLength(2);
  expect(comparisonInfo(item(full, week), week)).toBeNull();
  const currentGap = full.filter(c => c.fact_date !== week.end);
  expect(comparisonInfo(item(currentGap, week), week).kind).toBe("now");
});

it("can offer two full 15-day windows without changing the calendar comparison or allocating a file total", () => {
  const cards = daily(month.before, 45, { source:"google", result_event:null, result_verified:null });
  const saved = cards.filter((_, i) => i !== 0 && i !== 2);
  const files = [cards[0], cards[2]].map(c => ({ ...c, campaign_id:"", account_level:true }));
  const row = item(saved, month, "2026-10-24");
  const gap = comparisonInfo(row, month, null, accountEvidence(files));
  expect(gap.prev).toMatchObject({ count:13, missing:["2026-11-01","2026-11-03"] });
  expect(gap.reasons.join(" ")).toContain("เฉพาะยอดรวมบัญชี");
  expect(gap.pair).toEqual({
    days:15, from:"2026-12-01", to:"2026-12-15", before:"2026-11-16", until:"2026-11-30",
  });
  expect(row.comparable).toBe(false);
  const custom = reportWindow({ period:"custom", compare:"previous", ...gap.pair }, today);
  expect(analyzeRow(saved, custom).comparable).toBe(true);
  for (const patch of [{ connection_id:"two" }, { brand_id:"other" }, { source:"meta" }]) {
    const foreign = accountEvidence(files.map(c => ({ ...c, ...patch })));
    expect(comparisonInfo(row, month, null, foreign).reasons.join(" ")).not.toContain("ยอดรวมบัญชี");
  }
});

it("uses the launch timestamp in Bangkok without guessing from names or a first observed row", () => {
  const cards = daily("2026-11-27", 19, { campaign:"Search 01/09" });
  const row = item(cards, month, "2026-11-26T18:30:00Z");
  const accounts = accountEvidence([{ ...cards[0], fact_date:"2026-11-01", account_level:true }]);
  const gap = comparisonInfo(row, month, null, accounts);
  expect(gap.reasons.join(" ")).toMatch(/เริ่ม 27 .*หลังจบช่วงก่อน/);
  expect(gap.reasons.join(" ")).not.toContain("ยอดรวมบัญชี");
  expect(gap).toMatchObject({ prev:{count:0}, now:{count:15}, pair:{days:9} });
  for (const start of [null, "2026-12-05", "garbage"]) {
    expect(comparisonInfo(item(cards, month, start), month).reasons.join(" ")).not.toContain("เริ่ม");
  }
});

it("offers the latest consecutive pair ending on the last report when paused, with explicit dates", () => {
  const cards = daily("2026-12-02", 9).filter(c => c.fact_date !== "2026-12-06");
  const gap = comparisonInfo({ ...item(cards, week), group:"off" }, week);
  expect(gap).toMatchObject({
    kind:"both", now:{count:2}, prev:{count:6}, pair:{days:2, to:"2026-12-10", before:"2026-12-07"},
  });
  expect(gap.reasons.join(" ")).toContain("หยุดอยู่");
});

it("uses only the selected ads and declines unreliable, unmatched, provisional and missing measures", () => {
  const cards = daily(week.before, 14);
  const subset = cards.slice(-5);
  const row = { ...item(subset, week), node:{cards} };
  const gap = comparisonInfo(row, week, new Set(subset));
  expect(gap).toMatchObject({ kind:"both", prev:{count:0}, now:{count:5}, pair:{days:2} });
  expect(comparisonInfo(row, week, new Set(subset.slice(-1))).pair).toBeNull();
  for (const patch of [{ sourceIssue:"source" }, { liveOnly:true }, { stale:true }, { syncHeld:true }]) {
    expect(availableWindow({ ...row, ...patch }, week, subset)).toBeNull();
  }
  for (const patch of [{ sourceIssue:"conflict" }, { result_verified:false }, { provisional:true },
    { metrics:{spend:1,leads:null} }, { metrics:{spend:-2,leads:1} }, { result_event:"unknown" }, { currency:"USD" }]) {
    expect(availableWindow(row, week, [...subset.slice(0,-1), { ...subset.at(-1), ...patch }])).toBeNull();
  }
  const mismatch = { ...item(cards, week), comparable:false, sourceIssue:"conflict" };
  expect(comparisonInfo(mismatch, week)).toMatchObject({ kind:"other", reasons:["conflict"], pair:null });
});
