/* จังหวะยอดเดือนนี้รายแบรนด์ของเมนูปุ่มลอย — เดิมรอหน้าภาพรวมส่งมา (brandPulse) รีเฟรชที่หน้าอื่นแล้วแถบว่าง
   ตอนนี้เมนูคิดเองจากโมเดลภาพรวมชุดเดียวกัน (ช่วง "เดือนนี้" เสมอ ตรงกับหัว "ยอดเดือนนี้เทียบจังหวะ") */
import { describe, expect, it } from "vitest";
import { pulseFromOverview } from "../src/shell/useMonthPulse.js";

const rev = (value, state) => ({ rev: { value, state } });

describe("pulseFromOverview", () => {
  it("แปลงจังหวะยอดรายแบรนด์ + รวม + วันที่มีค่าแอดล่าสุด", () => {
    const v = { monthView: true, spendThrough: "2026-12-08", overallPace: rev(1.0, "ontrack"),
      brands: [{ id: "b_td", pace2: rev(1.34, "ontrack") }, { id: "b_ta", pace2: rev(0.66, "bad") }] };
    expect(pulseFromOverview(v)).toEqual({
      brands: [{ id: "b_td", paceValue: 1.34, paceState: "ontrack" }, { id: "b_ta", paceValue: 0.66, paceState: "bad" }],
      overall: { paceValue: 1.0, paceState: "ontrack" }, spendThrough: "2026-12-08",
    });
  });
  it("แบรนด์ที่ยังไม่มีเป้า (ไม่มีจังหวะ) = ไม่ใส่ตัวเลข ไม่เดา", () => {
    const v = { monthView: true, spendThrough: null, overallPace: null, brands: [{ id: "b_x", pace2: { rev: null } }] };
    expect(pulseFromOverview(v)).toEqual({ brands: [], overall: null, spendThrough: null });
  });
  it("ไม่มีโมเดล (ยอดจริงยังโหลด/โหลดพัง) = null", () => expect(pulseFromOverview(null)).toBeNull());
});
