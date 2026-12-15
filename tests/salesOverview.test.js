/* Overview ใช้ยอดจริงและเป้าจากระบบขาย (pure) — ค่าแอดยังเป็นของ Meta · ไม่มีข้อมูล = null พร้อมเหตุผล */
import { describe, it, expect } from "vitest";
import {
  cashSummary, goalTargetsByBrand, revenueOf, targetOf, combineGoalTargets, plansFromSalesGoals, salesFactsByBrand, applySalesToBrands, applySalesToSummary, salesPipeline, campaignSalesSummary, salesTrendValue,
} from "../src/modules/marketing/ads/salesOverview.js";

const goal = (brand_id, patch = {}) => ({ brand_id, month: "2026-09-01", version: 2, goal_source: "sale_goal", sales_target: 1000000, sales_new_target: 600000, ad_budget: 100000,
  platform_budgets: { meta: 80000, google: 20000 }, platform_pct: { meta: 80, google: 20 }, roas: 6, pct_ads_new: 0.16, cpl: 400, caps: { cpl: 420 }, cac: 5000,
  inquiry_target: 2000, leads_target: 300, deposits_target: 120, orders_target: 60, ...patch });
const legacy = (brand_id) => ({ brand_id, month: "2026-09-01", version: 0, goal_source: "sale_target", sales_target: 3300000, sales_new_target: 2000000, ad_budget: null, platform_budgets: {}, platform_pct: {}, roas: null, pct_ads_new: null, cpl: null, caps: {}, inquiry_target: 1173, leads_target: 344, deposits_target: 206, orders_target: 193 });

/* อาร์ต 9 ธ.ค. 69: แยกได้ ยอดรวม · ลูกค้าใหม่ · ลูกค้าเก่า — ลูกค้าเก่า = รวม − ใหม่ (revenue_new เป็นส่วนหนึ่งของ gross_revenue) */
describe("ฐานยอด ลูกค้าเก่า (old)", () => {
  it("revenueOf: รวม · ใหม่ · เก่า = รวม − ใหม่ · ไม่รู้ตัวใดตัวหนึ่ง = null", () => {
    const x = { revenue: 400000, revenueNew: 150000 };
    expect(revenueOf(x, "total")).toBe(400000);
    expect(revenueOf(x, "new")).toBe(150000);
    expect(revenueOf(x, "old")).toBe(250000);
    expect(revenueOf({ revenue: 2200, revenueNew: 2400 }, "old")).toBe(-200);
    expect(revenueOf({ revenue: 400000, revenueNew: null }, "old")).toBeNull();
    expect(revenueOf(null, "old")).toBeNull();
  });
  it("targetOf: เป้าเก่า = เป้ารวม − เป้าลูกค้าใหม่ · ไม่มีเป้าใหม่ = ไม่มีเป้าเก่า", () => {
    expect(targetOf(goal("b_td"), "old")).toBe(400000);
    expect(targetOf(goal("b_td"), "new")).toBe(600000);
    expect(targetOf(goal("b_td"), "total")).toBe(1000000);
    expect(targetOf(goal("b_td", { sales_new_target: null }), "old")).toBeNull();
    expect(targetOf(goal("b_td", { sales_new_target: 1000000 }), "old")).toBeNull();
  });
  it("ทุกจุดที่เลือกฐานได้ ใช้ลูกค้าเก่าได้", () => {
    expect(plansFromSalesGoals({ goals: [goal("b_td")], month: "2026-09", basis: "old" }).salesTargets[0].amount).toBe(400000);
    const sales = [{ brand_id: "b_td", fact_date: "2026-09-01", gross_revenue: 50000, revenue_new: 20000 }];
    expect(salesTrendValue({ sales, key: "revenue", brandIds: ["b_td"], basis: "old", from: "2026-09-01", to: "2026-09-01" })).toBe(30000);
  });
});

describe("goalTargetsByBrand — เป้าระบบขาย → เป้าที่เส้นเทียบเป้าใช้", () => {
  it("หน้าเป้าหมายแบบใหม่: ROAS · %Ads ต่อยอดใหม่ · CPL ใช้เพดานก่อน · จำนวน funnel", () => {
    expect(goalTargetsByBrand([goal("b_td")], "2026-09-01").get("b_td")).toEqual({ roas: 6, pctAds: 0.16, cpl: 420, inquiries: 2000, qualified: 300, deposits: 120, closed: 60 });
  });
  it("เป้าแบบเก่า: อัตราส่วนยังไม่ตั้ง (null) · จำนวนมีครบ · เดือนอื่นไม่เอา", () => {
    expect(goalTargetsByBrand([legacy("b_ta")], "2026-09-01").get("b_ta")).toEqual({ roas: null, pctAds: null, cpl: null, inquiries: 1173, qualified: 344, deposits: 206, closed: 193 });
    expect(goalTargetsByBrand([legacy("b_ta")], "2026-08-01").has("b_ta")).toBe(false);
  });
});

describe("combineGoalTargets — เป้าภาพรวม", () => {
  it("จำนวนรวมกัน · อัตราส่วนถ่วงน้ำหนัก · แบรนด์ไหนไม่มี = ภาพรวมตัวนั้น null", () => {
    const a = { roas: 6, pctAds: 0.1, cpl: 400, inquiries: 1000, qualified: 100, deposits: 50, closed: 20 };
    const b = { roas: 4, pctAds: 0.2, cpl: 200, inquiries: 3000, qualified: 300, deposits: 150, closed: 60 };
    const out = combineGoalTargets([{ targets: a, weights: { budget: 100, revenue: 100, inquiries: 1000 } }, { targets: b, weights: { budget: 300, revenue: 300, inquiries: 3000 } }]);
    expect(out).toMatchObject({ inquiries: 4000, qualified: 400, deposits: 200, closed: 80 });
    expect(out.roas).toBeCloseTo(4.5); expect(out.pctAds).toBeCloseTo(0.175); expect(out.cpl).toBeCloseTo(250);
    expect(combineGoalTargets([{ targets: a, weights: {} }, { targets: { ...b, roas: null }, weights: {} }]).roas).toBe(null);
    expect(combineGoalTargets([])).toMatchObject({ roas: null, inquiries: null });
  });
  /* JUNTAKARN ยังไม่มีแถวใน ad_sales_goals — ถ้านับเป็นตัวถ่วง เป้ารวมทั้งกระดานจะกลายเป็น "ยังไม่ตั้งเป้า"
     (เจอ 18 ก.ย. 69 ตอนเปิด JK เป็นแหล่งจริง) */
  it("แบรนด์ที่ยังไม่ตั้งเป้าเลย ไม่ทำให้เป้ารวมหาย · แบรนด์ที่ตั้งแล้วแต่ขาดบางตัว ตัวนั้นยัง null", () => {
    const set = { inquiries: 1000, qualified: 300, deposits: 100, closed: 50, roas: 6, pctAds: 0.12, cpl: 400 };
    const out = combineGoalTargets([{ targets: set, weights: { budget: 100, revenue: 100, inquiries: 1000 } }, { targets: {}, weights: {} }]);
    expect(out).toMatchObject({ inquiries: 1000, qualified: 300, closed: 50, roas: 6 });
    const partial = combineGoalTargets([{ targets: set, weights: {} }, { targets: { ...set, roas: null }, weights: {} }]);
    expect(partial.roas).toBe(null);
    expect(partial.inquiries).toBe(2000);
  });
});

