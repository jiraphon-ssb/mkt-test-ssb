import { expect, it } from "vitest";
import { activeComparison, comparisonPresets, optimizeDefaults, presetFilters } from "../src/modules/marketing/optimize/activeComparison.js";
import { addDays, analyze, channels } from "../src/modules/marketing/optimize/optimizeAnalysis.js";
import { reportWindow } from "../src/modules/marketing/optimize/changeTracking.js";

const today = "2026-12-16";
const week = reportWindow({ period: "7d" }, today);
const month = reportWindow({ period: "mtd" }, today);
const dates = (start, n) => Array.from({length:n}, (_,i) => addDays(start, i));
const all = dates(week.before, 14);

function campaign(account, days, on = true, source = "meta") {
  const cards = days.map(fact_date => ({
    source, fact_date, campaign_id: "same", connection_id: account, brand_id: "brand",
    result_verified: source === "google" ? null : true, result_event: source === "meta" ? "lead" : "conversions",
    currency: "THB", metrics: { spend: 0, leads: 0 },
  }));
  return { id: account, name: "Shared name", connectionId: account, platform: channels[source], status: { on }, cards };
}
const plan = (roots, w = week) => activeComparison({roots,w});
const previews = (roots, w = week, selected) => comparisonPresets({ roots: roots.values(), w, selected });
const counts = result => result.options.map(o => [o.key, o.pair?.days, o.count]);

it("computes all three previews from the same active inventory even after a shorter selection", () => {
  const roots = [
    campaign("full", all), campaign("restarted", all.slice(-5)), campaign("recent", all.slice(-8), true, "google"),
    campaign("holiday", all.filter((_, i) => i !== 3)), campaign("new", []),
    campaign("off", all, false), campaign("unknown", all, null, "openai"),
  ];
  const expected = [["coverage", 2, 4], ["balanced", 4, 3], ["week", 7, 1]];
  const first = previews(roots);
  expect(counts(first)).toEqual(expected);
  expect(first.total).toBe(5);
  for (const option of first.options) {
    const w = reportWindow(presetFilters(option.key, option.pair), today);
    const next = previews(roots, w, option.key);
    expect(counts(next)).toEqual(expected);
    expect(next.selected).toBe(option.key);
    const cards = roots.filter(r => r.status.on).flatMap(r => r.cards);
    const report = analyze({ w, brands: [{id:"brand"}], cards });
    expect(report.rows.filter(r => r.comparable)).toHaveLength(option.count);
  }
  expect(counts(previews(roots.slice(2)))).toEqual([["coverage",4,2],["balanced",4,2],["week",7,0]]);
});

it("counts recorded zeros once and rejects invalid days only in the windows they affect", () => {
  const ok = campaign("full", all);
  ok.cards.push({ ...ok.cards[12] });
  for (const patch of [{result_verified:false}, {metrics:{spend:null,leads:1}}, {currency:"USD"},
    {result_event:"messaging_conversation_started_7d"}, {provisional:true}, {sourceIssue:"held"}, {syncHeld:true}]) {
    const gap = campaign("other", all);
    gap.cards.push({...gap.cards[1], ...patch});
    expect(counts(previews([ok,gap])).slice(1)).toEqual([["balanced",4,2],["week",7,1]]);
    gap.cards.push({...gap.cards[13], ...patch});
    expect(counts(previews([ok,gap])).slice(1)).toEqual([["balanced",4,1],["week",7,1]]);
  }
  const stale = comparisonPresets({ roots:[ok], w:week, connections:[{id:"full",status:"error"}] });
  expect(stale.options.map(o=>o.count)).toEqual([0,0,0]);
  expect(stale.blocked).toEqual([ok]);
});

it("uses four completed Bangkok days for new entries and keeps equal presets distinguishable", () => {
  expect(optimizeDefaults({}, "2027-01-02")).toMatchObject({
    from:"2026-12-29",to:"2027-01-01",status:"active",compare:"previous",optRange:"balanced",
  });
  const first = reportWindow(optimizeDefaults({}, today), today);
  expect(first).toMatchObject({days:4, before:"2026-12-08", until:"2026-12-11"});
  const roots = [campaign("a", all)];
  expect(previews(roots,first).selected).toBe("balanced");
  expect(previews(roots).selected).toBe("week");
  expect(previews(roots,week,"coverage").selected).toBe("coverage");
  expect(previews(roots,month).selected).toBeUndefined();
  const end = addDays(today,-190);
  const w = reportWindow({period:"custom", from:addDays(end,-1), to:end},today);
  const result = previews([campaign("a", dates(addDays(end,-13),14))],w);
  expect(result.options[2].pair).toBeNull();
  expect(result.options[1].count).toBe(1);
  expect(result.pair.before >= addDays(today,-200)).toBe(true);
});

