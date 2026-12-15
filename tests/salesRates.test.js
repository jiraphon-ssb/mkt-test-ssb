import { describe, expect, it } from "vitest";
import { buildOverviewModel } from "../src/modules/marketing/ads/overviewModel.js";
import { buildCampaignsModel } from "../src/modules/marketing/campaigns/campaignsModel.js";
import { factsToDailyRows } from "../supabase/functions/_shared/salesFacts.js";
import { salesTargetsForScope, salesTrendValue } from "../src/modules/marketing/ads/salesOverview.js";

const day = "2026-09-10";
const month = "2026-09-01";
const ids = ["b_td", "b_jk", "b_ta", "b_jt"];
const brands = ids.map(id => ({ id, name: id }));
const facts = ids.map((brand_id, i) => ({
  brand_id, fact_date: day, source: i === 3 ? "tmk" : "crm",
  gross_revenue: [5000, 3000, 1200, 800][i], revenue_new: [3000, 2100, 500, 400][i],
  orders: 5, orders_new: 3, orders_split_known: i === 3 ? null : true,
}));
const goals = ids.map((brand_id, i) => ({
  brand_id, month, sales_target: [10000, 6000, 3000, 1000][i],
  sales_new_target: [6000, 4000, 1000, null][i], ad_budget: [600, 800, 250, 200][i],
  roas: [10, 5, 4, 5][i], pct_ads_new: [0.1, 0.2, 0.25, null][i],
}));
const cards = ids.map((brand_id, i) => ({
  id: brand_id, brand_id, track: "project", status: "measured", archived: true, campaign: brand_id,
  ad_platform: "Meta Ads", brief: { channels: ["Meta Ads"] }, fact_date: day,
  metrics: { spend: [300, 200, 100, 100][i], impressions: 500, leads: 10, measured_at: day + "T12:00:00Z" },
}));
const args = (basis, sales = facts, extras = {}) => ({
  data: { brands }, ads: { source: "meta_pilot", cards, sales, salesGoals: goals, ...extras },
  inBrandScope: () => true, brandFilter: "all", todayLocal: "2026-09-15",
  filters: { basis, period: "custom", from: day, to: day, channel: "all", compare: "previous" },
});
const trend = (basis, key, sales = facts) => salesTrendValue({
  key, basis, sales, brandIds: ids, from: day, to: day, requireComplete: true, spend: 700,
});
const item = (v, key) => v.overallPipeline.items.find(row => row.key === key);

