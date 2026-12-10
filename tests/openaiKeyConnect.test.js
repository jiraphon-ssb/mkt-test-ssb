import { describe, expect, it } from "vitest";
import { cleanApiKey, keyAuthorizationRow, keyAuthorizedAccountRow } from "../supabase/functions/_shared/openaiKeyConnect.js";

describe("openaiKeyConnect (pure)", () => {
  it("cleanApiKey ตัดขอบ และปฏิเสธของที่ไม่ใช่ key", () => {
    expect(cleanApiKey("  abcdefghijklmnopqrstuvwxyz\n")).toBe("abcdefghijklmnopqrstuvwxyz");
    for (const bad of [null, 123, "", "short", "has space inside the key value", "x".repeat(401)])
      expect(() => cleanApiKey(bad)).toThrowError(expect.objectContaining({ code: "API_KEY_INVALID" }));
  });
  it("แถวที่เก็บไม่มี key ดิบ และบัญชีหยุดอยู่ยังผูกได้", () => {
    const account = { id: "adacct_1", name: "TD", currency: "THB", timezone: "Asia/Bangkok", status: "paused" };
    const auth = keyAuthorizationRow({ userId: "u1", account, encrypted: { ciphertext: "CT", iv: "IV" }, now: "2026-12-10T03:00:00.000Z" });
    expect(auth).toEqual({ provider: "openai", user_id: "u1", provider_user_id: "adacct_1", provider_user_name: "TD", token_ciphertext: "CT", token_iv: "IV",
      scopes: [], expires_at: null, status: "connected", last_verified_at: "2026-12-10T03:00:00.000Z" });
    expect(keyAuthorizedAccountRow({ authorizationId: "a1", account })).toEqual({ authorization_id: "a1", external_account_id: "adacct_1", account_name: "TD", account_status: null, currency: "THB", timezone: "Asia/Bangkok" });
  });
});
