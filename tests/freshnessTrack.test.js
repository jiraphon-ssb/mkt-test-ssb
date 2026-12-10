/* ราง "ความสด" บนการ์ดคำตัดสินหน้า Sync (อาร์ต 9 ธ.ค. 69 "ครีเอทมาได้เต็มที่")
   ดึงล่าสุด ──●ตอนนี้────── รอบถัดไป · ขีดทุก 3 ชั่วโมงเวลาไทย */
import { describe, expect, it } from "vitest";
import { freshnessTrack } from "../src/modules/marketing/ads/freshnessTrack.js";

const last = "2026-12-09T10:03:00Z";   // 17:03 ไทย
const next = "2026-12-10T00:30:00Z";   // 07:30 ไทย พรุ่งนี้ — ห่างกัน 867 นาที
const now = Date.parse("2026-12-09T10:14:00Z");

describe("freshnessTrack", () => {
  it("ตอนนี้อยู่ตรงไหนระหว่างดึงล่าสุดกับรอบถัดไป", () => {
    expect(freshnessTrack({ last, next, now }).pct).toBeCloseTo(11 / 867, 6);
  });
  it("ขีดทุก 3 ชั่วโมงตามเวลาไทย · ป้ายเป็นชั่วโมง", () => {
    const { ticks } = freshnessTrack({ last, next, now });
    expect(ticks.map((tick) => tick.label)).toEqual(["18:00", "21:00", "00:00", "03:00", "06:00"]);
    expect(ticks[0].pct).toBeCloseTo(57 / 867, 6);
    expect(ticks[2].pct).toBeCloseTo(417 / 867, 6);
  });
  it("เลยรอบถัดไปแล้ว = ชนปลายราง ไม่ล้นออกนอก", () => {
    expect(freshnessTrack({ last, next, now: Date.parse("2026-12-10T03:00:00Z") }).pct).toBe(1);
  });
  it("ไม่รู้เวลาใดเวลาหนึ่ง หรือรอบถัดไปไม่หลังดึงล่าสุด = ไม่วาดราง", () => {
    expect(freshnessTrack({ last: null, next, now })).toBeNull();
    expect(freshnessTrack({ last, next: null, now })).toBeNull();
    expect(freshnessTrack({ last: next, next: last, now })).toBeNull();
  });
});