describe("plansFromSalesGoals — งบจริงจากเป้า (ไม่หารเฉลี่ย) · เป้ายอดตามฐานที่เลือก", () => {
  it("งบแพลตฟอร์ม = งบที่ตั้งในเป้า (fixture มีทั้ง meta และ google) · เป้ายอดรวม/ยอดใหม่ตามฐาน", () => {
    const total = plansFromSalesGoals({ goals: [goal("b_td")], month: "2026-09", basis: "total" });
    expect(total.adBudgets).toEqual([
      { brand_id: "b_td", channel: "Meta Ads", month: "2026-09", amount: 80000 },
      { brand_id: "b_td", channel: "Google Ads", month: "2026-09", amount: 20000 },
    ]);
    expect(total.salesTargets).toEqual([{ brand_id: "b_td", month: "2026-09", amount: 1000000 }]);
    expect(plansFromSalesGoals({ goals: [goal("b_td")], month: "2026-09", basis: "new" }).salesTargets[0].amount).toBe(600000);
  });
  it("ไม่มีงบรายแพลตฟอร์ม แต่มีงบรวม + % = คิดจาก % · ไม่มีทั้งคู่ = ไม่มีงบ (ยังไม่ตั้งเป้า)", () => {
    expect(plansFromSalesGoals({ goals: [goal("b_td", { platform_budgets: {} })], month: "2026-09" }).adBudgets[0].amount).toBe(80000);
    expect(plansFromSalesGoals({ goals: [legacy("b_ta")], month: "2026-09" }).adBudgets).toEqual([]);
  });
});

const fact = (brand_id, fact_date, patch = {}) => ({ brand_id, fact_date, inquiries: 0, inquiry_filled: false, qualified_leads: 0, leads_new: 0, deposits: 0, orders: 0, orders_new: 0, gross_revenue: 0, revenue_new: 0, cash_received: 0, ...patch });

describe("salesFactsByBrand", () => {
  it("รวมเฉพาะวันในช่วง · นับวันที่ทีมกรอกคนทัก · ไม่มีแถวของแบรนด์ = ไม่มีคีย์ (ไม่ใช่ 0)", () => {
    const out = salesFactsByBrand([
      fact("b_td", "2026-09-01", { gross_revenue: 1000, revenue_new: 600, orders: 2, orders_new: 1, qualified_leads: 10, inquiries: 50, inquiry_filled: true, deposits: 3 }),
      fact("b_td", "2026-09-02", { gross_revenue: 500, orders: 1, qualified_leads: 5 }),
      fact("b_td", "2026-08-31", { gross_revenue: 99999 }),
    ], { from: "2026-09-01", to: "2026-09-02" });
    expect(out.get("b_td")).toMatchObject({ revenue: 1500, revenueNew: 600, orders: 3, ordersNew: 1, leads: 15, inquiries: 50, inquiryFilledDays: 1, days: 2, deposits: 3 });
    expect(out.has("b_ta")).toBe(false);
  });
  it("วันนี้ที่ทีมยังไม่กรอก ไม่นับเป็นวันในตัวหาร (ทีมกรอก 45/48 ไม่ใช่ 45/51) · กรอกแล้วนับตามปกติ", () => {
    const rows = [fact("b_td", "2026-09-16", { inquiry_filled: true }), fact("b_td", "2026-09-17", { inquiry_filled: false })];
    expect(salesFactsByBrand(rows, { from: "2026-09-16", to: "2026-09-17", today: "2026-09-17" }).get("b_td")).toMatchObject({ inquiryFilledDays: 1, days: 1 });
    const filledToday = [fact("b_td", "2026-09-17", { inquiry_filled: true })];
    expect(salesFactsByBrand(filledToday, { from: "2026-09-17", to: "2026-09-17", today: "2026-09-17" }).get("b_td")).toMatchObject({ inquiryFilledDays: 1, days: 1 });
  });
});

describe("applySalesToBrands — ทับตัวเลขระดับแบรนด์ด้วยยอดจริง", () => {
  const row = (id, patch = {}) => ({ id, name: id, spend: 10000, revenue: 55555, revTarget: 1000000, pace: { expected: 0.5 }, channels: [], ...patch });
  const sales = new Map([["b_td", { revenue: 400000, revenueNew: 200000, orders: 20, ordersNew: 10, leads: 50 }]]);
  const prev = new Map([["b_td", { revenue: 320000, revenueNew: 100000 }]]);
  it("ฐานรวมใช้ยอดรวมทั้ง ROAS และ %Ads แยกเกณฑ์ธุรกิจจากค่าหลัก", () => {
    const [td] = applySalesToBrands([row("b_td")], { sales, prevSales: prev, basis: "total", sourceBrandIds: ["b_td"] });
    expect(td).toMatchObject({ salesSource: "sales", revenue: 400000, prevRevenue: 320000, revPct: 0.4, roas: 40, roasNew: 20, pctAds: 0.025, businessRates: { roas: 20, pctAds: 0.05 }, cpl: 200, cac: 1000 });
    expect(td.revChangePct).toBeCloseTo(25);
    expect(td.revPace.expectedToDate).toBe(500000);
  });
  it("ฐานยอดใหม่ = ใช้ยอดลูกค้าใหม่เป็นยอดหลัก", () => {
    const [td] = applySalesToBrands([row("b_td")], { sales, prevSales: prev, basis: "new", sourceBrandIds: ["b_td"] });
    expect(td).toMatchObject({ revenue: 200000, prevRevenue: 100000, roas: 20 });
  });
  it("แบรนด์ที่ยังไม่มีแหล่ง = waiting · มีแหล่งแต่ไม่มีข้อมูลช่วงนี้ = none · ยอด Meta attribute ไม่หลงเหลือ", () => {
    const [jk, ta] = applySalesToBrands([row("b_jt"), row("b_ta")], { sales, prevSales: prev, basis: "total", sourceBrandIds: ["b_td", "b_ta"] });
    expect(jk).toMatchObject({ salesSource: "waiting", revenue: null, roas: null, pctAds: null, revPct: null });
    expect(ta).toMatchObject({ salesSource: "none", revenue: null });
  });
});

