/* ads-sync เก็บ snapshot งบแคมเปญ (แผน Optimize งาน 3) — db/fetch ปลอม ไม่ยิง Meta จริง */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { shouldSyncBudgets, syncCampaignBudgets } from "../supabase/functions/_shared/adsBudgetSync.js";
import { normalizeCampaignBudgets } from "../supabase/functions/_shared/metaBudgets.js";
import { SYNC_PUBLIC_CODES } from "../supabase/functions/_shared/adsSyncJob.js";

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/meta-budgets/${name}.json`, import.meta.url), "utf8"));
const NOW = new Date("2026-12-11T01:12:00.000Z");
const connection = { id: "c0ffee00-0000-4000-8000-000000000001", external_account_id: "act_1033951690519268", config: {} };

function fakeFetch({ campaigns = fixture("campaigns"), adsets = fixture("adsets"), fail = null } = {}) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: String(url), method: init?.method ?? "GET" });
    const path = new URL(url).pathname;
    if (fail && path.endsWith(fail.edge)) return { ok: false, status: fail.status, json: async () => ({ error: fail.error }) };
    const body = path.endsWith("/campaigns") ? campaigns : path.endsWith("/adsets") ? adsets : { data: [] };
    return { ok: true, status: 200, json: async () => body };
  };
  fn.calls = calls;
  return fn;
}

function fakeDb(existing = [], { readError = null, insertError = null } = {}) {
  const inserted = [];
  const reads = [];
  const query = (table) => {
    const q = {
      select() { return q; }, eq(col, val) { reads.push([table, "eq", col, val]); return q; }, gte(col, val) { reads.push([table, "gte", col, val]); return q; },
      order() { return q; },
      then(resolve, reject) { return Promise.resolve({ data: readError ? null : existing, error: readError }).then(resolve, reject); },
      insert(rows) { inserted.push(...rows.map((r) => ({ table, ...r }))); return Promise.resolve({ error: insertError }); },
    };
    return q;
  };
  return { inserted, reads, from: query };
}

const sync = (db, fetch) => syncCampaignBudgets({ db, connection, token: "t", version: "v23.0", fetch, sleep: async () => {}, now: NOW });
const current = normalizeCampaignBudgets({ campaigns: fixture("campaigns").data, adsets: fixture("adsets").data, observedAt: "2026-12-11T00:30:00.000Z" })   // วันเดียวกับ NOW (เวลาไทย) — เทสเรื่องเปลี่ยน/ไม่เปลี่ยน
  .map((r) => ({ ...r, connection_id: connection.id }));

describe("syncCampaignBudgets", () => {
  it("ครั้งแรก (ยังไม่มีอะไร) = เขียนทุกแคมเปญ พร้อม connection_id และ observed_at ของรอบนี้", async () => {
    const db = fakeDb([]);
    const result = await sync(db, fakeFetch());
    expect(result).toEqual({ written: 6, unchanged: 0, error: null });
    expect(db.inserted.every((r) => r.table === "ad_campaign_budgets" && r.connection_id === connection.id && r.observed_at === NOW.toISOString())).toBe(true);
    expect(db.reads).toContainEqual(["ad_campaign_budgets", "eq", "connection_id", connection.id]);
  });

  it("งบเท่าเดิม ความถี่เท่าเดิม = ไม่เขียน · งบเปลี่ยน = เขียนเฉพาะตัวนั้น", async () => {
    const changed = fixture("campaigns");
    changed.data[0].daily_budget = "60000";
    const db = fakeDb(current);
    const result = await sync(db, fakeFetch({ campaigns: changed }));
    expect(result).toEqual({ written: 1, unchanged: 5, error: null });
    expect(db.inserted[0]).toMatchObject({ campaign_id: "120200000000000001", daily_budget: 600 });
  });

  /* รีวิวท้ายงาน: เขียนเฉพาะตอนเปลี่ยน = แคมเปญนิ่งไม่มีแถวใหม่หลายวัน → หน้าเว็บหลุดเป็น "ยังไม่มีงบ" และบอกไม่ได้ว่าวันนี้ดึงสำเร็จไหม
     แก้: แถวล่าสุดเป็นของวันก่อน (เวลาไทย) = เขียนวันละแถวแม้เท่าเดิม → observed_at ล่าสุด = วันที่ดึงสำเร็จจริง */
  it("แถวล่าสุดเป็นของเมื่อวาน (เวลาไทย) = เขียนใหม่ทุกแคมเปญแม้งบเท่าเดิม · วันเดียวกัน = ไม่เขียน", async () => {
    const yesterday = current.map((r) => ({ ...r, observed_at: new Date(NOW.getTime() - 86_400_000).toISOString() }));
    expect(await sync(fakeDb(yesterday), fakeFetch())).toEqual({ written: 6, unchanged: 0, error: null });
    const sameDay = current.map((r) => ({ ...r, observed_at: new Date(NOW.getTime() - 3_600_000).toISOString() }));
    expect(await sync(fakeDb(sameDay), fakeFetch())).toEqual({ written: 0, unchanged: 6, error: null });
  });

  it("ใช้แถวล่าสุดของแต่ละแคมเปญเป็นตัวเทียบ (ไม่ใช่แถวเก่า)", async () => {
    const older = { ...current[0], daily_budget: 300, observed_at: "2026-12-01T01:10:00.000Z" };
    const db = fakeDb([older, current[0], ...current.slice(1)]);
    expect((await sync(db, fakeFetch())).written).toBe(0);
  });

  it("ความถี่ขยับ ≥ 0.05 = เขียนแถวใหม่ · ขยับน้อยกว่านั้น = ไม่เขียน", async () => {
    const small = current.map((r) => (r.campaign_id === "120200000000000002" ? { ...r, frequency_7d: 4.94 } : r));
    expect((await sync(fakeDb(small), fakeFetch())).written).toBe(0);
    const big = current.map((r) => (r.campaign_id === "120200000000000002" ? { ...r, frequency_7d: 4.5 } : r));
    const db = fakeDb(big);
    expect((await sync(db, fakeFetch())).written).toBe(1);
    expect(db.inserted[0].campaign_id).toBe("120200000000000002");
  });

  it("แคมเปญเปลี่ยนชื่อ id เดิม = แคมเปญเดิม (ไม่เขียนแถวใหม่เพราะชื่อ)", async () => {
    const renamed = fixture("campaigns");
    renamed.data[0].name = "NEW · หว่าน · VDO (ธ.ค.)";
    expect((await sync(fakeDb(current), fakeFetch({ campaigns: renamed }))).written).toBe(0);
  });

  it("Meta ตอบ error = คืน error code ไม่โยน และไม่เขียนอะไร", async () => {
    const db = fakeDb([]);
    const result = await sync(db, fakeFetch({ fail: { edge: "/adsets", status: 400, error: { code: 10, message: "no permission" } } }));
    expect(result.written).toBe(0);
    expect(result.error).toBe("META_PERMISSION");
    expect(db.inserted).toHaveLength(0);
  });

  it("อ่าน/เขียนฐานข้อมูลพัง = BUDGET_SYNC_FAILED ไม่โยน", async () => {
    expect((await sync(fakeDb([], { readError: { message: "x" } }), fakeFetch())).error).toBe("BUDGET_SYNC_FAILED");
    expect((await sync(fakeDb([], { insertError: { message: "x" } }), fakeFetch())).error).toBe("BUDGET_SYNC_FAILED");
  });

  it("ยิง Meta แค่ GET 2 คำขอ (แคมเปญ · ชุดโฆษณา) — ไม่มีคำขอเขียน", async () => {
    const fetch = fakeFetch();
    await sync(fakeDb([]), fetch);
    expect(fetch.calls.map((c) => [c.method, new URL(c.url).pathname])).toEqual([
      ["GET", "/v23.0/act_1033951690519268/campaigns"], ["GET", "/v23.0/act_1033951690519268/adsets"]]);
  });

  it("ดึงงบเฉพาะ Meta และรอบที่ช่วงวันถึงวันนี้ (ก้อน backfill ย้อนหลังไม่ยิงซ้ำ)", () => {
    expect(shouldSyncBudgets({ provider: "meta", rangeTo: "2026-12-11", today: "2026-12-11" })).toBe(true);
    expect(shouldSyncBudgets({ provider: "meta", rangeTo: "2026-11-30", today: "2026-12-11" })).toBe(false);
    expect(shouldSyncBudgets({ provider: "google", rangeTo: "2026-12-11", today: "2026-12-11" })).toBe(false);
    expect(shouldSyncBudgets({ provider: "openai", rangeTo: "2026-12-11", today: "2026-12-11" })).toBe(false);
  });

  it("BUDGET_SYNC_FAILED เป็นรหัสที่หน้าจอรู้จัก", () => expect(SYNC_PUBLIC_CODES.has("BUDGET_SYNC_FAILED")).toBe(true));
});
