/* ads-connections — team_lead บันทึก mapping แบรนด์ ↔ บัญชี Meta แล้วสร้าง/อัปเดต/ปิด ad_connections
   client เขียน ad_connections ตรงไม่ได้ (migration 0010) · ยอมเฉพาะบัญชีที่อยู่ใน OAuth ของสมาชิกทีมที่ยังใช้ได้ */
import { activeMemberUserIds, corsHeaders, decryptTokenFor, json, publicErrorCode, requireTeamLead } from "../_shared/adsOAuth.ts";
import { liveTeamAccounts, planConnections } from "../_shared/adsConnections.js";
import { fetchOpenAi } from "../_shared/openaiAdsReports.js";
import { checkOpenAiEvents } from "../_shared/openaiEventCheck.js";
import { authorizationFailureStatus } from "../_shared/adsSyncJob.js";
import { todayInTimeZone } from "../_shared/metaInsights.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const CONNECTION_FIELDS = "id,provider,brand_id,external_account_id,account_name,currency,timezone,status,config,last_success_at,last_error_code,last_error_at";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST") return json(request, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const { db, user } = await requireTeamLead(request);
    const body = await request.json().catch(() => ({}));
    const mappings = body?.mappings && typeof body.mappings === "object" && !Array.isArray(body.mappings) ? body.mappings : null;
    if (!mappings || Object.keys(mappings).length > 200) return json(request, { error: "MAPPINGS_INVALID" }, 400);
    const provider = body?.provider === "google" ? "google" : body?.provider === "openai" ? "openai" : "meta";   // ค่าเริ่มต้น meta = พฤติกรรมเดิมของผู้เรียกที่ไม่ส่ง provider

    // บัญชีจาก OAuth ของทุกคนในทีมที่ยังใช้ได้ (สมาชิกเชื่อมเอง · team_lead ผูกกับแบรนด์) — token ของผู้บันทึกได้ก่อนถ้าซ้ำ
    const { data: authorizations, error: authError } = await db.from("ad_provider_authorizations")
      .select("id,user_id,status,expires_at,last_verified_at").eq("provider", provider).eq("status", "connected");
    if (authError) throw authError;
    const liveIds = (authorizations ?? []).map((a) => a.id);
    const { data: accounts, error: accountError } = liveIds.length
      ? await db.from("ad_authorized_accounts").select("authorization_id,external_account_id,account_name,account_status,currency,timezone,login_customer_id,is_manager").in("authorization_id", liveIds)
      : { data: [], error: null };
    if (accountError) throw accountError;
    const teamAccounts = liveTeamAccounts(accounts ?? [], authorizations ?? [], { callerUserId: user.id, activeUserIds: await activeMemberUserIds(db) });
    const { data: existing, error: existingError } = await db.from("ad_connections").select("id,provider,brand_id,external_account_id,status,config").eq("provider", provider);
    if (existingError) throw existingError;

    let replace: Record<string, string> = {};
    let fileSince: Record<string, string> = {};
    if (provider === "openai" || provider === "google") {
      const rawReplace = body?.replace;
      if (rawReplace != null) {
        if (typeof rawReplace !== "object" || Array.isArray(rawReplace) || !Object.values(rawReplace).every((v) => typeof v === "string" && UUID.test(v))) {
          return json(request, { error: "REPLACE_TARGET_INVALID" }, 400);
        }
        replace = rawReplace as Record<string, string>;
      }
      // วันแรกสุดของยอดที่มาจากไฟล์ (import_batch_id ไม่ว่าง) ต่อ connection ไฟล์ของแบรนด์ในคำขอ — ใช้ขยาย backfill ตอนเลื่อนขั้น
      const brandIds = new Set(Object.keys(mappings));
      for (const file of (existing ?? []).filter((c) => c.config?.source === "file" && brandIds.has(c.brand_id))) {
        const { data: first, error: firstError } = await db.from("ad_daily_facts").select("fact_date")
          .eq("connection_id", file.id).eq("level", "account").not("import_batch_id", "is", null)
          .order("fact_date", { ascending: true }).limit(1);
        if (firstError) throw firstError;
        if (first?.[0]?.fact_date) fileSince[file.id] = first[0].fact_date;
      }
    }

    let plan = planConnections({
      provider, mappings, source: body.source ?? {}, authorizedAccounts: teamAccounts, existing: existing ?? [],
      replace, fileSince, today: todayInTimeZone(new Date(), "Asia/Bangkok"),   // meta ไม่อ่านสามตัวนี้ (ค่าว่างเมื่อไม่ใช่ openai)
    });

    if (provider === "openai") {
      // ตรวจ event ที่เลือกกับ OpenAI ก่อนเขียน (logic อยู่ใน openaiEventCheck.js) — event ไม่รู้จัก = ไม่เขียนแถวนั้น · error อื่น = หยุดทั้งหมด ไม่เขียนอะไร
      const checked = await checkOpenAiEvents({
        plan, existing: existing ?? [], liveAuthIds: new Set(liveIds), now: new Date(),
        decryptFor: async (authId: string) => {
          const { data: secret, error: secretError } = await db.from("ad_provider_authorizations")
            .select("id,provider,token_ciphertext,token_iv").eq("id", authId).maybeSingle();
          if (secretError || !secret) throw secretError ?? new Error("AUTHORIZATION_NOT_READY");
          return decryptTokenFor(secret, "openai");
        },
        fetchEvents: (req: unknown, apiKey: string) => fetchOpenAi(req, { apiKey, fetch: globalThis.fetch, sleep, maxRetries: 1 }),
      });
      if (checked.abortCode) {
        console.error("[ads-connections] event check", checked.abortCode);
        // key ตาย (401) = ตี authorization ว่า expired — บันทึกครั้งหน้า liveTeamAccounts ข้ามไปใช้ key ที่ยังใช้ได้ ไม่ล้มซ้ำ
        const authStatus = authorizationFailureStatus(checked.abortCode);
        if (authStatus && checked.abortAuthorizationId) {
          await db.from("ad_provider_authorizations").update({ status: authStatus }).eq("id", checked.abortAuthorizationId);
        }
        return json(request, { error: checked.abortCode, ...checked.abortAt }, 502);
      }
      plan = checked.plan;
    }

    for (const { id, ...fields } of plan.promotions ?? []) {
      const { error } = await db.from("ad_connections").update(fields).eq("id", id);
      if (error) throw error;
    }
    if (plan.upserts.length) {
      const { error } = await db.from("ad_connections").upsert(plan.upserts, { onConflict: "provider,external_account_id" });
      if (error) throw error;
    }
    if (plan.disable.length) {
      const { error } = await db.from("ad_connections").update({ status: "disabled" }).in("id", plan.disable);
      if (error) throw error;
    }
    const { data: connections, error: listError } = await db.from("ad_connections").select(CONNECTION_FIELDS).eq("provider", provider).neq("status", "disabled");
    if (listError) throw listError;
    return json(request, { connections: connections ?? [], errors: plan.errors, disabled: plan.disable });
  } catch (error) {
    console.error("[ads-connections]", error instanceof Error ? error.message : error);
    const code = publicErrorCode(error, "CONNECTIONS_SAVE_FAILED");
    return json(request, { error: code }, code === "AUTH_REQUIRED" ? 401 : code === "TEAM_LEAD_REQUIRED" ? 403 : 500);
  }
});