describe("applySalesToSummary — ภาพรวมรวมเฉพาะแบรนด์ที่มีข้อมูล และบอกว่าไม่รวมใคร", () => {
  it("เป้าเทียบยอดเฉพาะแบรนด์ที่เชื่อม งบเทียบทุกแบรนด์จึงต้องครบ", () => {
    const rows = [
      { id: "b_td", name: "TEAMDEE", salesSource: "sales", revenue: 400000, prevRevenue: 300000, revTarget: 1000000, spend: 10000, budget: 80000 },
      { id: "b_jt", name: "JUNTAKARN", salesSource: "waiting", revenue: null, prevRevenue: null, revTarget: null, spend: 5000, budget: null },
    ];
    const out = applySalesToSummary({ spend: 15000, revenue: null, revTarget: null, budget: null }, rows, "2026-09-15");
    expect(out).toMatchObject({ revenue: 400000, revTarget: 1000000, budget: null, spend: 15000, excluded: ["JUNTAKARN"] });
    expect(out.revPct).toBe(0.4);
    expect(out.revPace.expectedSpend).toBe(500000);
    // กล่องงบ Meta: ค่าแอดทุกแบรนด์ (อาร์ตยืนยัน 17 ก.ย.) · งบคงเหลือ/เฉลี่ย/คาดใช้ คิดจากยอดเดียวกับตัวเลขหัวกล่อง
    expect(out.budgetSpend).toBeUndefined();
    expect(out.pace.remaining).toBeNull();
    expect(out.budgetExcluded).toEqual(["JUNTAKARN"]);
  });

  it("%Ads ภาพรวมใช้ยอดที่เลือกและไม่นับค่าแอดแบรนด์รอเชื่อม", () => {
    const rows = [
      { id: "b_td", name: "TEAMDEE", salesSource: "sales", revenue: 400000, revenueNew: 100000, spend: 10000 },
      { id: "b_jt", name: "JUNTAKARN", salesSource: "waiting", revenue: null, revenueNew: null, spend: 5000 },
    ];
    expect(applySalesToSummary({ spend: 15000 }, rows, "2026-09-15").pctAds).toBeCloseTo(0.025, 6);
  });

  it("ยังตั้งเป้าและงบไม่ครบ งดเทียบยอดกับแผนเฉพาะบางแบรนด์", () => {
    const rows = [
      { id: "b_td", name: "TEAMDEE", salesSource: "sales", revenue: 400000, prevRevenue: 300000, revTarget: 1000000, spend: 10000, budget: 80000 },
      { id: "b_jt", name: "JUNTAKARN", salesSource: "sales", revenue: 120000, prevRevenue: null, revTarget: null, spend: 5000, budget: null },
    ];
    const out = applySalesToSummary({ spend: 15000 }, rows, "2026-09-15");
    expect(out).toMatchObject({ revenue: 520000, revTarget: null, budget: null, targetExcluded: ["JUNTAKARN"], budgetExcluded: ["JUNTAKARN"] });
    expect(out.prevRevenue).toBe(null);
    expect(out.revChangePct).toBe(null);
    expect(out.excluded).toEqual([]);
  });

  it("แยกเหตุผลที่ไม่รวม: รอเชื่อมแหล่ง กับ ช่วงนี้ไม่มีข้อมูล (กันข้อความ 'รอเชื่อม' ผิดตอนข้อมูลยังโหลดไม่เสร็จ)", () => {
    const rows = [
      { id: "b_td", name: "TEAMDEE", salesSource: "none", revenue: null, spend: 0 },
      { id: "b_jt", name: "JUNTAKARN", salesSource: "waiting", revenue: null, spend: 0 },
    ];
    const out = applySalesToSummary({}, rows, "2026-09-15");
    expect(out).toMatchObject({ revenue: null, excludedWaiting: ["JUNTAKARN"], excludedNoData: ["TEAMDEE"] });
  });
});

