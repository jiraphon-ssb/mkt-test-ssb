/* กันข้อมูลเดโมทับข้อมูลจริง (อาร์ตอนุมัติ 10 ธ.ค. 69)
   ต่อฐานไม่ติดตอนเปิดแอป → load() คืนข้อมูลเดโม (buildSeed) ให้จอไม่ขาว
   แต่ mkt_save_state = ลบทุกแถวแล้ว insert ใหม่จาก payload ทั้งก้อน → ถ้ายอมให้บันทึก ข้อมูลจริงหายหมด
   กติกา: boot ไม่สำเร็จ = อ่านอย่างเดียว ห้ามยิง mkt_save_state ทุกทาง (save · reset · import) จนกว่าจะโหลดหน้าใหม่ */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = { configured: true, rpc: vi.fn() };
vi.mock("../src/foundation/data/supabaseClient.js", () => ({
  get isSupabaseConfigured() { return db.configured; },
  get supabase() { return db.configured ? { rpc: db.rpc } : null; },
}));

const realState = { cards: [{ id: "c1", title: "งานจริง" }], brands: [{ id: "b_td", name: "TEAMDEE" }] };
const fresh = async () => { vi.resetModules(); return import("../src/modules/marketing/data/supabaseStore.js"); };
const saves = () => db.rpc.mock.calls.filter(([name]) => name === "mkt_save_state");

beforeEach(() => { vi.useFakeTimers(); db.configured = true; db.rpc.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

describe("boot ไม่สำเร็จ = อ่านอย่างเดียว", () => {
  beforeEach(() => { db.rpc.mockImplementation(async (name) => name === "mkt_load_state" ? Promise.reject(new TypeError("Failed to fetch")) : { error: null }); });

  it("ยังเปิดดูได้ (ข้อมูลเดโม) แต่ save ไม่ยิง mkt_save_state", async () => {
    const m = await fresh();
    await expect(m.bootstrapSupabase()).rejects.toThrow();
    const data = m.store.load();
    expect(data.cards.length).toBeGreaterThan(0);
    m.store.save({ ...data, cards: data.cards.slice(1) });
    await vi.advanceTimersByTimeAsync(1000);
    expect(saves()).toHaveLength(0);
    expect(m.storeReadOnly()).toBe(true);
  });
  it("reset / import ก็ไม่ยิง", async () => {
    const m = await fresh();
    await m.bootstrapSupabase().catch(() => {});
    m.store.reset();
    m.store.import(JSON.stringify(realState));
    await vi.advanceTimersByTimeAsync(1000);
    expect(saves()).toHaveLength(0);
  });
  it("mkt_load_state ตอบ error (ไม่ใช่เน็ตหลุด) ก็นับว่าไม่สำเร็จ", async () => {
    db.rpc.mockImplementation(async (name) => name === "mkt_load_state" ? { data: null, error: { message: "permission denied" } } : { error: null });
    const m = await fresh();
    await m.bootstrapSupabase().catch(() => {});
    m.store.save(m.store.load());
    await vi.advanceTimersByTimeAsync(1000);
    expect(saves()).toHaveLength(0);
    expect(m.storeReadOnly()).toBe(true);
  });
});

describe("ทางปกติยังบันทึกได้", () => {
  it("boot สำเร็จ → save ยิง mkt_save_state ครั้งเดียวหลัง debounce · ไม่อ่านอย่างเดียว", async () => {
    db.rpc.mockImplementation(async (name) => name === "mkt_load_state" ? { data: realState, error: null } : { error: null });
    const m = await fresh();
    await m.bootstrapSupabase();
    expect(m.storeReadOnly()).toBe(false);
    m.store.save({ ...m.store.load(), cards: [] });
    m.store.save({ ...m.store.load(), cards: [{ id: "c2" }] });
    await vi.advanceTimersByTimeAsync(1000);
    expect(saves()).toHaveLength(1);
    expect(saves()[0][1].payload.cards).toEqual([{ id: "c2" }]);
  });
  it("ไม่ได้ใส่คีย์ (โหมดเดโมตั้งใจ) = ไม่ขึ้นแถบอ่านอย่างเดียว และไม่ยิงอะไร", async () => {
    db.configured = false;
    const m = await fresh();
    expect(await m.bootstrapSupabase()).toBe(false);
    expect(m.storeReadOnly()).toBe(false);
    m.store.save(m.store.load());
    await vi.advanceTimersByTimeAsync(1000);
    expect(db.rpc).not.toHaveBeenCalled();
  });
});
