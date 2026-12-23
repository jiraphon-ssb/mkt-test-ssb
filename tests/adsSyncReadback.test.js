import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { apiClient } from "../src/foundation/data/apiClient.js";
import { factsToAdCards } from "../src/modules/marketing/ads/adsFacts.js";
import { fullPeriods, periodPair } from "../src/modules/marketing/campaigns/campaignInsights.js";
import { analyze, windowOf } from "../src/modules/marketing/optimize/optimizeAnalysis.js";

const local = vi.hoisted(() => ({ client: null }));
vi.mock("../src/foundation/data/supabaseClient.js", () => ({ supabase: null, requireSupabase: () => local.client }));
vi.mock("../src/modules/marketing/data/DataStore.js", () => ({ store: {} }));

const from = "2026-12-12", to = "2026-12-13";
const written = "2026-12-14T01:00:00.123456+00:00";
const held = { connection_id: "a", range_from: to, range_to: to, started_at: "2026-12-14T02:00:00Z" };
const run = { connection_id: "a", range_from: from, range_to: to, finished_at: written, lead_event: "lead" };
const facts = [from, to].flatMap((fact_date) => ["a", "b"].map((connection_id) => ({
  connection_id, fact_date, level: "ad", ad_id: "aa", campaign_id: "c", source_updated_at: written,
  spend: 100, leads: fact_date === from ? 10 : 20,
})));
const connections = ["a", "b"].map((id) => ({
  id, provider: "meta", brand_id: "brand", status: "connected", last_success_at: "2026-12-14T03:00:00Z",
}));

// Exercise the real query builder with a local fetch substitute. No credentials, network or writes.
function mockReports(respond) {
  const urls = [];
  local.client = createClient("https://mock.invalid", "fixture", {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      if (init.method !== "GET") throw new Error("Unexpected write");
      const parsed = new URL(url);
      urls.push(parsed);
      const data = respond(parsed.pathname.split("/").at(-1), parsed.searchParams);
      return data instanceof Response ? data : Response.json(data);
    } },
  });
  return urls;
}

it("preserves event metadata but withholds Optimize and comparisons only for a rejected account/day", async () => {
  const urls = mockReports((table, q) => {
    if (table === "ad_daily_facts") return +q.get("offset") ? [] : facts;
    if (q.get("status") === "eq.failed") {
      return +q.get("offset") ? [held] : Array(1000).fill({ ...held, connection_id: "unrelated" });
    }
    return [run, { ...run, connection_id: "b" }];
  });
  const rows = await apiClient.ads.facts({ from, to });
  const query = urls.find((u) => u.searchParams.get("status") === "eq.failed").searchParams;
  expect(query.get("error_code")).toBe("in.(SYNC_EMPTY_RESULT,SYNC_PARTIAL_RESULT)");
  expect(query.get("range_to")).toBe("gte." + from);
  expect(query.get("range_from")).toBe("lte." + to);
  const cards = factsToAdCards(rows, connections);
  expect(cards.every((c) => c.result_verified)).toBe(true);
  expect(cards.filter((r) => r.syncHeld).map((r) => [r.connection_id, r.fact_date])).toEqual([["a", to]]);
  const { rows: result } = analyze({
    cards, connections, w: windowOf("2026-12-14", 1), brands: [{ id: "brand" }],
  });
  expect(result.find((r) => r.account === "a")).toMatchObject({
    group: "limited", comparable: false, now: { spend: 100, results: 20 }, change: null,
  });
  expect(result.find((r) => r.account === "b")).toMatchObject({ comparable: true, change: -50 });
  const pair = periodPair({ cards: cards.filter((c) => c.connection_id === "a") }, fullPeriods("2026-12-14", null, 1));
  expect(pair.coverage.issue).toContain(to);
  expect(pair.pct).toMatchObject({ spend: null, leads: null, cpl: null });
});

it("reports the rejected range instead of claiming that its first day was missing", async () => {
  mockReports((table, q) => {
    if (+q.get("offset")) return [];
    if (table === "ad_daily_facts") return facts;
    return q.get("status") === "eq.failed" ? [{ ...held, range_from: from }] : [run];
  });
  const rows = await apiClient.ads.facts({ from, to });
  const issues = rows.filter((r) => r.connection_id === "a").map((r) => r.sync_issue);
  expect(issues).toEqual(Array(2).fill("ซิงก์ไม่ครบช่วง " + from + " ถึง " + to + " · แสดงยอดเดิม"));
});