describe("salesPipeline — funnel จริง + คนทักคู่กัน + เหตุผลเมื่อไม่มีข้อมูล", () => {
  const sales = { inquiries: 400, inquiryFilledDays: 5, days: 7, leads: 60, deposits: 20, orders: 10, revenue: 300000, revenueNew: 150000, ordersNew: 5 };
  it("คนทักกรอก 5/7 วัน แสดงยอดจริงและตัดขั้นนี้ออกจากการเทียบคอขวด", () => {
    const p = salesPipeline({ sales, metaInquiries: 520, spend: 30000, basis: "total", depositsSince: "2026-09-01", from: "2026-09-10" });
    const byKey = Object.fromEntries(p.items.map((it) => [it.key, it]));
    expect(byKey.inquiries).toMatchObject({ value: 400, label: "คนทัก (ทีมกรอก)" });
    expect(byKey.inquiries.sub).toContain("จากแอด Meta 520");
    expect(byKey.inquiries.sub).toContain("ทีมกรอก 5/7 วัน");
    expect(byKey.qualified).toMatchObject({ value: 60, conv: null });
    expect(byKey.deposits.conv).toBeCloseTo(1 / 3);
    expect(byKey.closed).toMatchObject({ value: 10, conv: 0.5 });
    expect(p.worstKey).toBe("deposits");
    expect(byKey.roas.value).toBe(10);
    expect(byKey.pctAds.value).toBeCloseTo(0.1);
    expect(byKey.cpl.value).toBe(500);
    expect(p.estimated).toBe(false);
  });
  it("เมื่อคนทักครบ 7/7 วัน คิดอัตราแปลงได้ครบทั้ง 3 ช่วง", () => {
    const p = salesPipeline({ sales:{...sales,inquiryFilledDays:7}, depositsSince:"2026-09-01", from:"2026-09-10" });
    expect(p.items.slice(1,4).map(it=>it.conv)).toEqual([0.15, 1 / 3, 0.5]);
    expect(p.worstKey).toBe("qualified");
  });
  it("ทีมไม่กรอกคนทักเลย = null + ทีมยังไม่กรอก (ไม่ใช่ 0) · อัตราแปลงลีดคิดไม่ได้", () => {
    const p = salesPipeline({ sales: { ...sales, inquiries: 0, inquiryFilledDays: 0 }, metaInquiries: 520, spend: 30000, depositsSince: "2026-09-01", from: "2026-09-10" });
    const inq = p.items.find((it) => it.key === "inquiries");
    expect(inq.value).toBe(null);
    expect(inq.sub).toContain("ทีมยังไม่กรอก");
    expect(p.items.find((it) => it.key === "qualified").conv).toBe(null);
  });
  it("ช่วงก่อนวันแรกที่มีข้อมูลได้ออเดอร์ = null + ยังไม่มีข้อมูล", () => {
    const p = salesPipeline({ sales, metaInquiries: 520, spend: 30000, depositsSince: "2026-09-01", from: "2026-08-01", to: "2026-08-31" });
    const dep = p.items.find((it) => it.key === "deposits");
    expect(dep.value).toBe(null);
    expect(dep.sub).toContain("ยังไม่มีข้อมูล");
  });
  it("ไม่มียอดขายเลย (แบรนด์รอเชื่อม) = ทุกขั้น null พร้อมเหตุผล", () => {
    const p = salesPipeline({ sales: null, metaInquiries: 100, spend: 5000, waiting: true });
    expect(p.items.filter((it) => ["qualified", "deposits", "closed", "roas"].includes(it.key)).every((it) => it.value === null)).toBe(true);
    expect(p.items.find((it) => it.key === "qualified").sub).toContain("รอเชื่อมแหล่งข้อมูล");
  });
});

describe("campaignSalesSummary — แถบยอดจริงบนหน้าแคมเปญ", () => {
  const sales = [
    { brand_id: "b_td", fact_date: "2026-09-01", gross_revenue: 60000, revenue_new: 40000, orders: 3 },
    { brand_id: "b_ta", fact_date: "2026-09-02", gross_revenue: 20000, revenue_new: 20000, orders: 1 },
    { brand_id: "b_td", fact_date: "2026-08-31", gross_revenue: 999999, revenue_new: 0, orders: 9 },
  ];
  const spendByBrand = { b_td: 10000, b_ta: 5000, b_jt: 7000 };
  const names = { b_td: "TEAMDEE", b_ta: "t around", b_jt: "JUNTAKARN" };

  it("รวมเฉพาะแบรนด์ที่มียอด · ROAS/%Ads หารค่าแอดของแบรนด์นั้นเท่านั้น · บอกแบรนด์ที่ไม่รวม", () => {
    const out = campaignSalesSummary({ sales, brandIds: ["b_td", "b_ta", "b_jt"], spendByBrand, names, from: "2026-09-01", to: "2026-09-17", sourceBrandIds: ["b_td", "b_ta", "b_jk"] });
    expect(out).toMatchObject({ revenue: 80000, revenueNew: 60000, orders: 4, spend: 15000, excludedWaiting: ["JUNTAKARN"], excludedNoData: [] });
    expect(out.roas).toBeCloseTo(80000 / 15000);
    expect(out.pctAds).toBeCloseTo(15000 / 80000);
  });

  it("basis new = การ์ดใช้ยอดลูกค้าใหม่ · ROAS คิดจากยอดใหม่ (ปุ่มยอดใหม่/ยอดรวมในหน้าแคมเปญต้องมีผล)", () => {
    const out = campaignSalesSummary({ sales, brandIds: ["b_td", "b_ta", "b_jt"], spendByBrand, names, from: "2026-09-01", to: "2026-09-17", sourceBrandIds: ["b_td", "b_ta", "b_jk"], basis: "new" });
    expect(out).toMatchObject({ basis: "new", revenue: 60000, revenueTotal: 80000, revenueNew: 60000 });
    expect(out.roas).toBeCloseTo(60000 / 15000);
    expect(out.pctAds).toBeCloseTo(15000 / 60000);
  });

  it("แบรนด์ที่เลือกยังไม่มีแหล่ง = revenue null + waiting (ไม่ขึ้น ฿0)", () => {
    const out = campaignSalesSummary({ sales, brandIds: ["b_jt"], spendByBrand, names, from: "2026-09-01", to: "2026-09-17", sourceBrandIds: ["b_td", "b_ta", "b_jk"] });
    expect(out).toMatchObject({ revenue: null, roas: null, pctAds: null, excludedWaiting: ["JUNTAKARN"] });
  });

  it("มีแหล่งแต่ช่วงนี้ไม่มีแถว = excludedNoData", () => {
    const out = campaignSalesSummary({ sales, brandIds: ["b_jk"], spendByBrand, names: { b_jk: "JK Design" }, from: "2026-09-01", to: "2026-09-17", sourceBrandIds: ["b_td", "b_ta", "b_jk"] });
    expect(out).toMatchObject({ revenue: null, excludedNoData: ["JK Design"] });
  });
});

