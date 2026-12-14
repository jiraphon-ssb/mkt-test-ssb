import { expect, it } from "vitest";
import { DEFAULT_RULES } from "../src/modules/marketing/campaigns/campaignInsights.js";
import { campaignScope, queueRows } from "../src/modules/marketing/optimize/campaignQueue.js";
import { analyze } from "../src/modules/marketing/optimize/optimizeAnalysis.js";
import { reportWindow } from "../src/modules/marketing/optimize/changeTracking.js";

const w = reportWindow({ period: "yesterday" }, "2026-12-14");
const filters = { q: "", status: "all", channel: "all" };
const scope = campaignScope([], false);
const event = "messaging_conversation_started_7d";
const card = (date, results, spend, extra = {}) => ({
  source: "meta",
  brand_id: "b",
  campaign_id: "111",
  campaign: "Same",
  connection_id: "a",
  fact_date: date,
  result_event: event,
  metrics: { leads: results, spend },
  ...extra,
});
const queue = (cards, options = {}) => {
  const { rows } = analyze({ w: options.w ?? w, brands: [{ id: "b", name: "Brand" }], cards });
  return queueRows({ rows, scope, pairs: new Map(), rules: DEFAULT_RULES, seen: {}, filters, route: {}, w, ...options });
};
it("shows an absolute low-volume decline and gives immediate checks priority", () => {
  const list = queue([card(w.before, 5, 100), card(w.end, 4, 80), card(w.end, 0, 50, { connection_id: "b" })]);
  expect(list).toHaveLength(2);
  expect(list[0]).toMatchObject({ account: "b", group: "check" });
  expect(list[1]).toMatchObject({ account: "a", group: "watch" });
  expect(list[1].title).toContain("ลด 1 จาก 5");
});
it("keeps colliding IDs apart and blocks mixed-currency totals in the same campaign", () => {
  const list = queue([
    card(w.end, 4, 100),
    card(w.end, 5, 20, { currency: "USD" }),
    card(w.end, 4, 100, { connection_id: "other" }),
  ]);
  expect(list).toHaveLength(2);
  expect(list.find((r) => r.account === "a")).toMatchObject({
    mixed: true,
    group: "limited",
    now: { spend: null, results: null },
  });
  expect(list.find((r) => r.account === "other").now.spend).toBe(100);
});
it("retains spend but never aggregates chats and leads into a single campaign result", () => {
  const list = queue([
    card(w.end, 4, 100), card(w.end, 5, 20, { result_event: "lead" }), card(w.before, 10, 95),
  ]);
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({
    mixed: true, group: "limited", comparable: false, signals: [], currency: "THB",
    now: { spend: 120, results: null, cost: null }, prev: { spend: 95, results: null },
  });
});
it("does not count dates in the gap between calendar comparison windows", () => {
  const w = reportWindow({ period: "custom", from: "2026-12-10", to: "2026-12-10", compare: "lastMonth" }, "2026-12-14");
  const [r] = queue([card(w.before, 10, 100), card("2026-12-09", 99, 9999), card(w.start, 11, 110)], { w });
  expect(r.prev).toMatchObject({ results: 10, spend: 100 });
  expect(r.now.results).toBe(11);
  expect(r.comparable).toBe(true);
});
it("keeps a verified zero-result alert separate from incomplete or provisional measurements", () => {
  const [paid] = queue([card(w.end, 0, 90)]);
  expect(paid).toMatchObject({ group: "check", comparable: false, now: { results: 0, spend: 90 } });
  const [pending] = queue([card(w.before, 20, 90), card(w.end, 0, 90, { provisional: true })]);
  expect(pending).toMatchObject({ group: "limited", comparable: false, change: null });
  expect(pending.title).toContain("ยังไม่เต็มวัน");
});
it("buckets demo cards without fact dates on the same local day as the evidence", () => {
  const demo = (day) => {
    const c = card(null, 12, 60);
    const at = new Date(day + "T00:30:00").toISOString();
    return { ...c, track: "project", ad_platform: "Meta Ads", brief: { publish_at: at } };
  };
  const { rows } = analyze({ w, demo: true, brands: [{ id: "b" }], cards: [demo(w.before), demo(w.start)] });
  expect(rows[0]).toMatchObject({ comparable: true, now: { count: 1 }, prev: { count: 1 } });
});
it("reopens a reviewed item after a refresh changes its underlying results", () => {
  const cards = [card(w.end, 4, 100)];
  const [r] = queue(cards);
  const seen = { [r.reviewId]: [r.signature] };
  expect(queue(cards, { seen })[0].done).toBe(true);
  expect(queue([card(w.end, 5, 100)], { seen })[0].done).toBe(false);
});
it("keeps a review across searches and isolates campaigns with identical names, IDs and totals in other accounts", () => {
  const cards = [card(w.end, 4, 100), card(w.end, 4, 100, { connection_id: "other" })];
  const [r] = queue(cards, { filters: { ...filters, q: " Same " } });
  const seen = { [r.reviewId]: [r.signature] };
  const list = queue(cards, { seen });
  expect(list.find((row) => row.account === r.account).done).toBe(true);
  expect(list.find((row) => row.account !== r.account).done).toBe(false);
});
it("tracks the actual set of ads within each campaign, independent of order or the text used to find it", () => {
  const campaign = { id: "c", platform: "Meta Ads", connectionId: "a", brandId: "b", externalId: "111", status: {} };
  const ad = (id) => ({ id, campaign, kind: "ad", children: [], cards: [], externalId: id });
  const selection = (ids, q, seen = {}) => queue([card(w.end, 4, 100)], {
    scope: campaignScope(ids.map(ad), false),
    filters: { ...filters, tab: "ad", q },
    seen,
  })[0];
  const r = selection(["A", "B"], "creative");
  const seen = { [r.reviewId]: [r.signature] };
  expect(selection(["B", "A"], "", seen).done).toBe(true);
  expect(selection(["A", "C"], "creative", seen).done).toBe(false);
  expect(queue([card(w.end, 4, 100)], { seen })[0].done).toBe(false);
});
