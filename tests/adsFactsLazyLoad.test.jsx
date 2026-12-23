// @vitest-environment jsdom
/* โหลดค่าแอดตามช่วงที่หน้าใช้ (ตรวจการโหลด 10 ธ.ค. 69: เดิมทุกหน้าโหลด 200 วัน 29k แถว ~15 MB ก่อนแสดงอะไรได้)
   สัญญา: โหลดเริ่มต้นแค่ที่ "เดือนนี้ + เทียบเดือนก่อน" ต้องใช้ · หน้าที่ขอช่วงเก่ากว่า โหลดเพิ่มเฉพาะส่วนที่ขาด
   ระหว่างยังโหลดส่วนที่ขาด หน้านั้นต้องเห็นสถานะ "loading" — ห้ามคิดตัวเลขจากข้อมูลครึ่งๆ กลางๆ
   วันแรกที่มีค่าแอด (summary.from) ต้องเป็นวันจริงจากฐาน ไม่ใช่วันแรกที่บังเอิญโหลดมา */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

const calls = { facts: [], first: [], creatives: [], media: 0 };
const gate = { hold: null, media: null, creatives: null, images: null };
vi.mock("../src/foundation/data/apiClient.js", () => ({ apiClient: { ads: {
  connections: async () => [{ id: "c1", provider: "meta", brand_id: "b_td", status: "active", external_account_id: "act_1", last_success_at: "2026-12-10T00:40:00Z" }],
  facts: async (range) => {
    calls.facts.push(range);
    if (gate.hold) await gate.hold;
    return [{ connection_id: "c1", fact_date: range.from, level: "ad", ad_id: `a_${range.from}`, spend: 10 }];
  },
  firstFactDate: async (args) => { calls.first.push(args); return "2026-06-18"; },
  creatives: async (opts) => { calls.creatives.push(opts ?? {}); return gate.creatives ?? [{ connection_id: "c1", external_ad_id: "a_2026-11-01", provider: "meta", name: "ชิ้น 1", format: "image" }]; },
  creativeMedia: async () => {
    calls.media += 1;
    if (gate.media) await gate.media;
    return gate.images ?? [{ connection_id: "c1", external_ad_id: "a_2026-11-01", media_assets: [{ type: "image", thumbnailUrl: "https://x/a.jpg" }] }];
  },
  businessFacts: async () => [], salesGoals: async () => [], goalOverrides: async () => [],
} } }));
vi.mock("../src/foundation/auth/AuthContext.jsx", () => ({ useAuth: () => ({ user: { role: "staff" }, demo: false }) }));
vi.mock("../src/modules/marketing/useMkt.jsx", () => ({ useApp: () => ({ data: { cards: [] } }) }));

beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 10, 10, 0, 0)); });
afterAll(() => { vi.useRealTimers(); });

let mod;
beforeEach(async () => {
  gate.creatives = gate.images = null;
  calls.facts = []; calls.first = []; calls.creatives = []; calls.media = 0; gate.hold = null; gate.media = null;
  vi.resetModules();
  mod = await import("../src/modules/marketing/ads/useAdsData.js");
});

const ready = async (result) => waitFor(() => expect(result.current.pilot.status).toBe("ready"));

