import { expect, it } from "vitest";
import {
  addDays,
  analyze,
  bangkok,
  delta,
  googleDaily,
  measure,
  windowOf,
} from "../src/modules/marketing/optimize/optimizeAnalysis.js";
import { readReports } from "../supabase/functions/_shared/googleWeb.js";

const w = windowOf("2026-12-14", 7);
const brands = [{ id: "b_td", name: "TEAMDEE" }];
const series = (patch = {}, now = {}) =>
  Array.from({ length: 14 }, (_, i) => ({
    campaign_id: "01",
    campaign: "Same",
    source: "meta",
    campaign_name: "Same",
    connection_id: "a",
    brand_id: "b_td",
    currency: "THB",
    result_event: "messaging_conversation_started_7d",
    fact_date: addDays(w.before, i),
    ...patch,
    metrics: { spend: 20, impressions: 200, clicks: 8, leads: 2, ...(i >= 7 ? now : {}) },
  }));
const model = (cards, opts = {}) => analyze({ cards, w, brands, ...opts });
const row = (cards, opts) => model(cards, opts).rows[0];
it("uses yesterday in Bangkok and a disjoint equal period, excluding open days", () => {
  expect(bangkok(new Date("2026-12-13T17:01Z"))).toBe(w.today);
  expect(w).toMatchObject({ start: "2026-12-07", end: "2026-12-13", before: "2026-11-30", until: "2026-12-06" });
  expect(row([...series(), ...series({ fact_date: w.today })]).now.spend).toBe(140);
});
it("separates brands, providers, accounts, IDs, units and currencies even if names repeat", () => {
  const result = model(
    [{}, { brand_id: "b_x" }, { source: "google" }, { campaign_id: "02" }, { connection_id: "b" }, {
      result_event: "lead",
    }, { currency: "USD" }].flatMap((p) => series(p)),
  );
  expect(result.rows).toHaveLength(6);
  expect(result.totals[0]).toMatchObject({ currency: null, unit: null, spend: null, results: null });
  expect(result.totals[2]).toMatchObject({ spend: 140, results: 14 });
});
it("does not turn missing data or an account CSV into a zero-result campaign", () => {
  expect(model(series({ campaign_id: "" })).rows).toEqual([]);
  expect(model(series({ campaign_id: "" })).totals[0]).toMatchObject({ partial: true, results: null });
  expect(row(series({}, { leads: null }))).toMatchObject({ group: "limited", change: null, now: { cost: null } });
  expect(row(series({}, { leads: 0 }))).toMatchObject({ group: "check", now: { cost: null } });
  expect(row(series().slice(0, -1))).toMatchObject({ group: "limited", change: null, now: { count: 6 } });
  expect(row(series().slice(1))).toMatchObject({ group: "limited", change: null });
  expect(delta(4, 0)).toBeNull();
  expect(measure([{ spend: 1, results: 0.25 }, { spend: 2, results: 0.5 }]).cost).toBe(4);
});
it("uses weighted costs, flags large movements, guards low counts and paused/learning accounts", () => {
  expect(row(series({}, { spend: 30 }))).toMatchObject({ group: "check", change: 50 });
  expect(row(series({}, { spend: 12 }))).toMatchObject({ group: "test", change: -40 });
  expect(row(series({}, { leads: 1 })).group).toBe("watch");
  const snapshot = { campaign_id: "01", connection_id: "a", observed_at: "2026-12-14T01:00Z" };
  expect(row(series({}, { leads: 0 }), { snapshots: [{ ...snapshot, learning: true }] }).group).toBe("watch");
  expect(row(series(), { snapshots: [{ ...snapshot, effective_status: "PAUSED" }] }).group).toBe("off");
  expect(row(series(), { connections: [{ id: "a", status: "error" }] }).group).toBe("limited");
});
it("checks the newest successful ChatGPT event for every day, including a backfill", () => {
  const cards = series({ source: "openai", result_event: "conversions" });
  const run = { connection_id: "a", lead_event: "conversions", range_from: w.before, range_to: w.end };
  const other = { ...run, range_from: w.end, lead_event: "contact_line_clicked" };
  expect(row(cards).now.results).toBeNull();
  expect(row(cards, { coverage: [other, run] }).group).toBe("limited");
  expect(row(cards, { coverage: [run, other] })).toMatchObject({
    unit: "Conversions",
    now: { results: 14 },
    comparable: true,
  });
});
it("rejects wrong account, stale range or incomplete API values", () => {
  const connection = { id: "z", brand_id: "b_td" };
  const data = {
    connected: true,
    connection,
    range: { startDate: w.start, endDate: w.end },
    result: { daily: { rows: [{ day: w.end, id: "2", spend: 3, conversions: 0.4 }] } },
  };
  expect(googleDaily(data, { id: "a" }, w)).toBeNull();
  expect(googleDaily(data, connection, windowOf(w.today, 28))).toBeNull();
  expect(googleDaily(data, connection, w)[0].metrics.leads).toBe(0.4);
  data.result.daily.rows[0].spend = null;
  expect(googleDaily(data, connection, w)).toBeNull();
});
it("reads all campaign days including the previous window, preserving partial web failures", async () => {
  const queries = [];
  const result = await readReports({
    days: 14,
    optimize: true,
    token: "test",
    now: new Date("2026-12-14T01:00Z"),
    fetch: async (url, opts) => {
      const b = JSON.parse(opts.body);
      if (b.query) {
        queries.push(b.query);
        return {
          ok: true,
          json: async () => [{
            results: [{
              campaign: { id: "9", name: "Test", status: "ENABLED" },
              segments: { date: "2026-12-07" },
              metrics: { costMicros: "1250000", conversions: 1.2 },
              adGroupCriterion: { keyword: { text: "term" } },
            }],
          }],
        };
      }
      if (b.dimensions?.[0]?.name === "sessionGoogleAdsCampaignId") {
        return {
          ok: true,
          json: async () => ({ rows: [{ dimensionValues: [{ value: "9" }], metricValues: [{ value: "12" }] }] }),
        };
      }
      return { ok: false, status: 403 };
    },
  });
  expect(queries[0]).toContain("BETWEEN '2026-11-16' AND '2026-12-13'");
  expect(queries[0]).not.toContain("LIMIT");
  expect(result.result.daily.rows[0]).toMatchObject({ spend: 1.25, id: "9", day: "2026-12-07", conversions: 1.2 });
  expect(result.result.keywords.rows[0].name).toBe("term");
  expect(result.result.byCampaign.rows[0]).toMatchObject({ name: "9", sessions: 12 });
  expect(result.result.pages.error).toBe("DENIED");
});