describe("salesTrendValue — กราฟแนวโน้มใช้ตัวเลขชุดเดียวกับด้านบน (ระบบขาย)", () => {
  const sales = [
    { brand_id: "b_td", fact_date: "2026-09-01", gross_revenue: 50000, revenue_new: 20000, inquiries: 30, inquiry_filled: true, qualified_leads: 10 },
    { brand_id: "b_ta", fact_date: "2026-09-01", gross_revenue: 10000, revenue_new: 10000, inquiries: 0, inquiry_filled: false, qualified_leads: 5 },
    { brand_id: "b_td", fact_date: "2026-09-02", gross_revenue: 0, revenue_new: 0, inquiries: 0, inquiry_filled: false, qualified_leads: 0 },
  ];
  const day1 = { from: "2026-09-01", to: "2026-09-01" };
  const both = ["b_td", "b_ta"];

  it("ยอดขาย: รวมแบรนด์ที่มีแหล่ง · ยอดใหม่ใช้ revenue_new", () => {
    expect(salesTrendValue({ sales, key: "revenue", brandIds: both, ...day1 })).toBe(60000);
    expect(salesTrendValue({ sales, key: "revenue", brandIds: both, basis: "new", ...day1 })).toBe(30000);
  });

  it("ROAS = ยอดขาย ÷ ค่าแอด · CPL = ค่าแอด ÷ Lead ในระบบขาย · ค่าแอด 0 = null", () => {
    expect(salesTrendValue({ sales, key: "roas", brandIds: both, spend: 6000, ...day1 })).toBe(10);
    expect(salesTrendValue({ sales, key: "cpl", brandIds: both, spend: 6000, ...day1 })).toBe(400);
    expect(salesTrendValue({ sales, key: "roas", brandIds: both, spend: 0, ...day1 })).toBeNull();
  });

  it("คนทัก: นับเฉพาะแบรนด์/วันที่ทีมกรอก · ไม่มีใครกรอก = null ไม่ใช่ 0", () => {
    expect(salesTrendValue({ sales, key: "inquiry", brandIds: both, ...day1 })).toBe(30);
    expect(salesTrendValue({ sales, key: "inquiry", brandIds: ["b_td"], from: "2026-09-02", to: "2026-09-02" })).toBeNull();
  });

  it("วันที่ยังไม่มีแถว (เช่น วันนี้ยังไม่ sync) หรือไม่มีแบรนด์ที่มีแหล่ง = null", () => {
    expect(salesTrendValue({ sales, key: "revenue", brandIds: both, from: "2026-09-03", to: "2026-09-03" })).toBeNull();
    expect(salesTrendValue({ sales, key: "revenue", brandIds: [], ...day1 })).toBeNull();
  });

  it("Lead · ยืนยันออเดอร์ = จำนวนในระบบขาย · CAC ต่อออเดอร์ลูกค้าใหม่ · %Ads ตามฐาน", () => {
    const rows = [
      { brand_id: "b_td", fact_date: "2026-09-01", gross_revenue: 50000, revenue_new: 20000, qualified_leads: 10, orders: 3, orders_new: 2, deposits: 4 },
      { brand_id: "b_ta", fact_date: "2026-09-01", gross_revenue: 10000, revenue_new: 10000, qualified_leads: 5, orders: 1, orders_new: 1, deposits: 0 },
    ];
    expect(salesTrendValue({ sales: rows, key: "leads", brandIds: both, ...day1 })).toBe(15);
    expect(salesTrendValue({ sales: rows, key: "orders", brandIds: both, ...day1 })).toBe(4);
    expect(salesTrendValue({ sales: rows, key: "cac", brandIds: both, spend: 6000, ...day1 })).toBe(2000);
    expect(salesTrendValue({ sales: rows, key: "pctAds", brandIds: both, spend: 6000, ...day1 })).toBe(0.1);
    expect(salesTrendValue({ sales: rows, key: "pctAds", brandIds: both, spend: 6000, basis: "new", ...day1 })).toBe(0.2);
    expect(salesTrendValue({ sales: rows, key: "cac", brandIds: both, spend: null, ...day1 })).toBeNull();
  });

  it("ได้ออเดอร์: ก่อนวันแรกที่ระบบขายมีข้อมูล = null ไม่ใช่ 0 · ภาพรวมต้องครบทุกแบรนด์ถึงจะนับ", () => {
    const rows = [
      { brand_id: "b_td", fact_date: "2026-08-31", deposits: 0 },
      { brand_id: "b_td", fact_date: "2026-09-01", deposits: 4 },
      { brand_id: "b_ta", fact_date: "2026-09-01", deposits: 0 },
      { brand_id: "b_ta", fact_date: "2026-09-02", deposits: 2 },
    ];
    expect(salesTrendValue({ sales: rows, key: "deposits", brandIds: ["b_td"], from: "2026-08-31", to: "2026-08-31" })).toBeNull();
    expect(salesTrendValue({ sales: rows, key: "deposits", brandIds: ["b_td"], from: "2026-08-31", to: "2026-09-01" })).toBe(4);
    expect(salesTrendValue({ sales: rows, key: "deposits", brandIds: both, ...day1 })).toBeNull();
    expect(salesTrendValue({ sales: rows, key: "deposits", brandIds: both, from: "2026-09-01", to: "2026-09-02" })).toBe(6);
  });

  it("key ที่ไม่ใช่ของระบบขาย = undefined (ให้กราฟใช้ของ Meta ต่อ)", () => {
    expect(salesTrendValue({ sales, key: "ctr", brandIds: both, ...day1 })).toBeUndefined();
  });
});

