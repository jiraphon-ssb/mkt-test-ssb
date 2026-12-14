import { expect, it, vi } from "vitest";
import { attachFactEvents } from "../src/modules/marketing/ads/factEvents.js";
import { factsToAdCards } from "../src/modules/marketing/ads/adsFacts.js";
import { normalizeInsightRow } from "../supabase/functions/_shared/metaInsights.js";
import { fullPeriods, periodPair, summarize, reviewItems, DEFAULT_RULES } from "../src/modules/marketing/campaigns/campaignInsights.js";
import { analyze, windowOf } from "../src/modules/marketing/optimize/optimizeAnalysis.js";
import { googleCampaignSource } from "../src/modules/marketing/optimize/googleCampaignSource.js";

const connection = { id: "a", provider: "meta", brand_id: "b", config: { leadEvent: "lead" } };
const chat = "messaging_conversation_started_7d";
const at = "2026-12-14T01:02:03.234567+00:00";
const dates = ["2026-12-12", "2026-12-13"];
const facts = dates.map((day, i) => ({
  ...normalizeInsightRow({
    date_start: day, date_stop: day, ad_id: "1", campaign_id: "2", spend: "100",
    actions: [{ action_type: chat, value: "20" }, { action_type: "lead", value: "10" }],
  }, { leadEvent: i ? "lead" : chat }),
  connection_id: "a",
}));
const stored = facts.map(({ lead_event: _event, ...f }) => ({ ...f, source_updated_at: at }));
const run = { connection_id: "a", range_from: dates[0], range_to: dates[1], finished_at: at, lead_event: chat };
const pair = (cards) => periodPair({ cards, status: { on: true } }, fullPeriods("2026-12-14", null, 1));
it("uses the event that actually counted each Meta day and refuses to compare a chat to a lead", () => {
  const cards = factsToAdCards(facts, [connection]);
  expect(cards.map((r) => [r.result_event, r.metrics.leads])).toEqual([[chat, 20], ["lead", 10]]);
  const p = pair(cards);
  expect(p.resultIssue).toMatch(/ช่วงก่อนนับ .*ข้อความ.*ช่วงล่าสุดนับ Lead/);
  expect(p.pct).toMatchObject({ spend: 0, leads: null, cpl: null });
  expect(summarize(cards).leads).toBeNull();
  expect(reviewItems([p], DEFAULT_RULES)).toEqual([]);
  const result = analyze({ brands: [{ id: "b" }], cards, w: windowOf("2026-12-14", 1) });
  expect(result.rows[0]).toMatchObject({
    group: "limited", comparable: false, change: null, title: "ชนิดผลลัพธ์ต่างกันระหว่างช่วง",
    prev: { spend: 100, results: null, cost: null }, now: { spend: 100, results: 10, cost: 10 },
  });
});
it("joins on the writing connection, full timestamp and date even when the same day was backfilled", async () => {
  const read = vi.fn(async () => [
    { ...run, connection_id: "b", lead_event: "lead" },
    { ...run, finished_at: at.replace("567", "568"), lead_event: "lead" },
    { ...run, range_to: dates[0] },
  ]);
  const rows = await attachFactEvents(stored, read);
  expect(read).toHaveBeenCalledExactlyOnceWith([at]);
  expect(rows.map((r) => r.lead_event)).toEqual([chat, null]);
  const cards = factsToAdCards(rows, [connection]);
  expect(cards.map((r) => r.result_verified)).toEqual([true, false]);
  expect(pair(cards).now).toMatchObject({ spend: 100, leads: null, cpl: null });
});
it.each(["meta", "openai"])("never assigns a current setting to a legacy or unverified %s result", async (provider) => {
  const conn = { ...connection, provider, config: { leadEvent: provider === "meta" ? chat : "lead_created" } };
  for (const read of [async () => [], async () => { throw new Error("unavailable"); }, async () => [run, run]]) {
    const rows = await attachFactEvents(stored, read);
    const cards = factsToAdCards(rows, [conn]);
    expect(cards.every((c) => c.result_verified === false && c.result_event === null)).toBe(true);
    expect(pair(cards).before).toMatchObject({ spend: 100, leads: null, cpl: null });
    expect(reviewItems([pair(cards)], DEFAULT_RULES)).toEqual([]);
  }
});
it("does not reclassify an older verified ChatGPT event after settings change", async () => {
  const rows = await attachFactEvents(stored, async () => [{ ...run, lead_event: "contact_line_clicked" }]);
  const cards = factsToAdCards(rows, [{ ...connection, provider: "openai", config: { leadEvent: "lead_created" } }]);
  expect(cards.map((r) => r.result_label)).toEqual(["กด LINE", "กด LINE"]);
  const { rows: [result] } = analyze({ brands: [{ id: "b" }], cards, w: windowOf("2026-12-14", 1) });
  expect(result).toMatchObject({ comparable: true, now: { results: 10 }, prev: { results: 20 } });
});

