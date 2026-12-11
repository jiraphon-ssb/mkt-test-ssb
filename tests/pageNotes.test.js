/* คำสั้นข้างชื่อหน้าในเมนูปุ่มลอย = เหตุผลที่ควรเข้าไปดู (mockup nav-island 9 ธ.ค. 69)
   ไม่มีอะไรต้องทำ = ไม่ขึ้นคำ (เงียบ ไม่ใช่ "ปกติ" ทุกบรรทัด) · ตัวเลขมาจากโมเดลชุดเดียวกับหน้านั้น */
import { describe, expect, it } from "vitest";
import { creativesNote, optimizeNote, overviewNote, syncNote } from "../src/shell/pageNotes.js";


describe("overviewNote — จังหวะยอดของแบรนด์ที่ดู", () => {
  it("ยังไม่รู้จังหวะ = ไม่มีคำ", () => expect(overviewNote(null)).toBeNull());
  it("คำสถานะเดียวกับทั้งแอป + โทนตามสถานะ", () => {
    expect(overviewNote({ paceValue: 1.2, paceState: "ontrack" })).toEqual({ text: "เหนือแผน", tone: "good" });
    expect(overviewNote({ paceValue: 1.0002, paceState: "ontrack" })).toEqual({ text: "ตามแผน", tone: "good" });   // ห่างแผนนิดเดียว ≠ เหนือแผน
    expect(overviewNote({ paceValue: 0.9, paceState: "warn" })).toEqual({ text: "ใกล้เป้า", tone: "near" });
    expect(overviewNote({ paceValue: 0.6, paceState: "bad" })).toEqual({ text: "ช้ากว่าแผน", tone: "bad" });
  });
});

/* 11 ธ.ค. (อาร์ต "ย้ายไป Optimize"): หน้าแคมเปญไม่มีคำตัดสินแล้ว → คำบนเมนูย้ายไปที่ Optimize แอด
   นับแบบเดียวกับหัวหน้า Optimize "วันนี้ต้องแก้ N แคมเปญ" (ปิด · ลดงบ · เพิ่มงบ · ย้ายงบ) */
describe("optimizeNote — แคมเปญที่วันนี้ต้องแก้", () => {
  const op = (action) => ({ decision: { action } });
  it("ไม่มีแคมเปญต้องแก้ (คงไว้/รอ/เรียนรู้) = ไม่มีคำ", () => {
    expect(optimizeNote([op("keep"), op("wait"), op("learning")])).toBeNull();
    expect(optimizeNote([])).toBeNull();
  });
  it("มีต้องปิด = โทนแดง · title แยกตามสิ่งที่ต้องทำ", () => {
    const n = optimizeNote([op("pause"), op("decrease"), op("increase"), op("keep")]);
    expect(n).toMatchObject({ text: "3 ต้องแก้", tone: "bad" });
    expect(n.title).toBe("วันนี้ต้องแก้ 3 แคมเปญ · ปิด 1 · ลดงบ 1 · เพิ่มงบ 1");
  });
  it("ไม่มีต้องปิด = โทนเหลือง · ย้ายงบนับด้วย", () => {
    expect(optimizeNote([op("move"), op("move"), op("increase")])).toMatchObject({ text: "3 ต้องแก้", tone: "near", title: "วันนี้ต้องแก้ 3 แคมเปญ · เพิ่มงบ 1 · ย้ายงบ 2" });
  });
});

describe("creativesNote — ชิ้นที่เริ่มล้า", () => {
  it("นับเฉพาะชิ้นที่ติดธงล้า", () => {
    expect(creativesNote([{ fatigue: true }, { fatigue: true }, { fatigue: false }])).toMatchObject({ text: "2 เริ่มล้า", tone: "near" });
  });
  it("ไม่มีชิ้นล้า = ไม่มีคำ", () => expect(creativesNote([{ fatigue: false }])).toBeNull());
});

describe("syncNote — ดึงค่าแอดล่าสุดเมื่อไร", () => {
  const now = new Date("2026-12-09T10:00:00+07:00");
  it("ข้อมูลจำลอง = ไม่มีคำ (ไม่มีการดึงจริง)", () => {
    expect(syncNote({ source: "mock", status: "ready", lastSuccessAt: "2026-12-09T06:10:00+07:00" }, now)).toBeNull();
  });
  it("ดึงสำเร็จวันนี้ = เวลา", () => {
    expect(syncNote({ source: "meta_pilot", status: "ready", lastSuccessAt: "2026-12-08T23:10:00Z" }, now)).toEqual({ text: "06:10", title: "ดึงค่าแอดสำเร็จล่าสุด 06:10 น." });
  });
  it("ล่าสุดก่อนวันนี้ = วันที่ + โทนเตือน (ข้อมูลเก่า)", () => {
    expect(syncNote({ source: "meta_pilot", status: "ready", lastSuccessAt: "2026-12-07T23:10:00Z" }, now)).toMatchObject({ text: "8 ธ.ค.", tone: "near" });
  });
  it("โหลดพัง = บอกตรงๆ", () => {
    expect(syncNote({ source: "meta_pilot", status: "error", lastSuccessAt: null }, now)).toMatchObject({ text: "ดึงไม่สำเร็จ", tone: "bad" });
  });
  it("ยังโหลดอยู่/ไม่เคยดึง = ไม่มีคำ", () => {
    expect(syncNote({ source: "meta_pilot", status: "loading", lastSuccessAt: null }, now)).toBeNull();
  });
});
