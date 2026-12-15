import { describe, expect, it } from "vitest";
import { buildOverviewModel } from "../src/modules/marketing/ads/overviewModel.js";
import { goalTargetsByBrand, plansFromSalesGoals, salesTrendValue } from "../src/modules/marketing/ads/salesOverview.js";
import { mergeGoals, mergedGoalRows } from "../src/modules/marketing/ads/goalOverrides.js";
import { adsCreativeRows, spendBasisNote, spendBasisTitle } from "../src/modules/marketing/adsOverview.js";
import { targetProgress } from "../src/modules/marketing/adsTargets.js";
import { evaluateCreativeRule } from "../src/modules/marketing/creatives/creativeRules.js";

const day = "2026-09-01";
const td = { id: "b_td", name: "TEAMDEE" };
const ta = { id: "b_ta", name: "TA" };
const pending = { id: "b_other", name: "Other" };
const fact = (brand_id, revenue = 5000, fact_date = day) => ({
  brand_id, fact_date, source: "crm", gross_revenue: revenue, revenue_new: revenue,
  qualified_leads: 10, leads_new: 7, inquiries: 50, inquiry_filled: true, orders: 2, orders_new: 2,
});
const card = (brand_id, ad_platform, spend, patch = {}) => ({
  id: brand_id + ad_platform, track: "project", brand_id, ad_platform, status: "measured", archived: true, campaign: "one",
  currency: "THB", fact_date: day, brief: { channels: [ad_platform] }, creative: "sample",
  metrics: { spend, leads: 10, clicks: 11, impressions: 500, measured_at: day + "T12:00:00Z" },
  ...patch,
});
const meta = card(td.id, "Meta Ads", 800, { result_verified: true, result_event: "messaging_conversation_started_7d", result_label: "แชท" });
const gpt = card(td.id, "ChatGPT Ads", 200, { result_verified: true, result_event: "conversions", result_label: "Conversions" });
const google = card(td.id, "Google Ads", 500);
const goal = (brand_id) => ({ brand_id, month: day, sales_target: 20000, sales_new_target: 10000, ad_budget: 3000,
  platform_budgets: { meta: 2000, google: 1000 }, pct_ads_new: 0.2, roas: 3, cpl: 100 });
const build = ({ brands = [td], cards = [meta, google, gpt], sales = [fact(td.id)], goals = brands.map((b) => goal(b.id)),
  channel = "all", to = day, brandFilter = "all", inBrandScope = () => true } = {}) => buildOverviewModel({
  data: { brands }, ads: { source: "meta_pilot", sales, cards, salesGoals: goals, mockFallback: false },
  brandFilter, inBrandScope, filters: { channel, basis: "new", period: "custom", from: day, to, compare: "previous" },
});
const item = (v, key) => v.overallPipeline.items.find((i) => i.key === key);