it("chooses one exact pair for all open accounts, including campaigns already comparable, with zeros and different units", () => {
  const roots = [
    campaign("a", all), campaign("b", all.slice(-5)), campaign("c", all.slice(-9), true, "google"),
    campaign("paused", all.slice(0, 4), false), campaign("unknown", all, null, "openai"),
  ];
  const result = plan(roots);
  expect(result).toMatchObject({
    total: 3, count: 3, waiting: [], blocked: [], unknown: [roots[4]],
    pair: { days: 2, from: "2026-12-14", to: "2026-12-15", before: "2026-12-12", until: "2026-12-13" },
  });
  const { from, to } = result.pair;
  const w = reportWindow({ period: "custom", compare: "previous", from, to }, today);
  const { rows } = analyze({ w, brands:[{id:"brand"}], cards: roots.slice(0,3).flatMap(n => n.cards) });
  expect(rows).toHaveLength(3);
  expect(rows.every(r => r.comparable && r.now.count === 2 && r.prev.count === 2)).toBe(true);
  expect(plan(roots,w).current).toBe(true);
});

it("keeps new, one-day and provisional campaigns in the denominator without inventing days", () => {
  const fresh = campaign("new", []);
  fresh.profile = { start_time: "2026-12-16T07:00:00+0700" };
  const todayOnly = campaign("today", [today]);
  todayOnly.cards[0].provisional = true;
  const firstDay = campaign("one", [week.end]);
  firstDay.cards.push({ ...firstDay.cards[0] }, { ...firstDay.cards[0], account_level:true, fact_date:week.until });
  const pending = [fresh, todayOnly, firstDay];
  const result = plan([campaign("a", all), ...pending]);
  expect(result).toMatchObject({ total:4, count:1, current:true, pair:{days:7} });
  expect(result.waiting.map(i => i.node)).toEqual(pending);
  expect(result.waiting[0].reason).toMatch(/^เริ่ม 16/);
  expect(plan(pending).pair).toBeNull();
  expect(plan([campaign("off", all, false)])).toBeNull();
});

it("intersects actual dates, searches past an isolated latest day and declines disjoint histories", () => {
  const a = campaign("a", all);
  const b = campaign("b", [...all.slice(4,10), week.end]);
  const c = campaign("c", all.slice(2,12));
  expect(plan([a,b,c]).pair).toEqual({
    from:"2026-12-09", to:"2026-12-11", before:"2026-12-06", until:"2026-12-08", days:3,
  });
  expect(plan([campaign("a", all.slice(0,6)), campaign("b", all.slice(-6))])).toMatchObject({
    count:2, total:2, waiting:[], pair:null,
  });
});

it("keeps a full month-to-date baseline and can use the adjacent 15 days if necessary", () => {
  const datesInBoth = [...dates(month.before,15), ...dates(month.start,15)];
  const full = campaign("a",datesInBoth);
  expect(plan([full], month)).toMatchObject({current:true,pair:{days:15,before:"2026-11-01",until:"2026-11-15"}});
  const adjacent = campaign("b", dates("2026-11-16",30));
  expect(plan([adjacent],month).pair).toMatchObject({days:15,before:"2026-11-16",until:"2026-11-30"});
  expect(plan([full,adjacent],month).pair.days).toBe(7);
});

it("never jumps over a sync hold, combines units or fills a gap with another ad", () => {
  const ok = campaign("a",all);
  for (const patch of [{ syncHeld:true }, { sourceIssue:"Google conflict" }, { live:true }, { liveStatus:"PAUSED" }]) {
    const b = campaign("b",all);
    Object.assign(b.cards[1], patch);
    expect(plan([ok,b])).toMatchObject({pair:null, blocked:[b]});
  }
  const links = [{id:"a",status:"connected",last_success_at:"2026-12-14T00:00Z"}];
  expect(activeComparison({roots:[ok],w:week,connections:links}).pair).toBeNull();
  for (const patch of [{currency:"USD"},{result_event:"messaging_conversation_started_7d"},
    {result_verified:false},{metrics:{spend:0,leads:null}},{provisional:true}]) {
    const b = campaign("b",all);
    b.cards.push({...b.cards[9], ...patch});
    expect(plan([ok,b]).pair).toMatchObject({days:2,before:"2026-12-12",to:"2026-12-15"});
  }
});