describe("useAdsData — โหลดเท่าที่ใช้", () => {
  it("เปิดหน้าครั้งแรก = โหลดตั้งแต่ต้นเดือนก่อน ไม่ใช่ 200 วัน", async () => {
    const { result } = renderHook(() => mod.useAdsData());
    await ready(result);
    expect(calls.facts).toEqual([{ from: "2026-11-01", to: "2026-12-10" }]);
  });

  it("วันแรกที่มีค่าแอด = วันจริงจากฐาน (ในหน้าต่าง 200 วัน) ไม่ใช่วันแรกที่โหลด", async () => {
    const { result } = renderHook(() => mod.useAdsData());
    await ready(result);
    expect(result.current.pilot.summary.from).toBe("2026-06-18");
    expect(calls.first).toEqual([{ from: "2026-05-25" }]);
  });

  it("หน้าที่ขอช่วงเก่ากว่า: ระหว่างโหลดส่วนที่ขาด = loading · โหลดเฉพาะส่วนที่ขาด แล้วรวมกัน", async () => {
    const base = renderHook(() => mod.useAdsData());
    await ready(base.result);
    let release;
    gate.hold = new Promise((r) => { release = r; });
    const older = renderHook(() => mod.useAdsData({ needFrom: "2026-09-01" }));
    await waitFor(() => expect(calls.facts).toHaveLength(2));
    expect(calls.facts[1]).toEqual({ from: "2026-09-01", to: "2026-10-31" });
    expect(older.result.current.pilot.status).toBe("loading");
    expect(base.result.current.pilot.status).toBe("ready");   // หน้าที่ข้อมูลพอแล้วไม่ต้องกระพริบกลับเป็นโหลด
    await act(async () => { release(); });
    await ready(older.result);
    expect(older.result.current.cards.map((c) => c.fact_date).sort()).toEqual(["2026-09-01", "2026-11-01"]);
  });

  it("หลายหน้าขอพร้อมกันตอนเปิด (แถบนำทาง + หน้า 30 วัน) = โหลดรอบเดียวตั้งแต่วันที่เก่าสุด ไม่ต่อเป็นสองรอบ", async () => {
    const { result } = renderHook(() => { mod.useAdsData(); return mod.useAdsData({ needFrom: "2026-10-09" }); });
    await ready(result);
    expect(calls.facts).toEqual([{ from: "2026-10-09", to: "2026-12-10" }]);
  });

  it("หน้าที่ขอช่วงเก่ากว่ามาทีหลังระหว่างโหลดรอบแรก (หน้า lazy) = ยิงส่วนที่ขาดทันทีคู่ขนาน ไม่รอรอบแรกจบ", async () => {
    let release;
    gate.hold = new Promise((r) => { release = r; });
    const nav = renderHook(() => mod.useAdsData());
    await waitFor(() => expect(calls.facts).toHaveLength(1));
    const page = renderHook(() => mod.useAdsData({ needFrom: "2026-10-09" }));
    await waitFor(() => expect(calls.facts).toHaveLength(2));   // ยิงก่อนรอบแรกตอบกลับ
    expect(calls.facts[1]).toEqual({ from: "2026-10-09", to: "2026-10-31" });
    await act(async () => { release(); });
    await ready(page.result);
    await ready(nav.result);
    expect(calls.facts).toHaveLength(2);
    expect(page.result.current.cards.map((c) => c.fact_date).sort()).toEqual(["2026-10-09", "2026-11-01"]);
  });

  it("ขอช่วงที่มีแล้ว = ไม่โหลดซ้ำ", async () => {
    const { result } = renderHook(() => mod.useAdsData({ needFrom: "2026-11-15" }));
    await ready(result);
    renderHook(() => mod.useAdsData({ needFrom: "2026-11-20" }));
    expect(calls.facts).toHaveLength(1);
  });

  it("ขอเก่ากว่าหน้าต่าง 200 วัน = ตัดที่ขอบหน้าต่าง (เหมือนเดิม)", async () => {
    const { result } = renderHook(() => mod.useAdsData({ needFrom: "2025-01-01" }));
    await ready(result);
    expect(calls.facts).toEqual([{ from: "2026-05-25", to: "2026-12-10" }]);
  });

  it("โหลดใหม่หลังดึงข้อมูล (force) = คงช่วงที่เคยโหลดไว้ ไม่หดกลับ", async () => {
    const { result } = renderHook(() => mod.useAdsData({ needFrom: "2026-09-01" }));
    await ready(result);
    calls.facts = [];
    await act(async () => { await mod.loadPilotFacts({ force: true }); });
    expect(calls.facts).toEqual([{ from: "2026-09-01", to: "2026-12-10" }]);
  });
});

it("ไม่ใช้ snapshot ค้างเมื่อเกินห้านาที และไม่สลับเป็น mock ใน session จริง", async () => {
  localStorage.setItem("ssb.ads.source", "mock");
  const mounted = renderHook(() => mod.useAdsData());
  await ready(mounted.result);
  expect(mounted.result.current.source).toBe("meta_pilot");
  mounted.unmount();
  try {
    const before = Date.now();
    await mod.loadPilotFacts();
    expect(calls.facts).toHaveLength(1);
    vi.setSystemTime(before + mod.PILOT_CACHE_MS + 1);
    await mod.loadPilotFacts();
    expect(calls.facts).toHaveLength(2);
    vi.setSystemTime(before);
  } finally { localStorage.removeItem("ssb.ads.source"); }
});

it("โหลดใหม่หลังซิงก์ไม่รอคำขอเดิมและไม่รับผลเก่าที่ตามมาทีหลัง", async () => {
  let release;
  gate.hold = new Promise((resolve) => { release = resolve; });
  const slow = mod.loadPilotFacts();
  await Promise.resolve();
  gate.hold = null;
  const fresh = await mod.loadPilotFacts({ force: true });
  release();
  await slow;
  expect(calls.facts).toHaveLength(2);
  expect(await mod.loadPilotFacts()).toBe(fresh);
});