describe("Lead ก่อน 1 ก.ย. — ย้ายจาก sheet เข้าระบบขายทีหลัง เทียบกับหลังจากนั้นไม่ได้", () => {
  const rows = [
    { brand_id: "b_td", fact_date: "2026-08-31", qualified_leads: 180, orders: 5, gross_revenue: 1000 },
    { brand_id: "b_td", fact_date: "2026-09-01", qualified_leads: 20, orders: 3, gross_revenue: 900 },
  ];
  it("ช่วงที่มีวันก่อน 1 ก.ย. = Lead ไม่รู้ (null) · ตัวอื่นยังรวมปกติ · ช่วงหลัง 1 ก.ย. ปกติ", () => {
    const aug = salesFactsByBrand(rows, { from: "2026-08-31", to: "2026-09-01" }).get("b_td");
    expect(aug).toMatchObject({ leads: null, orders: 8, revenue: 1900 });
    expect(salesFactsByBrand(rows, { from: "2026-09-01", to: "2026-09-01" }).get("b_td").leads).toBe(20);
  });
  it("funnel: Lead และ CPL ช่วงก่อนหน้า = เทียบไม่ได้ · ช่วงที่เลือกเป็นเดือนก่อน บอกว่ามีข้อมูลตั้งแต่ 1 ก.ย.", () => {
    const sep = salesFactsByBrand(rows, { from: "2026-09-01", to: "2026-09-01" }).get("b_td");
    const aug = salesFactsByBrand(rows, { from: "2026-08-31", to: "2026-08-31" }).get("b_td");
    const items = salesPipeline({ sales: sep, prevSales: aug, spend: 1000, prevSpend: 900 }).items;
    expect(items.find((i) => i.key === "qualified")).toMatchObject({ value: 20, before: null });
    expect(items.find((i) => i.key === "cpl")).toMatchObject({ value: 50, before: null });
    const past = salesPipeline({ sales: aug, spend: 900 }).items.find((i) => i.key === "qualified");
    expect(past).toMatchObject({ value: null, sub: "มีข้อมูลตั้งแต่ 1 ก.ย. (ก่อนหน้านั้นกรอกใน sheet)" });
  });
  it("กราฟแนวโน้ม: วันก่อน 1 ก.ย. Lead/CPL = null (ไม่ขึ้นยอดพุ่ง 180 ของวันที่ย้ายข้อมูล)", () => {
    const day = { from: "2026-08-31", to: "2026-08-31" };
    expect(salesTrendValue({ sales: rows, key: "leads", brandIds: ["b_td"], ...day })).toBeNull();
    expect(salesTrendValue({ sales: rows, key: "cpl", brandIds: ["b_td"], spend: 500, ...day })).toBeNull();
    expect(salesTrendValue({ sales: rows, key: "orders", brandIds: ["b_td"], ...day })).toBe(5);
  });
});

/* 26 ก.ย. (สเปก overview-cash): เงินเข้า · มัดจำ · ยกเลิก/คืนเงิน — ระบบ TMK ไม่มีเงินเข้า/มัดจำ (ส่งมาเป็น 0) */
describe("salesFactsByBrand — เงินจริง", () => {
  const row = (brand_id, source, patch) => ({ brand_id, source, fact_date: "2026-09-10", gross_revenue: 0, cash_received: 0, deposits: 0, deposit_value: 0, cancelled: 0, cancelled_value: 0, refunds: 0, ...patch });
  it("รวมมูลค่ายกเลิก/คืนเงิน · cashTracked เฉพาะแบรนด์ที่มีแถวจากระบบที่ไม่ใช่ TMK", () => {
    const out = salesFactsByBrand([
      row("b_td", "crm", { cash_received: 1000, cancelled: 1, cancelled_value: 50, refunds: 20 }),
      row("b_jt", "tmk", { gross_revenue: 500, cancelled: 2, cancelled_value: 588 }),
    ], { from: "2026-09-01", to: "2026-09-30" });
    expect(out.get("b_td")).toMatchObject({ cash: 1000, cancelled: 1, cancelledValue: 50, refunds: 20, cashTracked: true });
    expect(out.get("b_jt")).toMatchObject({ cancelled: 2, cancelledValue: 588, cashTracked: false });
  });
});

describe("cashSummary — กล่องเงินจริง", () => {
  const sales = new Map([
    ["b_td", { revenue: 2019076.88, cash: 2461202.88, deposits: 246, depositValue: 2112626.88, cancelled: 2, cancelledValue: 0, refunds: 0, cashTracked: true }],
    ["b_jk", { revenue: 1131214, cash: 848244, deposits: 130, depositValue: 1140104, cancelled: 1, cancelledValue: 0, refunds: 0, cashTracked: true }],
    ["b_jt", { revenue: 210126, cash: 0, deposits: 0, depositValue: 0, cancelled: 2, cancelledValue: 588, refunds: 0, cashTracked: false }],
  ]);
  const brands = [{ id: "b_td", name: "TEAMDEE", spend: 200000 }, { id: "b_jk", name: "JK Design", spend: 120093.86 }, { id: "b_jt", name: "JUNTAKARN", spend: 30000 }];
  const out = cashSummary({ sales, brands });

  it("รายแบรนด์: เงินเข้า · ส่วนต่างกับยอดขาย · เงินเข้าต่อค่าแอด (ไม่ปัด)", () => {
    expect(out.byBrand.b_jk).toMatchObject({ tracked: true, cash: 848244, gap: -282970, deposits: 130, depositValue: 1140104 });
    expect(out.byBrand.b_jk.cashPerSpend).toBeCloseTo(848244 / 120093.86, 10);
    expect(out.byBrand.b_td.gap).toBeCloseTo(442126, 6);
  });
  it("TMK: เงินเข้า/มัดจำ = null ไม่ใช่ 0 · ยกเลิกยังนับ", () => {
    expect(out.byBrand.b_jt).toMatchObject({ tracked: false, cash: null, deposits: null, depositValue: null, gap: null, cashPerSpend: null, cancelled: 2, cancelledValue: 588 });
  });
  it("รวม: เฉพาะแบรนด์ที่มีเงินเข้า (ค่าแอดก็รวมเฉพาะแบรนด์นั้น) · บอกแบรนด์ที่ไม่รวม · ยกเลิกรวมทุกแบรนด์", () => {
    expect(out.overall).toMatchObject({ tracked: true, cash: 3309446.88, deposits: 376, spend: 320093.86, excluded: ["JUNTAKARN"], cancelled: 5, cancelledValue: 588 });
    expect(out.overall.gap).toBeCloseTo(3309446.88 - 3150290.88, 6);
  });
  it("ไม่มีแบรนด์ไหนมีข้อมูล = null ทั้งกล่อง", () => {
    expect(cashSummary({ sales: new Map(), brands }).overall).toBeNull();
  });
});

/* ชุด A ข้อ 7: รู้เงินเข้าเฉพาะเมื่อระบบขายส่งค่ามา — ช่องว่างต้องเป็น "ไม่รู้" ไม่ใช่ ฿0 */
describe("cashTracked ต้องมีค่าเงินเข้าจริง", () => {
  it("แถวที่ไม่มี cash_received (null) ไม่ทำให้แบรนด์ถูกนับว่ารู้เงินเข้า", () => {
    const out = salesFactsByBrand([{ brand_id: "b_x", source: "crm", fact_date: "2026-09-10", gross_revenue: 1000, cash_received: null }], { from: "2026-09-01", to: "2026-09-30" });
    expect(out.get("b_x").cashTracked).toBe(false);
    expect(cashSummary({ sales: out, brands: [{ id: "b_x", name: "X", spend: 100 }] }).byBrand.b_x.cash).toBeNull();
  });
});

