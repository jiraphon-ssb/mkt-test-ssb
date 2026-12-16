import { describe, expect, it } from "vitest";
import { buildCampaignInventory, findInventoryNode, reportForNode } from "../src/modules/marketing/campaigns/campaignExplorer.js";
import { campaignKeyOf } from "../src/modules/marketing/adsCampaigns.js";
import {
  breakdown,
  dailyMetrics,
  DEFAULT_RULES,
  fullPeriods,
  isAsset,
  periodPair,
  reviewItems,
  summarize,
} from "../src/modules/marketing/campaigns/campaignInsights.js";
import {
  columnGroups,
  columnKeys,
  columnLabels,
  ledgerRow,
  spendByCurrency,
  usageByCurrency,
  valuesForNode,
} from "../src/modules/marketing/campaigns/campaignColumns.js";
import { explorerSettings } from "../src/modules/marketing/campaigns/campaignSettingsModel.js";
import { exampleSettings } from "../src/modules/marketing/campaigns/campaignExamples.js";
import { settingChanges } from "../src/modules/marketing/campaigns/campaignProfiles.js";

const periods = fullPeriods("2026-12-11", "2026-12-11", 3);
const adjacentDays = fullPeriods("2026-12-09", null, 1);
const brands = [{ id: "b", name: "Team" }];
const connections = [{ id: "con", brand_id: "b", provider: "google", currency: "USD", external_account_id: "cust" }];
const observed_at = "2026-12-09T09:00:00Z";
const snapshot = (level, object_id, settings = {}, extra = {}) => ({
  connection_id: "con",
  level,
  object_id,
  object_name: object_id,
  campaign_id: "c",
  ad_group_id: level === "campaign" ? "" : "g",
  settings,
  observed_at,
  ...extra,
});
const fact = (id, day, leads, spend, extra = {}) => ({
  id: id + day,
  brief: {},
  track: "project",
  status: "measured",
  brand_id: "b",
  ad_platform: "Google Ads",
  campaign: "Campaign",
  connection_id: "con",
  campaign_id: "c",
  ad_group_id: "g",
  ad_group: "Group",
  ad_id: id,
  creative: id,
  currency: "USD",
  fact_date: day,
  metrics: { leads, spend, clicks: 50, link_clicks: null, impressions: 400, measured_at: day + "T05:00:00Z" },
  ...extra,
});
const data = [
  fact("a", "2026-12-07", 10, 100),
  fact("a", "2026-12-08", 5, 125),
  fact("b", "2026-12-07", 3, 150),
  fact("b", "2026-12-08", 5, 100),
  fact("new", "2026-12-09", 3, 80),
];
const inventory = (rows, snapshots = []) => buildCampaignInventory(rows, { brands, connections, snapshots });
describe("settings inventory and history", () => {
  it("attaches unsent and paused settings without manufacturing fact rows, scoped to brand, account and channel", () => {
    const snapshots = [
      snapshot("ad", "a", { text: "โปรโมชัน" }),
      snapshot("adset", "g", { keywords: ["เสื้อ"], status: "ENABLED" }),
      snapshot("campaign", "c", { daily_budget: 99, status: "PAUSED" }),
    ];
    const inv = inventory([], snapshots);
    expect(inv.index.size).toBe(3);
    const root = inv.roots[0], group = root.children[0], ad = group.children[0];
    expect(root.status.on).toBe(false);
    expect(group.status).toMatchObject({ on: false, label: "แคมเปญปิด" });
    expect(reportForNode(root, periods.range)).toBeNull();
    expect(ledgerRow(ad, periods.range, null).values.spend).toBeNull();
    expect(ledgerRow(root, periods.range, null).values).toMatchObject({ daily: 99, currency: "USD" });
    expect(explorerSettings(group).groups[0].items[0][1]).toBe("เสื้อ");
    expect(ad.accountId).toBe("cust");
    expect(explorerSettings(ad).reference.flat()).not.toContain("cust");
    for (
      const filter of [{ selectedBrand: "b2" }, { brands: [] }, { channel: "Meta Ads" }, {
        connections: [{ ...connections[0], status: "disabled" }],
      }]
    ) {
      expect(buildCampaignInventory([], { snapshots, brands, connections, ...filter }).index.size).toBe(0);
    }
  });
  it("joins the same ID across a rename, separates identical names across accounts and resolves unambiguous old links", () => {
    const rows = [data[0], { ...data[1], campaign: "Renamed" }, { ...data[2], connection_id: "con2" }];
    const inv = inventory(rows, [snapshot("campaign", "c", { status: "ENABLED" }, { object_name: "Current" })]);
    expect(inv.roots).toHaveLength(2);
    expect(inv.roots.find((n) => n.name === "Current").cards).toHaveLength(2);
    expect(findInventoryNode(inv, { c: campaignKeyOf(data[0]) })).toBeNull();
    expect(findInventoryNode(inv, { c: campaignKeyOf(rows[1]), a: "a", s: "g" }).name).toBe("a");
  });
  it("does not copy a Performance Max group's metrics onto assets", () => {
    const inv = inventory([data[1]], [snapshot("campaign", "c", { campaign_type: "PERFORMANCE_MAX" })]);
    const root = inv.roots[0], g = root.children[0], a = g.children[0];
    expect(isAsset(a)).toBe(true);
    expect(ledgerRow(g, periods.range, null).values.spend).toBe(125);
    expect(reportForNode(a, periods.range)).toBeNull();
    expect(ledgerRow(a, periods.range, null).values.spend).toBeNull();
  });
  it("compares chronological versions, not missing values or routine changes to the remaining balance", () => {
    const inv = inventory(data, [
      snapshot("campaign", "c", { daily_budget: 300, budget_remaining: 99, status: "ENABLED" }, {
        last_seen_at: "2026-12-11T09:00:00Z",
      }),
      snapshot("campaign", "c", { daily_budget: 200, budget_remaining: 150 }, { observed_at: "2026-12-02T09:00:00Z" }),
    ]);
    const events = settingChanges(inv);
    expect(events).toHaveLength(1);
    expect(events[0].changes).toEqual([{ key: "daily_budget", label: "งบรายวัน", a: "$200.00", b: "$300.00" }]);
    expect(events[0].day).toBe("2026-12-09");
  });
});

