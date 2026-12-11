/* เกณฑ์ Optimize ที่หัวหน้าทีมปรับได้ (แผนงาน 8) — ค่าที่บันทึกต้องผ่านตัวคุมขอบก่อนใช้ ห้ามให้ค่าผิดทำคำแนะนำเพี้ยน */
import { describe, expect, it } from "vitest";
import { OPTIMIZE_RULES, campaignRuleOpts, normalizeOptimizeRules } from "../src/modules/marketing/optimize/optimizeRules.js";

describe("normalizeOptimizeRules", () => {
  it("ไม่มีค่า / ค่าว่าง / ไม่ใช่ตัวเลข = ค่าเริ่ม", () => {
    expect(normalizeOptimizeRules(undefined)).toEqual(OPTIMIZE_RULES);
    expect(normalizeOptimizeRules({ increaseBelow: "", decreaseAbove: null, increaseStep: "abc" })).toEqual(OPTIMIZE_RULES);
  });
  it("ค่าเกินขอบ = ตัดเข้าขอบ", () => {
    const r = normalizeOptimizeRules({ increaseBelow: 0.1, decreaseAbove: 9, pauseAbove: 12, increaseStep: 0.9, decreaseStep: 0.01, minUtilization: 0.2, minDailyBudget: 0 });
    expect(r).toMatchObject({ increaseBelow: 0.3, decreaseAbove: 5, pauseAbove: 10, increaseStep: 0.5, decreaseStep: 0.05, minUtilization: 0.5, minDailyBudget: 1 });
  });
  it("pauseAbove ≤ decreaseAbove = ใช้ค่าเริ่มทั้งคู่ (ไม่งั้นไม่มีช่วง 'ลดงบ')", () => {
    const r = normalizeOptimizeRules({ decreaseAbove: 2, pauseAbove: 1.8 });
    expect([r.decreaseAbove, r.pauseAbove]).toEqual([OPTIMIZE_RULES.decreaseAbove, OPTIMIZE_RULES.pauseAbove]);
  });
  it("ค่าที่ตั้งเองถูกต้อง = ใช้ตามนั้น · ค่าที่ไม่เปิดให้แก้คงค่าเริ่ม", () => {
    const r = normalizeOptimizeRules({ increaseBelow: 0.6, decreaseAbove: 1.4, pauseAbove: 2, increaseStep: 0.15, windowDays: 30 });
    expect(r).toMatchObject({ increaseBelow: 0.6, decreaseAbove: 1.4, pauseAbove: 2, increaseStep: 0.15, windowDays: OPTIMIZE_RULES.windowDays });
  });
  it("หน้าแคมเปญใช้เกณฑ์ชุดเดียวกัน — increaseBelow · cplHigh = decreaseAbove · cplStop = pauseAbove", () => {
    expect(campaignRuleOpts({ increaseBelow: 0.6, decreaseAbove: 1.4, pauseAbove: 2 })).toEqual({ increaseBelow: 0.6, cplHigh: 1.4, cplStop: 2 });
  });
});
