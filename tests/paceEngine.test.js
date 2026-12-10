/* Pace Engine กลาง — สูตรเดียวใช้ทั้ง ยอดขาย · งบ · ผลลัพธ์ (สเปก 2026-09-21 หัวข้อ 5)
   กติกาเหล็ก: ไม่รู้ = "ยังตัดสินใจไม่ได้" ห้ามแปลงเป็น 0 หรือเดาเป็นเขียว/แดง */
import { describe, expect, it } from "vitest";
import { gaugeZones, monthClock, paceBucket, paceFlag, paceLabel, paceOf, paceTone, trendPaceState } from "../src/modules/marketing/ads/paceEngine.js";

describe("monthClock", () => {
  it("นับวันที่ผ่านไปของเดือน · เดือนสั้นเดือนยาวถูกต้อง", () => {
    expect(monthClock("2026-09-21")).toMatchObject({ daysElapsed: 21, daysTotal: 30, daysLeft: 9, elapsed: 0.7, today: "2026-09-21" });
    expect(monthClock("2026-02-28")).toMatchObject({ daysElapsed: 28, daysTotal: 28, daysLeft: 0, elapsed: 1 });
    expect(monthClock("2026-08-31")).toMatchObject({ daysTotal: 31, daysLeft: 0 });
  });
  it("วันที่พัง = ไม่รู้ทั้งชุด (ไม่ใช่ 0)", () => {
    expect(monthClock("")).toMatchObject({ daysElapsed: null, daysTotal: null, daysLeft: null, elapsed: null, today: null });
  });
});

describe("paceOf — ยิ่งมากยิ่งดี (ยอดขาย · ออเดอร์ · ลีด)", () => {
  const clock = monthClock("2026-09-21");
  it("ยอดรวมทุกแบรนด์ของจริง 21 ก.ย.", () => {
    const p = paceOf({ actual: 2997302, target: 5780000, clock });
    expect(p.value).toBeCloseTo(0.7408062, 6);      // 2,997,302 ÷ 4,046,000
    expect(p.expectedToDate).toBe(4046000);
    expect(p.gap).toBe(-1048698);                    // ติดลบ = ช้ากว่าแผน
    expect(p.forecast).toBeCloseTo(4281860, 4);
    expect(p.forecastGap).toBeCloseTo(-1498140, 4);
    expect(p.requiredDaily).toBeCloseTo(309188.6666, 3);   // (5,780,000 − 2,997,302) ÷ 9 วัน
    expect(p.state).toBe("bad");
  });
  it("เกณฑ์สถานะ: ≥100% ตามแผน · 85–99.99% ใกล้เป้า · <85% ช้ากว่าแผน", () => {
    const at = (value) => paceOf({ actual: 700 * value, target: 1000, clock: { elapsed: 0.7, daysLeft: 9 } }).state;
    expect(at(1)).toBe("ontrack");
    expect(at(1.5)).toBe("ontrack");
    expect(at(0.9)).toBe("warn");
    expect(at(0.85)).toBe("warn");
    expect(at(0.8499)).toBe("bad");
  });
  it("ทำเกินเป้าทั้งเดือนแล้ว = ไม่ต้องทำเพิ่มต่อวัน (ไม่ใช่ติดลบ)", () => {
    expect(paceOf({ actual: 1200, target: 1000, clock }).requiredDaily).toBe(0);
  });
});

describe("paceOf — งบ (เร็วเกินไม่ดี แต่ยังไม่ใช่ความผิดทันที)", () => {
  const clock = monthClock("2026-09-21");
  it("t around ของจริง: ใช้ 57,038.53 จากงบ 45,000 = เกินงบทั้งเดือนแล้ว", () => {
    const p = paceOf({ actual: 57038.53, target: 45000, clock, direction: "spend" });
    expect(p.value).toBeCloseTo(1.810747, 6);
    expect(p.overTarget).toBe(true);
    expect(p.state).toBe("bad");                     // เกินงบ = แดงระดับเดียวกับยอดช้า (อาร์ตเคาะ 21 ก.ย.)
  });
  it("ใช้เร็วกว่าแผนแต่ยังไม่เกินงบ = เตือน ไม่ใช่แดง", () => {
    expect(paceOf({ actual: 800, target: 1000, clock, direction: "spend" }).state).toBe("warn");   // 114%
    expect(paceOf({ actual: 700, target: 1000, clock, direction: "spend" }).state).toBe("ontrack");
  });
  /* 25 ก.ย.: งบใช้ไป 30% ของที่ควรใช้ แต่ป้ายบอก "ตามแผน" (t around) — ใช้ช้าไม่ใช่ความผิด แต่ห้ามเรียกว่าตามแผน */
  it("ใช้ช้ากว่าแผนชัดเจน (<85%) = สถานะแยก 'ใช้ช้ากว่าแผน' สีกลาง ไม่มีป้ายเตือน", () => {
    const p = paceOf({ actual: 500, target: 1000, clock, direction: "spend" });   // 71.43% ของที่ควรใช้
    expect(p.state).toBe("under");
    expect(paceLabel(p.state, "spend")).toBe("ใช้ช้ากว่าแผน");
    expect(paceTone(p.state)).toBe("zinc");
    expect(paceFlag(p.state, "spend")).toBeNull();
  });
  it("85%–110% = ตามแผน · ขอบ 85% พอดียังนับว่าตามแผน", () => {
    expect(paceOf({ actual: 595, target: 1000, clock, direction: "spend" }).state).toBe("ontrack");  // 85.00%
    expect(paceOf({ actual: 590, target: 1000, clock, direction: "spend" }).state).toBe("under");    // 84.29%
  });
});