describe("ฐานของ %Ads และ ROAS", () => {
  it("ข้อมูลขั้นขายขาดเพียงบางวัน ไม่หารค่าแอดทั้งช่วงด้วยจำนวนที่เหลือ", () => {
    const rows = [day, "2026-09-11"].map((fact_date, i) => ({
      ...facts[0], fact_date, qualified_leads: i ? null : 6, orders: i ? null : 5,
      deposits: i ? null : 3, inquiries: i ? 99 : 7, inquiry_filled: !i,
    }));
    const value = key => salesTrendValue({ sales:rows, key, brandIds:["b_td"], from:day, to:"2026-09-11", requireComplete:true, spend:600 });
    expect(value("revenue")).toBe(10000);
    expect(value("inquiry")).toBe(7);
    for (const key of ["leads","orders","deposits","cpl","cac"]) expect(value(key)).toBeNull();
  });
  it.each([
    ["total", 10000, [5000, 3000, 1200, 800]],
    ["new", 6000, [3000, 2100, 500, 400]],
    ["old", 4000, [2000, 900, 700, 400]],
  ])("ใช้ยอด %s เดียวกันทั้งภาพรวม รายแบรนด์ กราฟ และสรุปแคมเปญ", (basis, revenue, expected) => {
    const input = args(basis);
    const v = buildOverviewModel(input);
    expect(v.summary).toMatchObject({ revenue, roas: revenue / 700, pctAds: 700 / revenue, adsBase: 6400 });
    expect(v.summary.businessRates).toEqual({ roas: 6400 / 700, pctAds: 700 / 6400 });
    expect(v.goals.overall.business).toMatchObject({ basis: "mixed" });
    expect(v.goals.overall.business.pctAds).toBeCloseTo(1850 / 12000, 8);
    expect(v.goals.overall.business.roas).toBeCloseTo(12000 / 1850, 8);
    const campaign = buildCampaignsModel(input);
    for (const key of ["roas", "pctAds"]) {
      expect(v.goals.overall[key].target).toBeNull();
      expect(campaign.goalTargets[key]).toBeNull();
      expect(item(v, key).value).toBe(v.summary[key]);
      expect(trend(basis, key)).toBe(v.summary[key]);
      expect(campaign.salesSummary[key]).toBe(v.summary[key]);
    }
    ids.forEach((id, i) => {
      const row = v.brands.find(b => b.id === id);
      const spend = cards[i].metrics.spend;
      expect(row).toMatchObject({ revenue: expected[i], pctAds: spend / expected[i], roas: expected[i] / spend });
      const matches = id === "b_jt" ? basis === "total" : basis === "new";
      expect(v.goals.byBrand[id].roas.target).toBe(matches ? goals[i].roas : null);
      expect(v.goals.byBrand[id].pctAds.target).toBe(matches ? goals[i].pct_ads_new ?? 0.2 : null);
    });
  });

  it("เทียบเฉพาะกลุ่มที่ตรงเป้าและไม่เฉลี่ยเป้าถ่วงน้ำหนักที่ขาด", () => {
    const get = salesTargetsForScope(goals, month, "new");
    expect(get(ids.slice(0, 3)).pctAds).toBeCloseTo(1650 / 11000, 8);
    expect(get(ids.slice(0, 3)).business).toBeUndefined();
    expect(get(["b_jt"])).toMatchObject({ roas: null, pctAds: null, business: { basis: "total", pctAds: 0.2 } });
    expect(salesTargetsForScope(goals.slice(1), month, "total")(ids).business).toMatchObject({ roas: null, pctAds: null });
  });

  it("การกรองชื่อและช่องทางไม่ลดค่าแอดที่ใช้หารยอดขายเต็มแบรนด์", () => {
    const input = args("old");
    input.filters.q = "b_td";
    input.filters.channel = "Google Ads";
    expect(buildCampaignsModel(input).salesSummary).toMatchObject({ spend: 700, pctAds: 700 / 4000 });
    expect(buildOverviewModel(input).summary.pctAds).toBe(700 / 4000);
  });

  it("ฐานเก่าในช่วงก่อนใช้ยอดรวมลบยอดใหม่ของช่วงก่อนและค่าแอดชุดเดียวกัน", () => {
    const prior = "2026-09-09";
    const sales = [...facts, ...facts.map(row => ({ ...row, fact_date: prior, revenue_new: 100 }))];
    const priorCards = cards.map(row => ({ ...row, id: row.id + "-prev", fact_date: prior,
      metrics: { ...row.metrics, spend: 120, measured_at: prior + "T12:00:00Z" } }));
    const v = buildOverviewModel(args("old", sales, { cards: [...cards, ...priorCards] }));
    expect(item(v, "pctAds").before).toBe(480 / 9600);
    expect(item(v, "roas").before).toBe(9600 / 480);
    expect(v.pipelines.b_td.items.find(row => row.key === "pctAds").before).toBe(120 / 4900);
  });

  it.each([[1, 100], [0, -50]])("ยอด CRM ไม่ทราบประเภท (จำนวน %i ยอด %i) ไม่เข้าลูกค้าเก่า", (n, amount) => {
    const books = [[true, 600, 1], [false, 300, 1], [null, amount, n]].map(([is_new, amount, n]) =>
      ({ brand: "TD", day, kind: "book", amount, is_new, n }));
    const [td] = factsToDailyRows(books, { from: day, to: day, brands: ["TD"] });
    expect(td.orders_split_known).toBe(false);
    const sales = [td, ...facts.slice(1)];
    const total = buildOverviewModel(args("total", sales)).summary;
    expect(total.revenue).toBe(5900 + amount);
    expect(total.businessRates.pctAds).toBeNull();
    for (const basis of ["new", "old"]) {
      const v = buildOverviewModel(args(basis, sales));
      expect(v.summary).toMatchObject({ revenue: null, pctAds: null, roas: null, splitExcluded: ["b_td"] });
      expect(v.summary.partialTarget.revenue).toBeNull();
      expect(item(v, "pctAds").value).toBeNull();
      expect(trend(basis, "revenue", sales)).toBeNull();
      expect(trend(basis, "pctAds", sales)).toBeNull();
      expect(buildCampaignsModel(args(basis, sales)).salesSummary.revenue).toBeNull();
    }
  });

  it("แยกยอดขายเป็นศูนย์ ค่าแอดเป็นศูนย์ และข้อมูลไม่ครบ", () => {
    const noOld = facts.map(row => ({ ...row, revenue_new: row.gross_revenue }));
    expect(buildOverviewModel(args("old", noOld)).summary).toMatchObject({ revenue: 0, roas: 0, pctAds: null });
    const free = cards.map(row => ({ ...row, metrics: { ...row.metrics, spend: 0 } }));
    expect(buildOverviewModel(args("old", facts, { cards: free })).summary).toMatchObject({ spend: 0, roas: null, pctAds: 0 });
    for (const patch of [{ revenue_new: null }, { orders_split_known: null }]) {
      const partial = [{ ...facts[0], ...patch }, ...facts.slice(1)];
      expect(trend("old", "revenue", partial)).toBeNull();
      expect(trend("total", "revenue", partial)).toBe(10000);
    }
  });
});