describe("Overview เทียบเป้ากับข้อมูลในขอบเขตเดียวกัน", () => {
  it("แยก ChatGPT Ads จากยอดขายและค่าแอดทุกช่องทางของแบรนด์", () => {
    const v = build({ channel: "ChatGPT Ads" });
    const b = v.brands[0];
    expect(b.channels.map((c) => c.key)).toEqual(["ChatGPT Ads"]);
    expect(b.selectedChannel).toMatchObject({ spend: 200, leads: 10, cpl: 20, label: "Conversions" });
    expect(v.summary.selectedChannel.spend).toBe(200);
    expect(b).toMatchObject({ spend: 1500, revenue: 5000, pctAds: 0.3, cpl: 150 });
    expect(b.roas).toBeCloseTo(5000 / 1500);
    expect(spendBasisNote(b)).toContain("ทุกช่องทาง");
    expect(spendBasisTitle(b)).toContain("ทุกช่องทาง");
    expect(item(v, "cpl").value).toBe(150);
    expect(item(v, "inquiries").sub).toContain("Meta 10");
  });
  it("ตัดแบรนด์ที่รอเชื่อมจากทั้งตัวเลขจริงและเปอร์เซ็นต์เทียบเพดาน", () => {
    const v = build({ brands: [td, ta, pending], cards: [card(td.id, "Meta Ads", 1500), card(ta.id, "Meta Ads", 700),
      card(pending.id, "Meta Ads", 600)], sales: [fact(td.id), fact(ta.id, 4000)] });
    expect(v.summary).toMatchObject({ spend: 2800, includedSpend: 2200, revenue: 9000, excludedWaiting: ["Other"] });
    expect(v.summary.pctAds).toBeCloseTo(2200 / 9000, 6);
    expect(item(v, "pctAds").value).toBeCloseTo(v.summary.pctAds, 6);
    expect(v.goals.overall.pctAds.pct).toBeCloseTo(1.222222, 5);
    expect(item(v, "roas").value).toBeCloseTo(9000 / 2200);
  });
  it.each(["b_td", "multi"])("ไม่มีข้อมูลนอกขอบเขต %s เข้ามาในผลรวม", (brandFilter) => {
    const v = build({ brands: [td, ta], cards: [meta, card(ta.id, "Meta Ads", 1000)], sales: [fact(td.id), fact(ta.id, 900000)],
      brandFilter, inBrandScope: (c) => brandFilter !== "multi" || c.brand_id === td.id });
    expect(v.funnelBrandIds).toEqual([td.id]);
    expect(v.summary.revenue).toBe(5000);
    expect(item(v, "roas").value).toBeCloseTo(5000 / 800);
    expect(item(v, "qualified").value).toBe(7);
    expect(Object.keys(v.pipelines)).toEqual([td.id]);
  });
  it("เลือกใหม่แต่ไม่มีข้อมูลแยก Lead ไม่ใช้ Lead รวมแทน", () => {
    const v = build({ sales: [{ ...fact(td.id), leads_new: null }] });
    expect(item(v, "qualified").value).toBeNull();
    expect(item(v, "cpl").value).toBe(150);
  });
  it("แบรนด์ที่เชื่อมแล้วขาดข้อมูล ห้ามตัดออกเพื่อเทียบเป้าบางส่วน", () => {
    const v = build({ brands: [td, ta], cards: [meta, card(ta.id, "Meta Ads", 1000)] });
    expect(v.summary).toMatchObject({ incomplete: true, revenue: null, revPct: null, pctAds: null, excludedNoData: ["TA"] });
    expect(v.brands.find((b) => b.id === td.id).revenue).toBe(5000);
    for (const key of ["roas", "pctAds", "cpl", "cac"]) expect(item(v, key).value).toBeNull();
    expect(v.goals.overall.roas.state).toBe("nodata");
  });
  it("ขาดวัน ซ้ำวัน ยอดว่าง หรือแหล่งผิด งดแสดงผลตอบแทนทั้งการ์ดและกราฟ", () => {
    const to = "2026-09-02";
    for (const sales of [[fact(td.id)], [fact(td.id), fact(td.id)], [fact(td.id), fact(td.id, null, to)],
      [fact(td.id), { ...fact(td.id, 30, to), source: "tmk" }]]) {
      const v = build({ sales, to });
      expect(v.summary.revenue).toBeNull();
      expect(v.brands[0].incomplete).toBe(true);
      expect(salesTrendValue({ sales, brandIds: [td.id], from: day, to, key: "roas", spend: 800, requireComplete: true })).toBeNull();
    }
    expect(build({ sales: [fact(td.id), fact(td.id, 0, to)], to }).summary.revenue).toBe(5000);
  });
  it("งบวางแผนครบสองช่องทางแม้มีค่าใช้จ่ายแค่ Meta", () => {
    const b = build({ cards: [meta] }).brands[0];
    expect(b.budget).toBe(3000);
    expect(spendBasisTitle(b)).toContain("ทุกช่องทาง");
    expect(spendBasisNote(b)).toContain("Meta Ads");
    expect(build({ cards: [meta], brands: [td, ta], sales: [fact(td.id), fact(ta.id)], goals: [goal(td.id)] }).summary.revTarget).toBeNull();
  });
  it("งดรวมต้นทุนต่างเหตุการณ์หรือสกุลเงิน และงดใช้กฎแชทกับคอนเวอร์ชัน", () => {
    for (const patch of [{ result_event: "lead_created" }, { result_verified: false }, { currency: "USD" }]) {
      const v = build({ channel: "ChatGPT Ads", cards: [gpt, { ...gpt, id: "second", ...patch }] });
      expect(v.summary.selectedChannel.cpl).toBeNull();
      if (patch.currency) expect(item(v, "roas").value).toBeNull();
    }
    const v = build({ cards: [gpt] });
    const [creative] = adsCreativeRows(v.scoped, v.range, [td]);
    expect(evaluateCreativeRule(creative, { metric: "cpl", value: 10, op: "lte" }).status).toBe("nodata");
  });
  it("ศูนย์ที่ตั้งเองไม่ถูกแทนด้วยค่าเก่าหรือหารเป็น Infinity", () => {
    const goals = mergedGoalRows(mergeGoals([goal(td.id)], [{ brand_id: td.id, month: day, sales_target: 0, inquiry_target: 0, ad_budget: 0, cpl: 0 }]));
    const plans = plansFromSalesGoals({ goals, month: day.slice(0, 7) });
    expect(plans.salesTargets[0].amount).toBe(0);
    expect(plans.adBudgets.find((b) => b.channel === "Meta Ads").amount).toBe(0);
    expect(goalTargetsByBrand(goals, day).get(td.id)).toMatchObject({ cpl: 0, inquiries: 0 });
    expect(targetProgress("inquiries", 4, 0).pct).toBeNull();
  });
  it("TMK คำนวณ ROAS เป้าใหม่จากงบ ยกเว้นมีผู้กำหนด ROAS เอง", () => {
    const tmk = { brand_id: "b_jt", month: day, goal_source: "tmk_month", sales_target: 10000, ad_budget: 2000, roas: 5 };
    const merged = (patch) => mergedGoalRows(mergeGoals([tmk], [{ brand_id: "b_jt", month: day, ad_budget: 4000, ...patch }]))[0];
    expect(merged({}).roas).toBe(2.5);
    expect(merged({ roas: 4 }).roas).toBe(4);
    expect(merged({ ad_budget: 0 }).roas).toBeNull();
  });
});
