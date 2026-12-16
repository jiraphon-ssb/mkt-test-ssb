import { it, expect } from "vitest";
import { availableWindow, firstCreative } from "../src/modules/marketing/optimize/queueGuidance.js";
import { campaignDays, confirmedOutcomes, outcomeInput } from "../src/modules/marketing/optimize/outcomeMath.js";
import { teamEvents, trackChanges, followUp } from "../src/modules/marketing/optimize/changeTracking.js";
import { windowOf } from "../src/modules/marketing/optimize/optimizeAnalysis.js";

const date = n => "2026-12-" + String(n).padStart(2,"0");
const w = windowOf(date(16),7);
it("offers adjacent verified days, respecting the event, missing days and currency", () => {
  const cards = [8,10,11,12,13,14,15].map(i => ({fact_date:date(i), result_event:"lead", metrics:{ spend:10, leads:0 }}));
  const row = { group:"limited", node:{cards} };
  expect(availableWindow(row,w)).toMatchObject({ days:3, from:date(13), before:date(10), until:date(12) });
  cards[2].currency = "USD";
  expect(availableWindow(row,w).days).toBe(2);
  cards[5].result_verified = false;
  expect(availableWindow(row,w)).toBeNull();
  cards.push({...cards[6],result_event:"other"});
  expect(availableWindow(row,w)).toBeNull();
});
it("points to one declining ad, never a campaign total or an unsupported causal claim", () => {
  const signals = ["campaign","ad","ad"].map((kind,i)=>({ node:{kind},diff:{leads: i-4},now:{leads:2} }));
  const row = { comparable:true, group:"check", signals, now:{results:5}, prev:{results:15} };
  expect(firstCreative(row)).toBe(signals[1]);
  expect(firstCreative({...row,intervention:{}})).toBeNull();
});
it("uses the date of a real edit instead of its entry date, excludes it and detects overlap only within that account", () => {
  const roots = ["A","B"].map(connectionId=>({ connectionId,externalId:"c",name:"Same" }));
  const log = (id,account,day) => ({id,account,day,kind:"creative",campaign:"c",detail:"image",at:date(16)+"T03:00:00Z"});
  const get = actions => trackChanges({ snapshots:[], manual:teamEvents({roots},actions), brands:[{id:"brand"}],
    connections:roots.map(x=>({id:x.connectionId,provider:"meta",brand_id:"brand"})) }).events;
  const events = [log(1,"A",date(8)),log(2,"B",date(9))];
  const event = get(events).find(e=>e.account==="A");
  expect(event.day).toBe(date(8));
  const rows = Array.from({length:15},(_,i)=>({day:date(i+1),spend:i===7?999:2,results:1}));
  const stats = followUp(event,[{ provider:"meta",brandId:"brand",account:"A",id:"c",unit:"Lead",rows }],date(16));
  expect(stats.before.spend).toBe(14);
  expect(stats.after.spend).toBe(14);
  expect(stats.change).toBe(0);
  expect(get([...events,log(3,"A",date(15))]).filter(x=>x.overlap)).toHaveLength(2);
});
const day = {day:date(10),source:"crm",quality:true,valid:true,split:true,spend:150,matched:true};
const draft = { orders:"2",new_orders:"1",new_gross:"300",gross:"600",refunds:"30",costs:"200",qualified:"3",reference:"CRM-123" };
it("does not silently turn missing sales into zero or invent new/returning for TMK", () => {
  expect(outcomeInput(day,{...draft,costs:""})).toBeNull();
  expect(outcomeInput(day,{...draft,new_orders:"0"})).toBeNull();
  expect(outcomeInput(day,{...draft,refunds:"601"})).toBeNull();
  const result = outcomeInput({...day,source:"tmk",quality:false,split:false},draft);
  expect(result).not.toHaveProperty("qualified");
  expect(result).not.toHaveProperty("new_orders");
  expect(outcomeInput(day,{...draft,orders:"0",new_orders:"0",new_gross:"0",gross:"0",refunds:"0"}).orders).toBe(0);
});
it("charges only confirmed days with matching full spend, deducts refunds and costs once", () => {
  const record = outcomeInput(day,draft);
  const list = campaignDays([{...day,record},{...day,day:date(11),record},{...day,day:date(12),record,valid:false}],
    [{ day:date(10),spend:110 },{day:date(10),spend:40},{day:date(11),spend:130},{day:date(12),spend:150}]);
  expect(confirmedOutcomes(list)).toMatchObject({days:1,net:570,spend:150,contribution:220,roas:3.8,newOrders:1,qualified:3});
  expect(confirmedOutcomes(list.slice(1))).toBeNull();
  expect(confirmedOutcomes([{...day,record,spend:0}]).roas).toBeNull();
});