it("releases a repaired day, but treats unavailable rejection history as unknown", async () => {
  for (const failed of [false, true]) {
    mockReports((table, q) => {
      if (table === "ad_daily_facts") return +q.get("offset") ? [] : facts;
      if (q.get("status") === "eq.failed") return failed ? Response.json({ message: "unavailable" }, { status: 403 })
        : [{ ...held, started_at: "2026-12-13T22:00:00Z" }];
      return [run];
    });
    const rows = await apiClient.ads.facts({ from, to });
    expect(rows).toHaveLength(4);
    expect(rows.every((f) => !!f.sync_issue === failed)).toBe(true);
  }
});

it("includes rejected runs for planning while event evidence still reads only successful runs", async () => {
  const urls = mockReports(() => []);
  await apiClient.ads.syncCoverage({ includeRejected: true });
  await apiClient.ads.syncCoverage();
  const [planning, events] = urls.map((url) => url.searchParams);
  expect(planning.get("or")).toContain("status.eq.failed,error_code.in.(SYNC_EMPTY_RESULT,SYNC_PARTIAL_RESULT)");
  expect(planning.get("select")).toContain("started_at");
  expect(events.get("status")).toBe("eq.success");
  expect(events.has("or")).toBe(false);
});

it("โหลดภาพพร้อมคีย์ครบเพื่อแยกหลาย creative ของ ad เดียวกัน", async () => {
  const urls = mockReports(() => []);
  await apiClient.ads.creativeMedia();
  expect(urls[0].searchParams.get("select").split(",")).toEqual(expect.arrayContaining([
    "connection_id", "external_ad_id", "external_creative_id", "media_assets",
  ]));
});

it("อ่านยอด 20 แบรนด์ เป้าหลายปีและชิ้นงานเกิน 20,000 แถวครบทุกหน้า", async () => {
  const counts = { business_daily_facts: 4000, ad_sales_goals: 720, ad_sales_goal_overrides: 1200, ad_creatives: 20003 };
  const urls = mockReports((table, q) => {
    const total = counts[table], offset = Number(q.get("offset"));
    const size = Math.max(0, Math.min(total - offset, Number(q.get("limit"))));
    return Response.json(Array.from({length: size}, (_, i) => ({ n: offset + i })), {
      headers: { "Content-Range": offset + "-" + (offset + size - 1) + "/" + total },
    });
  });
  const reports = await Promise.all([apiClient.ads.businessFacts({from,to,sources:["tmk","crm"]}),
    apiClient.ads.salesGoals(), apiClient.ads.goalOverrides(), apiClient.ads.creatives({media:false})]);
  for (const [i, total] of Object.values(counts).entries()) {
    expect(reports[i]).toHaveLength(total);
    expect(reports[i].every((r, j) => r.n === j)).toBe(true);
  }
  const sales = urls.filter((u) => u.pathname.endsWith("business_daily_facts"));
  const goalColumns = urls.find((u) => u.pathname.endsWith("ad_sales_goals")).searchParams.get("select").split(",");
  for (const key of ["sales", "leads", "deposits", "orders"]) {
    for (const group of ["new", "old"]) expect(goalColumns).toContain(key + "_" + group + "_target");
  }
  const creatives = urls.filter((u) => u.pathname.endsWith("ad_creatives"));
  expect(creatives).toHaveLength(21);
  expect(creatives.every((u) => u.searchParams.get("order") === "external_ad_id.asc,connection_id.asc,external_creative_id.asc")).toBe(true);
  expect(sales).toHaveLength(4);
  for (const { searchParams: q } of sales) {
    expect(q.get("select").split(",")).toEqual(expect.arrayContaining(["leads_new", "deposits_new", "orders_new"]));
    expect(q.get("order")).toBe("fact_date.desc,id.asc");
    expect(q.get("source")).toBe("in.(tmk,crm)");
    expect(q.getAll("fact_date")).toEqual(["gte." + from, "lte." + to]);
  }
});
