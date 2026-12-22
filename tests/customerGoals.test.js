import { describe, expect, it } from "vitest";
import { factsToDailyRows, goalRowsToSalesGoals } from "../supabase/functions/_shared/salesFacts.js";
import { mergeGoals, mergedGoalRows } from "../src/modules/marketing/ads/goalOverrides.js";
import { goalGaps } from "../src/modules/marketing/ads/syncSources.js";
import { applySalesToSummary, goalTargetsByBrand, salesFactsByBrand, salesPipeline, salesTrendValue, targetOf } from "../src/modules/marketing/ads/salesOverview.js";

const day = "2026-12-01";
const goal = { brand_id: "b_td", month: day, sales_target: 1000, sales_new_target: 600, sales_old_target: 400 };
const tmk = { brand_id: "b_jt", month: day, goal_source: "tmk_month", sales_target: 255000, ad_budget: 50000 };

describe("เป้าที่ส่งมาจริงและฐานเปรียบเทียบ", () => {
  it("ใช้ช่องเก่าโดยตรง รวมถึงศูนย์และกรณีที่ไม่มีเป้าใหม่", () => {
    for (const sales_old_target of [0, 400, null]) {
      const row = { ...goal, sales_new_target: null, sales_old_target };
      expect(targetOf(row, "old")).toBe(sales_old_target);
      expect(goalGaps(row).values.sales_old_target).toBe(sales_old_target);
    }
    expect(targetOf({ ...goal, sales_old_target: null }, "old")).toBeNull();
    expect(targetOf({ ...tmk, sales_new_target: 100 }, "old")).toBeNull();
    expect(goalGaps(tmk).missing).toEqual([]);
    expect(goalGaps(null, "b_jt").missing).toEqual(["เป้ายอดขาย", "งบแอด"]);
  });

  it("แก้เป้ารวม/ใหม่เองใช้ส่วนต่างที่ลงตัว และไม่ดึงค่าจากเดือนอื่น", () => {
    for (const [fresh, expected] of [[500, 500], [1000, 0], [1100, null]]) {
      const [row] = mergedGoalRows(mergeGoals([goal], [{ month: day, brand_id: "b_td", sales_new_target: fresh }]));
      expect(targetOf(row, "old")).toBe(expected);
      expect(goalGaps(row).values.sales_old_target).toBe(expected);
    }
    expect(goal.sales_old_target).toBe(400);
  });

  it("แยกยอดรวม 4 แบรนด์และยอดเทียบเป้า 3 แบรนด์เมื่อยอดกลุ่มที่สี่สูงมาก", () => {
    const rows = [2100000, 910000, 346500, null].map((revTarget, i) => ({
      name: ["TEAMDEE", "JK Design", "t around", "JUNTAKARN"][i], revenue: revTarget == null ? 9000000 : revTarget / 2, revTarget, salesSource: "sales",
    }));
    const summary = (items) => applySalesToSummary({}, items, day);
    expect(summary(rows)).toMatchObject({ revenue: 10678250, revTarget: null, revPct: null, targetExcluded: ["JUNTAKARN"],
      partialTarget: { count: 3, total: 4, target: 3356500, revenue: 1678250 } });
    expect(summary(rows.slice(0, 3))).toMatchObject({ partialTarget: null, revTarget: 3356500, revPct: 0.5 });
    expect(summary(rows.slice(3)).partialTarget).toBeNull();
    expect(summary([...rows, { salesSource: "waiting" }]).partialTarget.total).toBe(4);
    expect(summary([{ ...rows[0], salesSource: "none" }, ...rows.slice(1)]).partialTarget.revenue).toBeNull();
    expect(summary([{ ...rows[0], revTarget: 0 }, rows[3]]).partialTarget).toMatchObject({ target: 0, count: 1 });
  });
});

describe("CRM → เป้าและยอดจริง → กราฟและ funnel", () => {
  const targets = { leads_new: 80, leads_old: 20, design_new: 40, design_old: 10, orders_new: 17, orders_old: 3, inquiry: 200 };
  const goals = mergedGoalRows(mergeGoals(goalRowsToSalesGoals({ goals: [{ brand: "TD", month: day, version: 3, targets }] })));
  const events = [["lead", 8, 2], ["won", 4, 1], ["book", 2, 1]].flatMap(([kind, fresh, old]) =>
    [true, false].map(is_new => ({ day, brand: "TD", kind, is_new, n: is_new ? fresh : old, amount: 100 })));
  const range = { from: day, to: day };
  const rows = factsToDailyRows([...events, { day, brand: "TD", kind: "inq", n: 100 }], range);
  const sales = salesFactsByBrand(rows, range).get("b_td");
  it.each([
    ["new", [80, 40, 17], [8, 4, 2]],
    ["old", [20, 10, 3], [2, 1, 1]],
    ["total", [100, 50, 20], [10, 5, 3]],
  ])("เลือก %s เทียบเฉพาะยอดกลุ่มนั้น คนทักและ CPL ยังใช้ยอดรวม", (basis, expected, actual) => {
    const target = goalTargetsByBrand(goals, day, basis).get("b_td");
    expect([target.qualified, target.deposits, target.closed]).toEqual(expected);
    const pipe = salesPipeline({ sales, prevSales: sales, basis, depositsSince: day, spend: 1000, ...range });
    expect(pipe.items.slice(1, 4).map(row => row.value)).toEqual(actual);
    expect(pipe.items.slice(1, 4).map(row => row.before)).toEqual(actual);
    expect(pipe.items[1].conv).toBeCloseTo(actual[0] / 100);   // หารคนทักทุกกลุ่ม: ใหม่ 8% + เก่า 2% = รวม 10%
    expect(pipe.items.find(i => i.key === "cpl").value).toBe(100);
    expect(["leads", "deposits", "orders"].map(key =>
      salesTrendValue({ key, basis, brandIds: ["b_td"], sales: rows, ...range }))).toEqual(actual);
  });
  it("แถวที่ไม่บอกกลุ่มห้ามเหมารวมเป็นเก่า และไม่ให้เป้ารวมแทนเป้าแยก", () => {
    const unknown = factsToDailyRows(events.map(e => ({ ...e, is_new: null })), range);
    const unsegmented = goalTargetsByBrand([{ ...goal, orders_target: 50 }], day, "old").get("b_td");
    expect(unsegmented.closed).toBeNull();
    for (const key of ["leads", "deposits", "orders"]) {
      const input = { key, sales: unknown, brandIds: ["b_td"], ...range };
      expect(salesTrendValue({ ...input, basis: "old" })).toBeNull();
      expect(salesTrendValue(input)).toBeGreaterThan(0);
    }
  });
});
