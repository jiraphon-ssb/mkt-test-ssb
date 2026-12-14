/* ห้ามใช้ข้อมูลตัวอย่างเป็นข้อมูลสำรองเมื่อฐานจริงไม่พร้อม */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = { configured: true, rpc: vi.fn() };
vi.mock("../src/foundation/data/supabaseClient.js", () => ({
  get isSupabaseConfigured() { return db.configured; },
  get supabase() { return db.configured ? { rpc: db.rpc } : null; },
}));

const realState = { settings: { ads_control: { rules: { staleHours: 26 } } }, profiles: [], channels: [], status_history: [], review_actions: [],
  attachments: [], card_notes: [], reference_links: [], size_presets: [], shot_types: [], scheduler_tools: [], video_lengths: [], cards: [{ id: "c1", title: "งานจริง" }], brands: [{ id: "b_td", name: "TEAMDEE" }] };
const fresh = async () => { vi.resetModules(); return import("../src/modules/marketing/data/supabaseStore.js"); };
const saves = () => db.rpc.mock.calls.filter(([name]) => name === "mkt_save_state");

beforeEach(() => { vi.useFakeTimers(); db.configured = true; db.rpc.mockReset(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("boot ไม่สำเร็จ = อ่านอย่างเดียว", () => {
  beforeEach(() => { db.rpc.mockImplementation(async (name) => name === "mkt_load_state" ? Promise.reject(new TypeError("Failed to fetch")) : { error: null }); });

  it("ไม่สร้างเดโมและไม่ยิง mkt_save_state", async () => {
    const m = await fresh();
    await expect(m.bootstrapSupabase()).rejects.toThrow();
    const data = m.store.load();
    expect(data.cards).toEqual([]);
    expect(data.brands).toEqual([]);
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
    vi.stubEnv("VITE_AUTH_MODE", "mock");
    vi.stubEnv("MODE", "demo");
    const m = await fresh();
    expect(await m.bootstrapSupabase()).toBe(false);
    expect(m.storeReadOnly()).toBe(false);
    m.store.save(m.store.load());
    await vi.advanceTimersByTimeAsync(1000);
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

it("โหมดจริงขาดคีย์เชื่อมต่อ เปิดข้อมูลว่างแบบอ่านอย่างเดียว", async () => {
  db.configured = false;
  vi.stubEnv("VITE_AUTH_MODE", "supabase");
  vi.stubEnv("MODE", "production");
  const m = await fresh();
  expect(m.storeReadOnly()).toBe(true);
  expect(m.store.load().cards).toEqual([]);
  expect(await m.store.save(m.store.load())).toBe(false);
  expect(db.rpc).not.toHaveBeenCalled();
});

it("ฐานจริงว่างใช้ข้อมูลจริงตามที่ได้รับ เปิดหน้าและรีเซ็ตไม่สร้าง seed หรือเขียนทับ", async () => {
  db.rpc.mockResolvedValue({ data: { ...realState, cards: [], profiles: [] }, error: null });
  const m = await fresh();
  await m.bootstrapSupabase();
  expect(m.store.load()).toMatchObject({ cards: [], profiles: [], ad_budgets: [], brands: realState.brands });
  expect(m.store.reset().cards).toEqual([]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(db.rpc.mock.calls).toEqual([["mkt_load_state"]]);
});

it("โหลดเสียรูปแบบไม่อนุญาตให้บันทึกการตั้งค่า", async () => {
  db.rpc.mockResolvedValue({ data: {}, error: null });
  const m = await fresh();
  await expect(m.bootstrapSupabase()).rejects.toThrow("MARKETING_LOAD_INVALID");
  await expect(m.store.saveAdsControl({})).rejects.toThrow("MARKETING_NOT_READY");
  expect(db.rpc).toHaveBeenCalledTimes(1);
});

it("บันทึกกฎผ่าน RPC เฉพาะ รอผลก่อนแก้ cache และไม่ให้การบันทึกบอร์ดเก่าทับกฎ", async () => {
  db.rpc.mockResolvedValueOnce({ data: realState, error: null });
  const { store } = await fresh();
  await store.boot("u1");
  const board = store.save({ ...store.load(), cards: [] });
  const control = { rules: { staleHours: 33 } };
  db.rpc.mockResolvedValueOnce({ error: new Error("HTTP 500") });
  await expect(store.saveAdsControl(control)).rejects.toThrow("HTTP 500");
  expect(store.load().settings.ads_control.rules.staleHours).toBe(26);
  db.rpc.mockResolvedValueOnce({ data: control, error: null });
  await store.saveAdsControl(control);
  expect(db.rpc).toHaveBeenLastCalledWith("mkt_save_ads_control", { p_expected: realState.settings.ads_control, p_control: control });
  expect(store.load().settings.ads_control.rules.staleHours).toBe(33);
  db.rpc.mockResolvedValueOnce({ error: null });
  await vi.advanceTimersByTimeAsync(450);
  await expect(board).resolves.toBe(true);
  expect(saves()[0][1].payload.settings).not.toHaveProperty("ads_control");
});

it("ผลโหลดเก่าที่มาถึงหลังเปลี่ยนผู้ใช้จะไม่เปลี่ยนข้อมูลบนหน้าจอ", async () => {
  let release;
  db.rpc.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }))
    .mockResolvedValueOnce({ data: { ...realState, cards: [] }, error: null });
  const { store } = await fresh();
  const slow = store.boot("old");
  await store.boot("new");
  release({ data: realState, error: null });
  await slow;
  expect(store.load().cards).toEqual([]);
});