describe("ยังตัดสินใจไม่ได้ — ต้องบอกด้วยว่าเพราะอะไร", () => {
  const clock = monthClock("2026-09-21");
  it("ไม่มีเป้า · ไม่มียอด · เป้าเป็นศูนย์", () => {
    expect(paceOf({ actual: 100, target: null, clock })).toMatchObject({ state: "unknown", reason: "no_target" });
    expect(paceOf({ actual: null, target: 100, clock })).toMatchObject({ state: "unknown", reason: "no_data" });
    expect(paceOf({ actual: 100, target: 0, clock })).toMatchObject({ state: "unknown", reason: "no_target" });
  });
  it("ข้อมูลเก่ากว่าที่กำหนด = เทา แม้ตัวเลขจะครบ (กันแนะนำจากข้อมูลค้าง)", () => {
    const p = paceOf({ actual: 700, target: 1000, clock, freshThrough: "2026-09-18", staleAfterDays: 2 });
    expect(p).toMatchObject({ state: "unknown", reason: "stale" });
    expect(p.value).toBeCloseTo(1, 6);               // ยังคำนวณค่าไว้ให้ดูได้ แค่ไม่ตัดสิน
    expect(paceOf({ actual: 700, target: 1000, clock, freshThrough: "2026-09-20", staleAfterDays: 2 }).state).toBe("ontrack");
  });
  it("เดือนยังไม่เริ่ม (elapsed = 0) = ยังตัดสินใจไม่ได้ ไม่ใช่หารศูนย์", () => {
    expect(paceOf({ actual: 0, target: 1000, clock: { elapsed: 0, daysLeft: 30 } })).toMatchObject({ state: "unknown", reason: "too_early" });
  });
});