describe("campaign workbench calculations", () => {
  it("uses completed days with a sync cutoff, including at month boundaries", () => {
    expect(periods).toMatchObject({ from: "2026-12-08", to: "2026-12-10", prevFrom: "2026-12-05", prevTo: "2026-12-07" });
    expect(fullPeriods("2026-12-05", "2026-12-01", 3)).toMatchObject({ from: "2026-11-29", prevFrom: "2026-11-26", to: "2026-12-01" });
  });
  it("keeps missing and incompatible measurements distinct from zero", () => {
    expect(summarize([])).toMatchObject({ leads: null, spend: null, linkClicks: null });
    expect(summarize([data[0], { ...data[1], currency: "THB" }]).spend).toBeNull();
    expect(summarize([{ ...data[0], result_event: "message" }, { ...data[1], result_event: "lead" }]).leads).toBeNull();
    expect(summarize([data[0]])).toMatchObject({ clicks: 50, cpc: 2, linkClicks: null, linkCpc: null });
    const n = inventory([fact("a", "2026-12-08", 0, 0)]).roots[0];
    expect(dailyMetrics(n, "2026-12-07", "2026-12-09").map((x) => x.leads)).toEqual([null, 0, null]);
  });
  it("reconciles the parent with leaf changes and an unmatched remainder without duplicate counts", () => {
    const inv = inventory([...data.slice(0, 4), fact("new", "2026-12-08", 3, 80)]);
    const pairs = new Map([...inv.index.values()].map((n) => [n.id, periodPair(n, adjacentDays)]));
    const r = breakdown(inv.roots[0], pairs, "leads");
    expect(r).toMatchObject({ losses: -5, gains: 2, residual: 3 });
    expect(r.total.delta).toBe(0);
    expect(r.missing.map((x) => x.node.name)).toEqual(["new"]);
  });
  it("checks active rows only, de-duplicates signals, supports review state and preserves missing CPC", () => {
    const root = inventory(data.slice(0, 2), [snapshot("campaign", "c", { status: "ENABLED" })]).roots[0];
    const pair = periodPair(root, adjacentDays);
    const review = reviewItems([pair], DEFAULT_RULES);
    expect(review).toHaveLength(1);
    expect(review[0].hits).toEqual(["cpl", "leads"]);
    expect(reviewItems([pair], DEFAULT_RULES, { [root.id]: ["cpl", "leads"] })[0].done).toBe(true);
    expect(reviewItems([pair], { ...DEFAULT_RULES, min: 11 })).toHaveLength(0);
    expect(reviewItems([{ ...pair, node: { ...root, status: { on: null } } }], DEFAULT_RULES)).toHaveLength(0);
  });
  it("counts distinct dates, never treating extra ad rows as a replacement for missing days", () => {
    const root = inventory(data, [snapshot("campaign", "c", { status: "ENABLED" })]).roots[0];
    const pair = periodPair(root, periods);
    expect(pair.coverage).toMatchObject({ before: 1, now: 2, previousDays: 3, days: 3 });
    expect(pair.diff.leads).toBeNull();
    expect(pair.pct.spend).toBeNull();
    expect(reviewItems([pair], DEFAULT_RULES)).toEqual([]);
    expect(ledgerRow(root, periods.range, periods.prevRange).delta.spend).toBeNull();
    expect(reportForNode(root, periods.range, periods.prevRange).delta.leads).toBeNull();
  });
  it("keeps a measured zero eligible but does not calculate a change for a provisional day", () => {
    const zero = fact("a", "2026-12-08", 0, 100);
    const pair = (current) => periodPair(inventory([data[0], current]).roots[0], adjacentDays);
    expect(pair(zero).pct.leads).toBe(-100);
    expect(pair({ ...zero, provisional: true }).pct.leads).toBeNull();
  });
  it("keeps channel-specific columns and respects an explicit empty selection", () => {
    expect(columnKeys("Meta Ads", "adset", ["context", "keywords", "location", "location"])).toEqual(["location"]);
    expect(columnKeys("Google Ads", "adset", ["keywords", "context"])).toEqual(["keywords"]);
    expect(columnKeys("ChatGPT Ads", "adset", ["keywords", "context"])).toEqual(["context"]);
    expect(columnKeys("Google Ads", "ad", null, "delivery")).toContain("clicks");
    expect(columnKeys("all", "campaign", [])).toEqual([]);
  });
});

