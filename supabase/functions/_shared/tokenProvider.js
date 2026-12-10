/* token ที่เก็บใน ad_provider_authorizations ต้องถูกถอดรหัสเมื่อรู้ว่าเป็นของช่องทางไหนเท่านั้น
   (spec 2026-12-10 "ปิดรูเดิมก่อน") — กัน token ของ Google/OpenAI ถูกส่งไป Graph API ของ Meta */

export function assertTokenProvider(authorization, provider) {
  if (!authorization || authorization.provider !== provider) {
    throw Object.assign(new Error("TOKEN_PROVIDER_MISMATCH"), { code: "TOKEN_PROVIDER_MISMATCH" });
  }
}

/** ปลายทางที่ต้องถอนสิทธิ์ตอนตัดการเชื่อม: "meta" | "google" | "none" (ไม่รู้จัก/ไม่มีขั้นถอน = ไม่ยิงออกนอก) */
export function remoteRevokeKind(provider) {
  return provider === "meta" ? "meta" : provider === "google" ? "google" : "none";
}