/* อาร์ตเคาะ 27 ก.ย.: บางวันระบบขายไม่ได้กรอกเงินเข้า → รวมเฉพาะวันที่กรอก + บอกจำนวนวัน
   เดิมวันที่ไม่กรอกถูกนับ ฿0 แล้วเอาไปเทียบยอดขายทุกวัน → "ยังเก็บเงินไม่ครบ" เกินจริง */
describe("เงินจริง — วันที่ไม่ได้กรอกเงินเข้า", () => {
  const day = (d, revenue, cash) => ({ brand_id: "b_td", source: "crm", fact_date: `2026-09-${d}`, gross_revenue: revenue, cash_received: cash, deposits: 0, deposit_value: 0 });
  const facts = [day("10", 1000, 900), day("11", 2000, 2100), day("12", 5000, null)];
  const sales = salesFactsByBrand(facts, { from: "2026-09-01", to: "2026-09-30" });
  it("นับวันที่กรอก · ยอดขายเทียบเฉพาะวันเดียวกัน", () => {
    expect(sales.get("b_td")).toMatchObject({ cash: 3000, cashDays: 2, cashDaysTotal: 3, cashRevenue: 3000 });
  });
  it("ส่วนต่าง = เงินเข้า − ยอดขายของวันที่กรอก (ไม่ใช่ยอดขายทุกวัน) · บอกจำนวนวัน", () => {
    const out = cashSummary({ sales, brands: [{ id: "b_td", name: "TEAMDEE", spend: 1000 }] });
    expect(out.byBrand.b_td).toMatchObject({ cash: 3000, gap: 0, cashDays: 2, cashDaysTotal: 3 });
    expect(out.overall.partial).toEqual([{ name: "TEAMDEE", days: 2, total: 3 }]);
  });
});

it("เงินจริง: วันนี้ยังไม่กรอก ไม่นับเป็นวันที่ขาด", () => {
  const f = [{ brand_id: "b_td", source: "crm", fact_date: "2026-09-10", gross_revenue: 100, cash_received: 100 }, { brand_id: "b_td", source: "crm", fact_date: "2026-09-11", gross_revenue: 50, cash_received: null }];
  expect(salesFactsByBrand(f, { from: "2026-09-01", to: "2026-09-30", today: "2026-09-11" }).get("b_td")).toMatchObject({ cashDays: 1, cashDaysTotal: 1, cashRevenue: 100 });
});

/* รีวิวโค้ด 28 ก.ย.: ช่วง "ล่าสุด/นี้" จบที่เมื่อวานแล้ว — ถ้านับเมื่อวาน (ที่ทีมกรอกตอนเช้า) เป็นวันขาด หน้าภาพรวมขึ้น "ทีมกรอก 26/27"
   ขณะหน้าสถานะ Sync ขึ้นครบ → เกณฑ์เดียวกัน: วันนี้และเมื่อวานที่ยังไม่กรอกไม่นับในตัวหาร (ทั้งคนทักและเงินเข้า) */
it("salesFactsByBrand: เมื่อวานที่ยังไม่กรอก ไม่นับเป็นวันขาด · สองวันก่อนนับ", () => {
  const rows = [fact("b_td", "2026-09-25", { inquiry_filled: false, cash_received: null }), fact("b_td", "2026-09-26", { inquiry_filled: true, cash_received: 100 }), fact("b_td", "2026-09-27", { inquiry_filled: false, cash_received: null })];
  expect(salesFactsByBrand(rows, { from: "2026-09-01", to: "2026-09-27", today: "2026-09-28" }).get("b_td")).toMatchObject({ inquiryFilledDays: 1, days: 2, cashDays: 1, cashDaysTotal: 2 });
});

/* 10 พ.ย. 69 (เจอบนหน้าจริง): เป้า พ.ย. ของ TEAMDEE ตั้งงบไว้ครบ meta 170,100 · google 27,300 · chatgpt 12,600
   แต่การ์ด Google / ChatGPT ขึ้น "ยังไม่ตั้งงบช่องทางนี้" เพราะตัวแปลงสร้างงบให้ Meta อย่างเดียว
   ผลต่อเนื่อง: งบรวมของแบรนด์คิดได้ต่อเมื่อทุกช่องทางมีงบ → งบรวม TEAMDEE คิดไม่ได้ทั้งที่ตั้งไว้ ฿210,000 */
describe("plansFromSalesGoals — งบทุกแพลตฟอร์ม ไม่ใช่แค่ Meta", () => {
  const nov = (patch = {}) => ({
    brand_id: "b_td", month: "2026-11-01", ad_budget: 210000, sales_target: 4000000,
    platform_budgets: { meta: 170100, google: 27300, tiktok: 0, chatgpt: 12600 },
    platform_pct: { meta: 81, google: 13, tiktok: 0, chatgpt: 6 }, ...patch,
  });

  it("แปลงงบของทุกแพลตฟอร์มที่ตั้งไว้ เป็นชื่อช่องทางเดียวกับที่การ์ดใช้", () => {
    expect(plansFromSalesGoals({ goals: [nov()], month: "2026-11" }).adBudgets).toEqual([
      { brand_id: "b_td", channel: "Meta Ads", month: "2026-11", amount: 170100 },
      { brand_id: "b_td", channel: "Google Ads", month: "2026-11", amount: 27300 },
      { brand_id: "b_td", channel: "ChatGPT Ads", month: "2026-11", amount: 12600 },
    ]);
  });

  it("งบ 0 = ไม่ได้วางงบช่องทางนั้น ไม่สร้างแถวงบ 0 บาท", () => {
    const channels = plansFromSalesGoals({ goals: [nov()], month: "2026-11" }).adBudgets.map((b) => b.channel);
    expect(channels).not.toContain("TikTok Ads");
  });

  it("ไม่มีงบรายแพลตฟอร์ม = คิดจากงบรวม × % ของแต่ละแพลตฟอร์ม", () => {
    const out = plansFromSalesGoals({ goals: [nov({ platform_budgets: {} })], month: "2026-11" }).adBudgets;
    expect(out.find((b) => b.channel === "Google Ads").amount).toBeCloseTo(27300, 6);
    expect(out.find((b) => b.channel === "ChatGPT Ads").amount).toBeCloseTo(12600, 6);
  });

  it("งบรายแพลตฟอร์มรวมกันได้เท่างบรวมของแบรนด์", () => {
    const total = plansFromSalesGoals({ goals: [nov()], month: "2026-11" }).adBudgets.reduce((n, b) => n + b.amount, 0);
    expect(total).toBe(210000);
  });
});

