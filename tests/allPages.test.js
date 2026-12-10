/* อ่านทุกหน้าแบบ PostgREST (1,000 แถว/คำขอ) — หน้า 1 และ 2 ยิงพร้อมกัน (ตรวจการโหลด 10 ธ.ค. 69: รอจำนวนจากหน้าแรกก่อน = เสีย 1 รอบ ~0.5–0.7 วิ)
   แล้วยิงที่เหลือพร้อมกันตามจำนวนจากหน้าแรก · ผลต้องเรียงตาม offset ไม่ซ้ำ ไม่ขาด */
import { describe, expect, it } from "vitest";
import { allPages } from "../src/foundation/data/paging.js";

const table = (total, page = 3) => {
  const log = [];
  const query = async (offset, opts = {}) => {
    log.push({ offset, count: Boolean(opts.count) });
    const data = Array.from({ length: Math.max(0, Math.min(page, total - offset)) }, (_, i) => offset + i);
    return { data, count: opts.count ? total : null, error: null };
  };
  return { query, log };
};

describe("allPages", () => {
  it("หน้า 1 (ขอจำนวน) กับหน้า 2 ยิงพร้อมกัน แล้วที่เหลือตามจำนวน · ได้ครบเรียงถูก", async () => {
    const t = table(10);
    const rows = await allPages(t.query, { page: 3 });
    expect(rows).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(t.log.slice(0, 2)).toEqual([{ offset: 0, count: true }, { offset: 3, count: false }]);
    expect(t.log.map((l) => l.offset).sort((a, b) => a - b)).toEqual([0, 3, 6, 9]);
  });
  it("มีหน้าเดียว = หน้า 2 ว่าง ไม่พัง ไม่ซ้ำ", async () => {
    const t = table(2);
    expect(await allPages(t.query, { page: 3 })).toEqual([0, 1]);
  });
  it("จำนวนหาย = ได้แค่หน้าที่ยิงไปแล้ว (เหมือนเดิม: ไม่พัง)", async () => {
    const query = async (offset) => ({ data: offset === 0 ? [1, 2, 3] : [4], count: null, error: null });
    expect(await allPages(query, { page: 3 })).toEqual([1, 2, 3, 4]);
  });
  it("หน้าไหนพัง = โยน error", async () => {
    const query = async (offset) => (offset === 3 ? { data: null, error: new Error("boom") } : { data: [0, 1, 2], count: 9, error: null });
    await expect(allPages(query, { page: 3 })).rejects.toThrow("boom");
  });
  it("cap = ไม่อ่านเกินจำนวนที่กำหนด", async () => {
    const t = table(100);
    const rows = await allPages(t.query, { page: 3, cap: 7 });
    expect(rows).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