describe("useAdsData — ภาพครีเอทีฟโหลดแยก เฉพาะหน้าที่ใช้ภาพ", () => {
  const assetOf = (result) => result.current.cards.find((c) => c.ad_id === "a_2026-11-01")?.creative_data;

  it("รหัสเก่าเรียงหลังรหัสใหม่ ต้องใช้รายละเอียดและภาพชุดใหม่จากแถวเดียวกัน", async () => {
    const ad = { connection_id: "c1", external_ad_id: "a_2026-11-01", effective_story_id: "1_2" };
    const current = { ...ad, external_creative_id: "100", media_refreshed_at: "2026-12-10T01:00:00Z", effective_status: "ACTIVE" };
    const old = { ...ad, external_creative_id: "900", media_refreshed_at: "2026-11-04T01:00:00Z", effective_status: "PAUSED" };
    gate.creatives = [current, old];
    const album = Array.from({ length: 10 }, (_, i) => ({ type: "image", imageUrl: `https://x/new-${i}.jpg` }));
    gate.images = [{ ...current, media_assets: album }, { ...old, media_assets: [{ imageUrl: "https://x/expired.jpg" }] }];
    const { result } = renderHook(() => mod.useAdsData({ media: true }));
    await ready(result);
    await waitFor(() => expect(assetOf(result)).toMatchObject({ creativeId: "100", status: "ACTIVE", media: album }));

    // creative_id คงเดิม แต่ซิงก์อัตโนมัติได้ลิงก์ใหม่ ต้องไม่ใช้ภาพจาก cache รอบก่อน
    gate.creatives = [{ ...current, media_refreshed_at: "2026-12-10T03:05:00Z" }, old];
    const updated = [{ imageUrl: "https://x/refreshed.jpg" }];
    gate.images = [{ ...current, media_assets: updated }];
    const before = Date.now();
    try {
      vi.setSystemTime(before + mod.PILOT_CACHE_MS + 1);
      await act(async () => { await mod.loadPilotFacts(); });
      await waitFor(() => expect(assetOf(result).media).toEqual(updated));
      expect(calls.media).toBe(2);
    } finally { vi.setSystemTime(before); }
  });

  it("เมื่อภาพรุ่นใหม่ยังไม่มา ไม่สวมรูปของ creative เก่าให้โฆษณาเดียวกัน", async () => {
    const ad = { connection_id: "c1", external_ad_id: "a_2026-11-01" };
    const old = { ...ad, external_creative_id: "100", media_refreshed_at: null };
    gate.creatives = [old, { ...ad, external_creative_id: "200", media_refreshed_at: "2026-12-10T01:00:00Z" }];
    gate.images = [{ ...old, media_assets: [{ imageUrl: "https://x/expired.jpg" }] }];
    const { result } = renderHook(() => mod.useAdsData({ media: true }));
    await ready(result);
    await waitFor(() => expect(assetOf(result)).toMatchObject({ creativeId: "200", mediaPending: false, media: [] }));
  });

  it("หน้าที่ไม่ใช้ภาพ (ภาพรวม · แถบนำทาง) = ไม่โหลดภาพ · ข้อมูลครีเอทีฟไม่มีคอลัมน์ภาพ", async () => {
    const { result } = renderHook(() => mod.useAdsData());
    await ready(result);
    expect(calls.creatives).toEqual([{ media: false }]);
    expect(calls.media).toBe(0);
  });

  it("หน้าที่ใช้ภาพ = โหลดภาพครั้งเดียว · ระหว่างรอ mediaPending · ได้แล้วภาพขึ้นในการ์ด", async () => {
    let release;
    gate.media = new Promise((r) => { release = r; });
    const a = renderHook(() => mod.useAdsData({ media: true }));
    renderHook(() => mod.useAdsData({ media: true }));
    await ready(a.result);
    expect(assetOf(a.result)).toMatchObject({ mediaPending: true, media: [] });
    expect(a.result.current.pilot.mediaStatus).toBe("loading");
    await act(async () => { release(); });
    await waitFor(() => expect(a.result.current.pilot.mediaStatus).toBe("ready"));
    expect(assetOf(a.result)).toMatchObject({ mediaPending: false, media: [{ thumbnailUrl: "https://x/a.jpg" }] });
    expect(calls.media).toBe(1);
  });

  it("โหลดใหม่หลังดึงข้อมูล = โหลดภาพใหม่ (โฆษณาใหม่จะได้มีภาพ) · ระหว่างนั้นภาพเดิมไม่หาย", async () => {
    const { result } = renderHook(() => mod.useAdsData({ media: true }));
    await waitFor(() => expect(result.current.pilot.mediaStatus).toBe("ready"));
    let release;
    gate.media = new Promise((r) => { release = r; });
    await act(async () => { await mod.loadPilotFacts({ force: true }); });
    await waitFor(() => expect(calls.media).toBe(2));
    expect(assetOf(result)).toMatchObject({ mediaPending: false, media: [{ thumbnailUrl: "https://x/a.jpg" }] });
    await act(async () => { release(); });
    await waitFor(() => expect(result.current.pilot.mediaStatus).toBe("ready"));
  });
});