describe("ป้ายและโทนสี", () => {
  it("คำไทยตรงกับสถานะ · unknown ไม่ใช่สีเขียวหรือแดง", () => {
    expect(paceLabel("ontrack", "higher", 1.2)).toBe("เหนือแผน");
    expect(paceLabel("warn")).toBe("ใกล้เป้า");
    expect(paceLabel("bad")).toBe("ช้ากว่าแผน");
    expect(paceLabel("unknown")).toBe("ยังตัดสินใจไม่ได้");
    expect(paceLabel("bad", "spend")).toBe("เกินงบ");
    expect(paceLabel("warn", "spend")).toBe("ใช้เร็วกว่าแผน");
    expect(paceTone("unknown")).toBe("zinc");
    expect(paceTone("ontrack")).toBe("emerald");
  });
  /* 9 ธ.ค. 69 (อาร์ตเคาะ): 100.02% ห่างแผน ฿63 แต่ขึ้น "เหนือแผน" — 100–105% = "ตามแผน" · ≥105% = "เหนือแผน"
     สถานะ/สีเดิม (ontrack เขียว) เปลี่ยนแค่คำ · ไม่ส่งค่ามา = "ตามแผน" (คำที่ไม่มีวันผิดเมื่อถึงแผน) */
  it("ยอดถึงแผน: 100–105% = ตามแผน · ≥105% = เหนือแผน · ไม่รู้ค่า = ตามแผน", () => {
    expect(paceLabel("ontrack", "higher", 1)).toBe("ตามแผน");
    expect(paceLabel("ontrack", "higher", 1.0002)).toBe("ตามแผน");
    expect(paceLabel("ontrack", "higher", 1.0499)).toBe("ตามแผน");
    expect(paceLabel("ontrack", "higher", 1.05)).toBe("เหนือแผน");
    expect(paceLabel("ontrack")).toBe("ตามแผน");
    expect(paceLabel("ontrack", "spend", 1.3)).toBe("ตามแผน");             // งบใช้คำของตัวเอง ไม่แตะ
    expect(paceLabel("ontrack", "rate_higher", 1.3)).toBe("ถึงเป้า");      // อัตราไม่แตะ
    expect(paceLabel("warn", "higher", 0.9)).toBe("ใกล้เป้า");
  });
  it("paceFlag — ป้ายมุมการ์ด: บอกว่าต้องทำอะไร ไม่ซ้ำคำสถานะ · การ์ดปกติเงียบ (exception-based)", () => {
    expect(paceFlag("bad")).toEqual({ text: "ต้องเร่ง", tone: "rose" });            // ยอดช้า = เร่งยอด
    expect(paceFlag("bad", "spend")).toEqual({ text: "ต้องคุมงบ", tone: "rose" });  // เกินงบ = คุมงบ
    expect(paceFlag("bad", "rate_higher")).toEqual({ text: "ต้องแก้", tone: "rose" });
    expect(paceFlag("bad", "rate_lower")).toEqual({ text: "ต้องแก้", tone: "rose" });
    expect(paceFlag("warn", "spend")).toEqual({ text: "เฝ้าระวัง", tone: "amber" });
    expect(paceFlag("warn", "rate_lower")).toEqual({ text: "เฝ้าระวัง", tone: "amber" });
    expect(paceFlag("ontrack")).toBeNull();
    expect(paceFlag("unknown", "spend")).toBeNull();
  });
  it("trendPaceState — สถานะจากอัตราส่วนที่คิดมาแล้ว (หัวกราฟแนวโน้ม) กฎเดียวกับ paceOf", () => {
    expect(trendPaceState({ ratio: 1.02 })).toBe("ontrack");
    expect(trendPaceState({ ratio: 0.9 })).toBe("warn");
    expect(trendPaceState({ ratio: 0.6 })).toBe("bad");
    expect(trendPaceState({ ratio: 1.08, direction: "spend" })).toBe("ontrack");     // เขตปลอดภัย ≤110%
    expect(trendPaceState({ ratio: 1.22, direction: "spend" })).toBe("warn");        // เร็วแต่ยังไม่เกินงบ
    expect(trendPaceState({ ratio: 1.22, direction: "spend", overTarget: true })).toBe("bad");
    expect(trendPaceState({ ratio: 0.6, direction: "spend" })).toBe("under");         // ใช้ช้า ≠ ตามแผน
    expect(trendPaceState({ ratio: null })).toBe("unknown");
  });
  it("paceBucket ใช้ป้อนตารางตัดสินใจ — ยอด 2 ช่อง (เร็ว/ช้า) · งบ 3 ช่อง (เร็ว/ตามแผน/ช้า)", () => {
    expect(paceBucket({ state: "ontrack", value: 1.2 })).toBe("fast");
    expect(paceBucket({ state: "warn", value: 0.9 })).toBe("slow");
    expect(paceBucket({ direction: "spend", state: "under", value: 0.3 })).toBe("slow");
    expect(paceBucket({ direction: "spend", state: "ontrack", value: 1.03 })).toBe("onplan");
    expect(paceBucket({ direction: "spend", state: "warn", value: 1.2 })).toBe("fast");
    expect(paceBucket({ direction: "spend", state: "bad", value: 1.8 })).toBe("fast");
    expect(paceBucket({ state: "unknown" })).toBeNull();
  });
});

/* ตรวจรอบ 27 ก.ย. ดึก: คาดปิดเดือน ฿4,623,215.63 + คาดขาด ฿956,784.36 = ฿5,579,999.99 ไม่เท่าเป้า ฿5,580,000.00
   → ส่วนต่างคิดจากคาดปิดเดือนที่ตัดสตางค์แล้ว (ตัวที่คนเห็น) บวกกลับได้เท่าเป้าพอดี */
describe("paceOf — คาดปิดเดือน + ส่วนต่าง = เป้า (ตามตัวเลขที่แสดง)", () => {
  it("1,825,399 ใน 21/30 วัน เป้า 4,100,000 → คาด 2,607,712.857… แสดง .85 · ขาด 1,492,287.15", () => {
    const p = paceOf({ actual: 1825399, target: 4100000, clock: monthClock("2026-09-21") });
    expect(p.forecastGap).toBe(-1492287.15);
    expect(Math.trunc(p.forecast * 100) / 100 - p.forecastGap).toBeCloseTo(4100000, 6);
  });
});

/* ตรวจรอบ 27 ก.ย. ดึก (เลยเที่ยงคืน): 28 ก.ย. 00:30 "เมื่อวาน" = 27 แต่ข้อมูลของ 27 มาตอน 05:00 → จังหวะคิดวันที่ยังไม่มีข้อมูล
   → ข้อมูลมีถึงก่อนเมื่อวาน 1 วัน (รอบตี 5 ยังไม่มา) = คิดถึงวันที่มีข้อมูล · ช้ากว่านั้น = ท่อมีปัญหาจริง ไม่ขยับตาม (ด่านข้อมูลเก่าจัดการ) */
