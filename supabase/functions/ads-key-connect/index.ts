/* ads-key-connect — team_lead วาง API key ของ ChatGPT Ads (OpenAI) · ตรวจกับ GET /ad_account · เข้ารหัสแล้วเก็บ
   key ดิบอยู่ในตัวแปร apiKey เท่านั้น: ส่งให้ fetchOpenAi + encryptToken แล้วทิ้ง · ไม่ลง response / log / error / คอลัมน์อื่น */
import { corsHeaders, encryptToken, json, requireTeamLead } from "../_shared/adsOAuth.ts";
import { accountRequest, accountFromPayload, fetchOpenAi } from "../_shared/openaiAdsReports.js";
import { cleanApiKey, keyAuthorizationRow, keyAuthorizedAccountRow, revivedConnectionPatch } from "../_shared/openaiKeyConnect.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const STATUS: Record<string, number> = {
  AUTH_REQUIRED: 401, TEAM_LEAD_REQUIRED: 403, PROVIDER_NOT_SUPPORTED: 400,
  API_KEY_INVALID: 400, OPENAI_KEY_INVALID: 400, OPENAI_NOT_PERMITTED: 400,
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST") return json(request, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const { db, user } = await requireTeamLead(request);
    const body = await request.json().catch(() => ({}));
    if (body?.provider !== "openai") throw Object.assign(new Error("PROVIDER_NOT_SUPPORTED"), { code: "PROVIDER_NOT_SUPPORTED" });
    const apiKey = cleanApiKey(body?.apiKey);   // ตรวจรูปแบบก่อนยิงเครือข่าย

    const { payload } = await fetchOpenAi(accountRequest(), { apiKey, fetch: globalThis.fetch, sleep });
    const account = accountFromPayload(payload);
    const encrypted = await encryptToken(apiKey);

    const { data: authorization, error: authError } = await db.from("ad_provider_authorizations")
      .upsert(keyAuthorizationRow({ userId: user.id, account, encrypted, now: new Date().toISOString() }), { onConflict: "provider,user_id,provider_user_id" })
      .select("id").single();
    if (authError || !authorization) throw Object.assign(new Error("KEY_CONNECT_FAILED"), { code: "KEY_CONNECT_FAILED" });
    const { error: accountError } = await db.from("ad_authorized_accounts")
      .upsert(keyAuthorizedAccountRow({ authorizationId: authorization.id, account }), { onConflict: "authorization_id,external_account_id" });
    if (accountError) throw Object.assign(new Error("KEY_CONNECT_FAILED"), { code: "KEY_CONNECT_FAILED" });
    // บัญชีที่ key เดิมตายแล้ว (expired) กลับมาดึงข้อมูลด้วย key นี้ทันที — key นี้ผ่าน GET /ad_account ของบัญชีนี้แล้ว
    const { error: reviveError } = await db.from("ad_connections").update(revivedConnectionPatch({ authorizationId: authorization.id }))
      .eq("provider", "openai").eq("external_account_id", account.id).eq("status", "expired");
    if (reviveError) throw Object.assign(new Error("KEY_CONNECT_FAILED"), { code: "KEY_CONNECT_FAILED" });

    return json(request, {
      account: { id: account.id, name: account.name, currency: account.currency, timezone: account.timezone, status: account.status },
      authorizationId: authorization.id,
    });
  } catch (error) {
    const raw = (error as { code?: unknown })?.code ?? (error instanceof Error ? error.message : "");
    const code = typeof raw === "string" && (Object.hasOwn(STATUS, raw) || /^OPENAI_[A-Z_]+$/.test(raw)) ? raw : "KEY_CONNECT_FAILED";
    console.error("[ads-key-connect]", code);   // รหัสเท่านั้น — ห้ามพิมพ์ message/body/key
    return json(request, { error: code }, Object.hasOwn(STATUS, code) ? STATUS[code] : 502);
  }
});
