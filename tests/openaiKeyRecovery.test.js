/* key ของ ChatGPT Ads เสียแล้วต้องกู้กลับได้จากหน้าจอ (code review ทั้ง branch 10 ธ.ค.)
   1) วาง key ใหม่ = บัญชีที่ถูกตีว่า expired กลับมาดึงข้อมูล — ไม่ต้องแก้ mapping แล้วกดบันทึก (ปุ่มบันทึกปิดเมื่อไม่มีอะไรเปลี่ยน)
   2) key ตาย (401) = ตี authorization ว่า expired ด้วย — liveTeamAccounts จะข้ามไปใช้ key ที่ยังใช้ได้ ไม่ล้มการบันทึกทั้งก้อนซ้ำทุกครั้ง */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { revivedConnectionPatch } from "../supabase/functions/_shared/openaiKeyConnect.js";
import { authorizationFailureStatus } from "../supabase/functions/_shared/adsSyncJob.js";
import { checkOpenAiEvents } from "../supabase/functions/_shared/openaiEventCheck.js";

const fn = (name) => readFileSync(join(import.meta.dirname, "..", "supabase", "functions", name, "index.ts"), "utf8");

describe("กู้บัญชีหลังวาง key ใหม่", () => {
  it("revivedConnectionPatch ชี้ connection ไปที่ key ใหม่และล้างสถานะเสีย", () => {
    expect(revivedConnectionPatch({ authorizationId: "auth-new" })).toEqual({
      authorization_id: "auth-new", status: "connected", last_error_code: null, last_error_at: null,
    });
  });
  it("ads-key-connect ฟื้นเฉพาะ connection openai ที่ expired ของบัญชีที่ key นี้ยืนยัน", () => {
    const src = fn("ads-key-connect");
    expect(src).toMatch(/from\("ad_connections"\)\s*\.update\(revivedConnectionPatch\(/);
    expect(src).toContain('.eq("provider", "openai")');
    expect(src).toContain('.eq("external_account_id", account.id)');
    expect(src).toContain('.eq("status", "expired")');
  });
});

describe("key ตายแล้วไม่ถูกเลือกซ้ำ", () => {
  it("authorizationFailureStatus: เฉพาะ OPENAI_KEY_INVALID = expired", () => {
    expect(["OPENAI_KEY_INVALID", "OPENAI_RATE_LIMIT", "OPENAI_UNAVAILABLE", "META_TOKEN_INVALID", "SYNC_WRITE_FAILED"].map(authorizationFailureStatus))
      .toEqual(["expired", null, null, null, null]);
  });
  it("checkOpenAiEvents บอก authorization ที่ทำให้ยกเลิก (ไม่ใส่ใน abortAt ที่ส่งกลับหน้าเว็บ)", async () => {
    const row = { provider: "openai", brand_id: "b1", external_account_id: "adacct_1", timezone: "Asia/Bangkok", authorization_id: "a2", config: { leadEvent: "contact_line_clicked" } };
    const out = await checkOpenAiEvents({
      plan: { promotions: [], upserts: [row], disable: [], errors: [] }, existing: [], liveAuthIds: new Set(["a2"]),
      now: new Date("2026-12-10T03:00:00Z"), decryptFor: vi.fn(async () => "KEY"),
      fetchEvents: vi.fn(async () => { throw Object.assign(new Error("x"), { code: "OPENAI_KEY_INVALID", status: 401 }); }),
    });
    expect(out.abortCode).toBe("OPENAI_KEY_INVALID");
    expect(out.abortAuthorizationId).toBe("a2");
    expect(out.abortAt).toEqual({ brandId: "b1", accountId: "adacct_1" });
  });
  it("ads-sync ตี authorization ว่า expired ตอน key ตาย", () => {
    const src = fn("ads-sync");
    expect(src).toMatch(/authorizationFailureStatus\(code\)/);
    expect(src).toMatch(/from\("ad_provider_authorizations"\)\s*\.update\(\{ status: authStatus \}\)\s*\.eq\("id", authorizationId\)/);
  });
  it("ads-connections ตี authorization ว่า expired เมื่อการตรวจเหตุการณ์เจอ key ตาย", () => {
    const src = fn("ads-connections");
    expect(src).toMatch(/authorizationFailureStatus\(checked\.abortCode\)/);
    expect(src).toMatch(/\.eq\("id", checked\.abortAuthorizationId\)/);
  });
});