/* อาร์ต 10 ธ.ค. 69: JUNTAKARN (b_jt) เป้ามาจาก TMK — มี ROAS (5) แต่ไม่มีเป้า %Ads และไม่มีเป้าลูกค้าใหม่
   → %Ads ของ JUNTAKARN วัดต่อ "ยอดรวม" ทั้งค่าจริงและเป้า (เพดาน = งบแอด ÷ เป้ายอด = 1/ROAS)
   แบรนด์อื่นยังวัดต่อยอดลูกค้าใหม่ตามนิยามหน้าเป้าหมายของพี่ทัช */
describe("%Ads ของ JUNTAKARN วัดต่อยอดรวม", () => {
  const tmk = { brand_id: "b_jt", month: "2026-12-01", goal_source: "tmk_month", sales_target: 255000, sales_new_target: null, ad_budget: 51000, roas: 5, pct_ads_new: null };

  it("เป้า: ไม่มี pct_ads_new = เพดานคิดจากงบแอด ÷ เป้ายอด (ROAS 5 → ไม่เกิน 20%)", () => {
    expect(goalTargetsByBrand([tmk], "2026-12-01").get("b_jt").pctAds).toBeCloseTo(0.2);
  });
  it("เป้า: มีคนตั้ง pct_ads_new เองแล้ว = ใช้ค่าที่ตั้ง · ไม่มีงบหรือเป้ายอด = ยังไม่มีเพดาน", () => {
    expect(goalTargetsByBrand([{ ...tmk, pct_ads_new: 0.18 }], "2026-12-01").get("b_jt").pctAds).toBe(0.18);
    expect(goalTargetsByBrand([{ ...tmk, ad_budget: null }], "2026-12-01").get("b_jt").pctAds).toBeNull();
  });
  it("เป้า: แบรนด์อื่นที่ไม่มี pct_ads_new ยังเป็น null — ไม่คิดแทน (ฐานลูกค้าใหม่ต้องมีคนตั้ง)", () => {
    expect(goalTargetsByBrand([{ ...tmk, brand_id: "b_td" }], "2026-12-01").get("b_td").pctAds).toBeNull();
  });
  it("เป้ารวม: JUNTAKARN มีเพดานแล้ว เป้า %Ads ภาพรวมไม่หายอีก", () => {
    const targets = goalTargetsByBrand([tmk, goal("b_td", { month: "2026-12-01", pct_ads_new: 0.102 })], "2026-12-01");
    const out = combineGoalTargets([...targets.entries()].map(([id, t]) => ({ targets: t, weights: { revenue: id === "b_jt" ? 255000 : 1000000 } })));
    expect(out.pctAds).toBeCloseTo((0.2 * 255000 + 0.102 * 1000000) / 1255000);
  });

  it("ค่าจริง: salesFactsByBrand มี adsBase = ยอดรวมของ JUNTAKARN · ยอดลูกค้าใหม่ของแบรนด์อื่น", () => {
    const out = salesFactsByBrand([
      fact("b_jt", "2026-12-01", { gross_revenue: 50000, revenue_new: 20000 }),
      fact("b_td", "2026-12-01", { gross_revenue: 80000, revenue_new: 30000 }),
    ], { from: "2026-12-01", to: "2026-12-01" });
    expect(out.get("b_jt").adsBase).toBe(50000);
    expect(out.get("b_td").adsBase).toBe(30000);
  });
  it("ตัวเลขหลักใช้ยอดรวม แยกเกณฑ์เดิมของแต่ละแบรนด์ออกมาต่างหาก", () => {
    const facts = [
      fact("b_jt", "2026-12-01", { gross_revenue: 50000, revenue_new: 20000 }),
      fact("b_td", "2026-12-01", { gross_revenue: 80000, revenue_new: 30000 }),
    ];
    const sales = salesFactsByBrand(facts, { from: "2026-12-01", to: "2026-12-01" });
    const rows = [{ id: "b_jt", name: "JUNTAKARN", spend: 10000, pace: {} }, { id: "b_td", name: "TEAMDEE", spend: 6000, pace: {} }];
    const brands = applySalesToBrands(rows, { sales, sourceBrandIds: ["b_jt", "b_td"] });
    expect(brands[0].pctAds).toBeCloseTo(0.2);          // 10,000 ÷ ยอดรวม 50,000 (ไม่ใช่ ÷ ยอดใหม่ 20,000 = 50%)
    expect(brands[1].pctAds).toBeCloseTo(6000 / 80000);
    expect(brands[1].businessRates.pctAds).toBeCloseTo(0.2);
    const summary = applySalesToSummary({ spend: 16000 }, brands, "2026-12-01");
    expect(summary.pctAds).toBeCloseTo(16000 / 130000, 6);
    expect(summary.businessRates.pctAds).toBeCloseTo(16000 / 80000, 6);
    const jt = salesPipeline({ sales: sales.get("b_jt"), spend: 10000 }).items.find((it) => it.key === "pctAds");
    expect(jt.value).toBeCloseTo(0.2);
    expect(campaignSalesSummary({ sales: facts, brandIds: ["b_jt", "b_td"], spendByBrand: { b_jt: 10000, b_td: 6000 }, from: "2026-12-01", to: "2026-12-01", sourceBrandIds: ["b_jt", "b_td"] }).pctAds).toBeCloseTo(16000 / 130000, 6);
    expect(salesTrendValue({ sales: facts, key: "pctAds", brandIds: ["b_jt"], spend: 10000, from: "2026-12-01", to: "2026-12-01" })).toBeCloseTo(0.2);
  });
});
