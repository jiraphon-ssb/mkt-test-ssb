import { describe, expect, it } from "vitest";
import { assertTokenProvider, remoteRevokeKind } from "../supabase/functions/_shared/tokenProvider.js";

describe("assertTokenProvider", () => {
  it("provider ตรง = ผ่าน", () => expect(() => assertTokenProvider({ provider: "meta" }, "meta")).not.toThrow());
  it.each([[{ provider: "openai" }, "meta"], [{ provider: "google" }, "meta"], [{}, "meta"], [null, "openai"]])(
    "ไม่ตรงหรือไม่มี = TOKEN_PROVIDER_MISMATCH", (auth, want) => {
      expect(() => assertTokenProvider(auth, want)).toThrowError(expect.objectContaining({ code: "TOKEN_PROVIDER_MISMATCH" }));
    });
});
describe("remoteRevokeKind", () => {
  it("openai และ provider ที่ไม่รู้จักไม่ยิงออกนอก", () => {
    expect(["meta", "google", "openai", "tiktok", undefined].map(remoteRevokeKind)).toEqual(["meta", "google", "none", "none", "none"]);
  });
});