const google = { id: "g", provider: "google", brand_id: "b", external_account_id: "1", currency: "THB" };
const w = windowOf("2026-12-14", 2);
const daily = dates.map((day) => ({
  day, id: "42", name: "Campaign", spend: 3.000076, conversions: 0.333333, clicks: 6, impressions: 48,
}));
const ads = dates.flatMap((fact_date) => [1, 2].map((i) => ({
  source: "google", brand_id: "b", connection_id: "g", campaign_id: "42", ad_id: String(i), fact_date,
  metrics: { spend: 1.5, leads: 0.1667, clicks: 3, impressions: 24 },
})));
function check(cards, rows, account = google, period = w) {
  return googleCampaignSource(cards, {
    connected: true, connection: account, range: { startDate: period.start, endDate: period.end },
    result: { daily: { rows } },
  }, google, period);
}
it("adds ads within a campaign day and allows only storage rounding, never a change from zero", () => {
  expect(check(ads, daily)).toMatchObject({ cards: ads, available: true, only: [], conflicts: 0 });
  const zero = ads.map((c) => ({ ...c, metrics: { ...c.metrics, leads: 0 } }));
  const tiny = daily.map((d) => ({ ...d, conversions: 0.00001 }));
  expect(check(zero, tiny).conflicts).toBe(1);
  expect(check(ads, daily.map((d) => ({ ...d, spend: 3.001 }))).cards[0].sourceIssue).toContain("ต่างกันก่อนปัดเศษ");
});
it("catches opposing daily differences despite equal totals, only for the linked account and brand", () => {
  const others = [{ ...ads[0], connection_id: "other" }, { ...ads[0], brand_id: "other" }];
  const rows = daily.map((r, i) => ({ ...r, clicks: i ? 7 : 5 }));
  const result = check([...ads, ...others], rows);
  expect(result.conflicts).toBe(1);
  expect(result.cards[0].sourceIssue).toContain("คลิกวันที่ " + dates[0]);
  expect(result.cards.slice(ads.length)).toEqual(others);
  for (const other of [{ external_account_id: "2" }, { brand_id: "other" }, { provider: "meta" }]) {
    expect(check(ads, rows, { ...google, ...other })).toEqual({ cards: ads, available: false, only: [], conflicts: 0 });
  }
});
it("compares only the shared calendar dates when the API provides adjacent days instead of the prior month", () => {
  const period = { ...w, before: "2026-11-12", until: "2026-11-13" };
  const saved = [...ads, ...ads.map((c) => ({ ...c, fact_date: c.fact_date.replace("-12-", "-11-") }))];
  const latest = [...daily, { ...daily[0], day: "2026-12-11", spend: 1000 }];
  expect(check(saved, latest, google, period)).toMatchObject({ conflicts: 0, available: true, only: [] });
  expect(check(saved, latest.slice(1), google, period).cards[0].sourceIssue).toContain("วันที่มีข้อมูล");
});
it("keeps current Google evidence visible when only the previous period was synced", () => {
  const previous = ads.map((c) => ({ ...c, fact_date: w.before }));
  const result = check(previous, daily);
  expect(result.conflicts).toBe(0);
  expect(result.only).toHaveLength(2);
  const { rows } = analyze({ cards: result.only, w, brands: [{ id: "b" }] });
  expect(rows[0]).toMatchObject({ group: "limited", liveOnly: true, comparable: false, now: { clicks: 12 } });
});
it("does not treat duplicate or malformed Google measurements as confirmed data", () => {
  for (const rows of [[...daily, daily[0]], [{ ...daily[0], conversions: null }], [{ ...daily[0], day: "2026-02-30" }]]) {
    const result = check(ads, rows);
    expect(result.only).toEqual([]);
    expect(result.cards.every((c) => c.sourceIssue?.includes("ซ้ำหรือไม่สมบูรณ์"))).toBe(true);
  }
});
