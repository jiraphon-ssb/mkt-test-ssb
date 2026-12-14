import { describe, expect, it } from "vitest";
import { applyChanges, followUp, nextDecision, reportWindow, trackChanges } from "../src/modules/marketing/optimize/changeTracking.js";
import { addDays } from "../src/modules/marketing/optimize/optimizeAnalysis.js";
const day = "2026-12-14";
const links = ["meta", "google", "openai"].map((provider) => ({ id: provider, provider, brand_id: "b", currency: "THB" }));
const track = (...snapshots) => trackChanges({ snapshots, connections: links, brands: [{ id: "b" }] });
const version = (offset, settings, overrides) => ({
  connection_id: "meta",
  level: "campaign",
  campaign_id: "1",
  object_id: "1",
  object_name: "A",
  observed_at: addDays(day, offset) + "T01:00:00Z",
  settings,
  ...overrides,
});
const initial = version(-1, { daily_budget: 50 });
const changed = version(0, { daily_budget: 80 });
describe("automatic tracking", () => {
  it("ignores baseline, unknown fields, delivery state, new spend and duplicate syncs", () => {
    const before = { daily_budget: 80, learning: "A", budget_remaining: 40, effective_status: "ACTIVE", spend: 10 };
    const after = {
      daily_budget: 80,
      learning: "B",
      budget_remaining: 10,
      effective_status: "PAUSED",
      spend: 40,
      event: "lead",
    };
    expect(track(initial).events).toEqual([]);
    expect(track(version(-2, before), version(-1, after), version(0, after)).events).toEqual([]);
  });
  it("groups the same sync and campaign, deduplicates, flags overlapping changes, and isolates accounts", () => {
    const ad = { level: "ad", object_id: "2" };
    const result = track(
      changed,
      initial,
      changed,
      version(-1, { headline: "A" }, ad),
      version(0, { headline: "B" }, ad),
      version(7, { daily_budget: 90 }),
      { ...initial, connection_id: "google" },
      { ...changed, connection_id: "unknown" },
    );
    expect(result.events).toHaveLength(2);
    expect(result.events.every((e) => e.overlap)).toBe(true);
    expect(result.events[1].changes.map((d) => d.key)).toEqual(["daily_budget", "headline"]);
    expect(result.coverage.get("meta").count).toBe(2);
  });
  it("uses the Bangkok observation day and prevents comparing changed result events", () => {
    const [item] = track(
      version(-2, { event: "a" }, { connection_id: "openai" }),
      version(-1, { event: "b" }, { connection_id: "openai", observed_at: "2026-12-13T17:00Z" }),
    ).events;
    expect(item.day).toBe(day);
    expect(followUp(item, [], day).status).toContain("เทียบไม่ได้");
  });
  it("uses full days and the correct connection, never the detection day or a partial window", () => {
    const [item] = track(initial, changed).events;
    const campaign = {
      provider: "meta",
      brandId: "b",
      account: "meta",
      id: "1",
      unit: "chat",
      currency: "THB",
      rows: Array.from(
        { length: 15 },
        (_, i) => ({ day: addDays(day, i - 7), spend: i < 7 ? 100 : i === 7 ? 5000 : 50, results: 2 }),
      ),
    };
    const now = addDays(day, 8);
    expect(followUp(item, [campaign], addDays(day, 7)).change).toBeUndefined();
    expect(followUp(item, [campaign, { ...campaign, account: "other" }], now).change).toBe(-50);
    expect(followUp(item, [{ ...campaign, rows: campaign.rows.slice(1) }], now).change).toBeUndefined();
    expect(followUp(item, [campaign, { ...campaign, unit: "other" }], now).change).toBeUndefined();
  });
  it("does not report a cost change for renames or overlapping interventions even with full data", () => {
    const [item] = track(initial, changed).events;
    const campaigns = [{
      provider: "meta", brandId: "b", account: "meta", id: "1", unit: "chat", currency: "THB",
      rows: Array.from({ length: 15 }, (_, i) => ({ day: addDays(day, i - 7), spend: i < 7 ? 100 : 50, results: 4 })),
    }];
    const now = addDays(day, 8);
    const rename = { key: "name" };
    expect(followUp({ ...item, changes: [rename] }, campaigns, now).status).toBe("เปลี่ยนชื่อเท่านั้น");
    expect(followUp({ ...item, changes: [rename, ...item.changes] }, campaigns, now).change).toBe(-50);
    for (const edits of [{ ...item, overlap: true }, { ...item, changes: [...item.changes, { key: "headline" }] }]) {
      const result = followUp(edits, campaigns, now);
      expect(result.status).toContain("แยกผล");
      expect(result.change).toBeUndefined();
      expect(nextDecision(edits, campaigns, now)).toMatchObject({ title: result.status, group: "limited" });
      expect(nextDecision(edits, campaigns, day).group).toBe("waiting");
    }
  });
  it("aligns completed days and comparison periods with calendar selections", () => {
    expect(reportWindow({ period: "today" }, day).days).toBe(0);
    expect(reportWindow({ period: "7d" }, day)).toMatchObject({ days: 7, start: "2026-12-07", end: "2026-12-13" });
    expect(reportWindow({ period: "custom", from: "2026-12-01", to: "2026-12-03" }, day))
      .toMatchObject({ days: 3, before: "2026-11-28", until: "2026-11-30" });
    expect(reportWindow({ period: "custom", from: "2026-04-01", to: day }, day).invalid).toBe(true);
  });
});

it("does not open a duplicate test for a rename or ask to adjust a campaign again too soon", () => {
  const w = reportWindow({ period: "7d" }, day);
  const rows = [{
    provider: "meta",
    brandId: "b",
    account: "meta",
    id: "1",
    group: "test",
    now: { spend: 100, results: 12 },
  }];
  const rename = version(0, { daily_budget: 50 }, { object_name: "New title" });
  expect(applyChanges(rows, track(initial, rename).events, [], new Map(), w)).toBe(rows);
  const edits = track(initial, changed).events;
  expect(applyChanges(rows, edits, [], new Map(), w)[0].group).toBe("waiting");
  const paused = { ...rows[0], group: "off" };
  expect(applyChanges([paused], edits, [], new Map(), w)[0].group).toBe("off");
});

it("aligns month-to-date analysis with the same completed dates last month", () => {
  expect(reportWindow({ period: "mtd" }, day)).toMatchObject({
    start: "2026-12-01",
    end: "2026-12-13",
    before: "2026-11-01",
    until: "2026-11-13",
    previousDays: 13,
    days: 13,
  });
  expect(reportWindow({ period: "custom", from: "2026-12-06", to: "2026-12-10", compare: "lastMonth" }, day))
    .toMatchObject({ before: "2026-11-06", until: "2026-11-10", days: 5, previousDays: 5 });
});
