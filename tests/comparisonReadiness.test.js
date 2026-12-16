import { expect, it } from "vitest";
import { comparisonPresets } from "../src/modules/marketing/optimize/activeComparison.js";
import { comparisonGapReport } from "../src/modules/marketing/optimize/comparisonReadiness.js";
import { addDays, windowOf } from "../src/modules/marketing/optimize/optimizeAnalysis.js";
import { reportWindow } from "../src/modules/marketing/optimize/changeTracking.js";
import { accountEvidence } from "../src/modules/marketing/optimize/queueGuidance.js";

const today = "2026-12-16";
const four = windowOf(today, 4);
const day = n => addDays(today, n);
const card = (i, extra) => ({
  fact_date: day(i), connection_id:"link", campaign_id:"same", source:"meta", brand_id:"brand",
  result_event:"lead", result_verified:true, currency:"THB", metrics:{ spend:0, leads:0 }, ...extra,
});
const campaign = (id, run, profile = {}, extra = {}) => ({
  id, connectionId:"link", brandId:"brand", name:"Same name", profile, platform:"Meta Ads",
  status:{on:true}, children:[], cards:Array.from({length:run}, (_, i) => card(-i-1)), ...extra,
});
const report = (roots, w = four, jobs = [], connections = [], accounts) => {
  const plan = comparisonPresets({ roots, w, connections });
  return comparisonGapReport({plan, list:jobs, w, accounts});
};
const forecast = (root, w = four, rest = []) => Object.values(report([root], w, ...rest).groups).flat()[0].forecast;

it("accounts for every active campaign once, including missing jobs and equal names across accounts", () => {
  const ready = campaign("ready", 8);
  const recent = campaign("recent", 7, { start_time:"2026-12-08T21:00Z" });
  const restarted = campaign("other", 5, { start_time:day(-40) }, { connectionId:"elsewhere" });
  const fresh = campaign("today", 0, { start_time:today, end_time:"2026-12-22T21:00:00+0700" });
  const roots = [ready, restarted, recent, fresh, campaign("off",0,{}, {status:{on:false}}),
    campaign("unknown",0,{}, {status:{on:null}})];
  const jobs = [{node:ready, comparable:true}, {node:recent, provider:"meta"}];
  const r = report(roots, four, jobs);
  expect(r).toMatchObject({total:4, ready:1, missing:3});
  expect(r.groups.wait.map(e => e.node.id)).toEqual(["recent", "other"]);
  expect(r.groups.wait.map(e => e.forecast)).toMatchObject([
    { run:7, wait:1, ready:day(1) }, { run:5, wait:3, ready:day(3) },
  ]);
  expect(r.groups.ending).toHaveLength(1);
  expect(r.groups.ending[0].forecast).toMatchObject({
    kind:"ending", end:day(6), neededThrough:day(7), shortfall:1, run:0, required:8,
  });
  expect(r.groups.ending[0].forecast.ready).toBeUndefined();
  expect(r.groups.ending[0].job).toBeUndefined();
  expect(jobs).toHaveLength(2);
  expect(forecast(fresh, windowOf(today, 2))).toMatchObject({kind:"wait", wait:4, ready:day(4)});
  expect(forecast(fresh, windowOf(today, 7))).toMatchObject({kind:"ending", shortfall:7, neededThrough:day(13)});
});

it("rolls past an internal hole, counts reported zero once, and excludes an unfinished day", () => {
  const root = campaign("gap", 8);
  root.cards = root.cards.filter(c => c.fact_date !== day(-3));
  root.cards.push(card(-1), card(0,{provisional:true}), card(-3,{account_level:true}));
  expect(forecast(root)).toMatchObject({kind:"wait",run:2,wait:6,ready:day(6)});
  const late = campaign("future", 0, {start_time:"2026-12-17T19:00:00Z"});
  expect(forecast(late)).toMatchObject({wait:10,ready:"2026-12-26"});
  const across = campaign("jan",0,{start_time:"2026-12-30"});
  expect(forecast(across,windowOf("2026-12-30",4))).toMatchObject({wait:8,ready:"2027-01-07"});
});

it("keeps campaigns on the all-status report without pulling in archived or duplicate jobs", () => {
  const a = campaign("a", 8);
  const b = campaign("b", 3, {}, {status:{on:false}});
  const c = campaign("c", 0, {start_time:today});
  const other = campaign("old", 0, {}, {status:{on:false}});
  const plan = comparisonPresets({roots:[a,b,c,other], w:four});
  const list = [{node:a, comparable:true}, {node:b, provider:"meta", group:"off"}];
  const result = comparisonGapReport({plan,list,w:four,activeOnly:false});
  expect(result).toMatchObject({total:3,ready:1,missing:2,activeOnly:false});
  expect(result.groups.wait[0].node).toBe(c);
  expect(result.groups.check[0].node).toBe(b);
  expect(result.groups.check[0].forecast.reason).toContain("หยุดอยู่");
});

it("compares the last possible delivery day, not the next sync, in Bangkok time", () => {
  for (const end_time of ["2026-12-23", "2026-12-23T01:00:00+0700", "2026-12-22T21:00:00Z"]) {
    expect(forecast(campaign("ok",0,{start_time:today, end_time}))).toMatchObject({kind:"wait",wait:8,ready:day(8)});
  }
  for (const end_time of ["2026-12-23T00:00:00+0700", "2026-12-22T17:00:00Z"]) {
    expect(forecast(campaign("early",0,{start_time:today,end_time}))).toMatchObject({kind:"ending",shortfall:1});
  }
});

it("uses the last available set without flagging a campaign because one ad set ends early", () => {
  const group = (end_time, on = true) => ({kind:"adset",profile:{end_time},status:{on}});
  const root = campaign("sets",5,{ end_time:day(10) });
  root.children = [group(day(0)),group(day(1)),group(undefined,false)];
  expect(forecast(root)).toMatchObject({kind:"ending",bySets:true,end:day(1),neededThrough:day(2)});
  for (const set of [group(day(9)),group(undefined),group(day(0),null)]) {
    expect(forecast({...root,children:[...root.children,set]}).kind).toBe("wait");
  }
  root.profile.end_time = day(0);
  expect(forecast(root)).toMatchObject({kind:"ending",bySets:false,end:today});
});

it("does not promise dates for stale, incompatible, historical, file-only or unverified reports", () => {
  const root = campaign("problem",5);
  for (const bad of [{syncHeld:true},{result_verified:false},{currency:"USD"},{result_event:"messaging_conversation_started_7d"},
    {metrics:{spend:1,leads:null}},{provisional:true},{sourceIssue:"mismatch"}]) {
    expect(forecast({...root,cards:[...root.cards,card(-6,bad)]}).kind).toBe("check");
  }
  expect(forecast(root,four,[[],[{id:"link",status:"error"}]]).kind).toBe("check");
  expect(forecast(root,four,[[],[],accountEvidence([card(-6,{account_level:true})])]).kind).toBe("check");
  expect(forecast(root,{...four, today:day(1)}).kind).toBe("check");
  expect(forecast(root,reportWindow({period:"mtd"},today)).kind).toBe("check");
  expect(forecast(campaign("empty",0)).kind).toBe("check");
});