import { monthClockAsOf } from "../src/modules/marketing/ads/paceEngine.js";
describe("monthClockAsOf — คิดถึงวันที่ข้อมูลมีจริง", () => {
  it("ไม่ส่ง dataThrough = เมื่อวาน (เหมือนเดิม)", () => {
    expect(monthClockAsOf("2026-09-28")).toMatchObject({ asOf: "2026-09-27", daysElapsed: 27, daysLeft: 3 });
  });
  it("ข้อมูลถึงเมื่อวานแล้ว = เมื่อวาน", () => {
    expect(monthClockAsOf("2026-09-28", "2026-09-27").asOf).toBe("2026-09-27");
  });
  it("หลังเที่ยงคืนก่อนรอบตี 5 (ข้อมูลถึง 26) = คิดถึง 26 · เหลือ 4 วัน", () => {
    expect(monthClockAsOf("2026-09-28", "2026-09-26")).toMatchObject({ asOf: "2026-09-26", daysElapsed: 26, daysLeft: 4 });
  });
  it("ข้อมูลค้างหลายวัน (ท่อพัง) = ถอยไม่เกิน 1 วัน ให้ด่านข้อมูลเก่าเป็นคนบอก", () => {
    expect(monthClockAsOf("2026-09-28", "2026-09-20").asOf).toBe("2026-09-26");
  });
  it("วันที่ 2 ตอนดึก ข้อมูลยังเป็นของเดือนก่อน = ยังไม่มีวันไหนของเดือนนี้ครบ", () => {
    expect(monthClockAsOf("2026-10-02", "2026-09-30")).toMatchObject({ asOf: null, elapsed: 0, daysLeft: 31 });
  });
});

/* รีวิวโค้ด 28 ก.ย.: เป้า 1000.005 แสดง ฿1,000.00 แต่ส่วนต่างคิดจาก 1000.01 (ปัด) → คาด + ส่วนต่าง ไม่เท่าเป้าที่เห็น */
it("forecastGap ตัดเป้าแบบเดียวกับที่แสดง (ไม่ปัด)", () => {
  const p = paceOf({ actual: 300, target: 1000.005, clock: { daysElapsed: 10, daysTotal: 30, elapsed: 10 / 30, daysLeft: 20 } });
  expect(p.forecastGap).toBe(-100);   // คาด 900.00 − เป้าที่แสดง 1,000.00
});

/* โซนเกณฑ์บนหน้าปัด (รื้อ UI 9 ธ.ค. 69) — วงในบางๆ บอกเกณฑ์ตรงบนหน้าปัด ต้องตรงกับเกณฑ์ที่ใช้ตัดสินจริงทุกข้อ */
describe("gaugeZones", () => {
  it("ยิ่งมากยิ่งดี (ยอด · ROAS): ต่ำกว่า 85% แย่ · 85–100% ใกล้ · 100% ขึ้นไปดี", () => {
    const z = [[0, 0.85, "bad"], [0.85, 1, "warn"], [1, 2, "ok"]];
    expect(gaugeZones("higher")).toEqual(z);
    expect(gaugeZones("rate_higher")).toEqual(z);
  });
  it("ยิ่งน้อยยิ่งดี (%Ads): ถึงเพดานดี · เกินไม่เกิน 10% ใกล้ · เกินกว่านั้นแย่", () => {
    expect(gaugeZones("rate_lower")).toEqual([[0, 1, "ok"], [1, 1.1, "warn"], [1.1, 2, "bad"]]);
  });
  it("งบ: ใช้ช้ากว่า 85% ไม่ใช่ความผิด (ไม่มีสี) · 85–110% ตามแผน · เกิน 110% ใช้เร็ว", () => {
    expect(gaugeZones("spend")).toEqual([[0, 0.85, "none"], [0.85, 1.1, "ok"], [1.1, 2, "warn"]]);
  });
  it("เกณฑ์โซนตรงกับเกณฑ์ตัดสินจริง ที่ขอบทุกเส้น", () => {
    for (const v of [0.84, 0.85, 0.99, 1, 1.5]) {
      const zone = gaugeZones("higher").find(([a, b]) => v >= a && v < b)[2];
      expect({ ok: "ontrack", warn: "warn", bad: "bad" }[zone]).toBe(trendPaceState({ ratio: v }));
    }
    for (const v of [0.84, 0.85, 1.1, 1.11]) {
      const zone = gaugeZones("spend").find(([a, b]) => v >= a && (v < b || (b === 1.1 && v <= b)))[2];
      expect({ none: "under", ok: "ontrack", warn: "warn" }[zone]).toBe(trendPaceState({ ratio: v, direction: "spend" }));
    }
  });
});