describe("channel-specific display", () => {
  it("keeps demo settings isolated and never adds spend or invents an asset report", () => {
    const sample = exampleSettings("2026-12-11");
    const options = { connections: sample.connections, snapshots: sample.rows, brands: [{ id: "b_jk", name: "JK Design" }] };
    const inv = buildCampaignInventory([], options);
    expect(inv.roots).toHaveLength(2);
    expect(inv.roots.every((n) => !n.cards.length)).toBe(true);
    expect(inv.roots.find((n) => n.pmax).children[0].children.every(isAsset)).toBe(true);
    const gpt = buildCampaignInventory([], { ...options, channel: "ChatGPT Ads" }).roots;
    expect(gpt).toHaveLength(1);
    expect(gpt[0].children[0].profile.context).toBeTruthy();
    expect(gpt[0].currency).toBe("USD");
    expect(buildCampaignInventory([], { ...options, brands }).roots).toHaveLength(0);
  });
  it("includes every configurable column exactly once and gives it a label", () => {
    for (const ch of ["all", "Meta Ads", "Google Ads", "ChatGPT Ads"]) {
      for (const kind of ["campaign", "adset", "ad"]) {
        const fields = Object.values(columnGroups(ch, kind)).flat();
        expect(fields.length).toBe(new Set(fields).size);
        for (const k of fields) expect(columnLabels("ผลลัพธ์")[k]).toBeTruthy();
      }
    }
  });
  it("แยกยอดจากไฟล์ตามสกุลเงิน ไม่นับวันซ้ำและไม่อ้างช่วงต่อเนื่องเมื่อข้อมูลขาดวัน", () => {
    const file = (currency, day, spend) => ({
      currency, account_level:true, fact_date:"2026-12-0" + day, metrics:{spend},
    });
    const totals = spendByCurrency([{ values:{ currency:"THB", spend:100 } }], [
      file("THB",1,15), file("THB",1,5), file("THB",3,20), file("USD",2,4), file("USD",3,null),
    ]);
    expect(totals).toEqual([
      {currency:"THB", spend:100, unassigned:40, period:"2 วัน"},
      {currency:"USD", spend:null, unassigned:4, period:"2 ธ.ค."},
    ]);
  });
  it("uses known active adset budgets once and separates totals by currency", () => {
    const daily = (on, budget) => ({ kind: "adset", status: { on }, profile: { daily_budget: budget } });
    const n = {
      kind: "campaign",
      status: { on: true, label: "เปิด" },
      profile: {},
      cards: [],
      children: [daily(true, 50), daily(true, 100), daily(false, 200)],
    };
    expect(valuesForNode(n, { budget_level: "adset" })).toMatchObject({ daily: 150, fromGroups: true });
    expect(valuesForNode(n, { budget_level: "campaign", daily_budget: 180 })).toMatchObject({ daily: 180, fromGroups: false });
    n.children.push(daily(null, 50));
    expect(valuesForNode(n, { budget_level: "adset" }).daily).toBeNull();
    const rows = [["USD", 20, 40, .5], ["THB", 120, 150, .8], ["USD", 0, 20, 0], ["THB", null, 100, null]].map((
      [currency, spend, daily, usage],
    ) => ({ values: { currency, spend, daily, usage } }));
    expect(usageByCurrency(rows)).toEqual([{ currency: "USD", spend: 20, budget: 60, count: 2 }, {
      currency: "THB",
      spend: 120,
      budget: 150,
      count: 1,
    }]);
  });
});
