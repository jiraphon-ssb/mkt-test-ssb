/* ads-creatives — ดึง creative ของโฆษณาที่มีค่าแอดใน 30 วันล่าสุด → ad_creatives (upsert)
   อ่านจาก /act_x/ads (Graph v26 เลิกรองรับ ?ids=) แล้วคัดเฉพาะ ad ที่มีค่าแอด สูงสุด 400 ตัวเรียงตามค่าแอด
   งบเวลา 90 วินาทีต่อคำขอ · ยังไม่จบคืน nextCursor ให้ client เรียกต่อ (คืนแค่ cursor ไม่คืน URL)
   สิทธิ์ team_lead · token ถอดรหัสฝั่ง server · ไม่เก็บไฟล์สื่อ เก็บ URL ที่ Meta ส่งมา (หมดอายุได้ ดึงใหม่ทับ) */
import { activeMemberUserIds, adminClient, corsHeaders, decryptTokenFor, graphVersion, isServiceRole, json, requireTeamLead } from "../_shared/adsOAuth.ts";
import { runTriggerOf } from "../_shared/serviceAuth.js";
import { finishRun, runCode, startRun } from "../_shared/pipelineRuns.ts";
import { publicSyncCode } from "../_shared/adsSyncJob.js";
import { syncError, todayInTimeZone } from "../_shared/metaInsights.js";
import { applyImageHashUrls, creativeRowFromAd, enrichRowsWithPosts, fetchAccountCreatives, fetchImageUrls, hashesNeedingUrl, OAUTH_SCOPES, rankAdIdsBySpend } from "../_shared/metaCreative.js";

import { discoverPages, pageDbRequest, refreshPagePosts } from "../_shared/pagePosts.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ADS = 400;
const WINDOW_DAYS = 30;
const TIME_BUDGET_MS = 90_000;   // เผื่อก่อนเพดาน Edge Function (~150 วินาที)
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST") return json(request, { error: "METHOD_NOT_ALLOWED" }, 405);
  const startedAt = Date.now();
  let db: ReturnType<typeof adminClient> | null = null;
  let runId: string | null = null;
  try {
    // service role = ads-cron รีเฟรชอัตโนมัติวันละครั้ง · นอกนั้นต้องเป็น team_lead ตามเดิม
    const auth = isServiceRole(request) ? { db: adminClient(), user: null } : await requireTeamLead(request);
    db = auth.db;
    const body = await request.json().catch(() => ({}));
    const connectionId = typeof body.connectionId === "string" && UUID.test(body.connectionId) ? body.connectionId : null;
    if (!connectionId) throw syncError("CONNECTION_ID_REQUIRED");
    // Only cron can shorten this worker's budget. Include network transit
    // and database reads in the same deadline as the calling function.
    const fetchUntil = !auth.user && Number.isSafeInteger(body.fetchUntil)
      ? Math.min(body.fetchUntil, startedAt + 140_000) : Infinity;
    if (fetchUntil <= Date.now()) throw syncError("CREATIVE_SYNC_FAILED");
    const signal = Number.isFinite(fetchUntil) ? AbortSignal.timeout(Math.max(0, fetchUntil - Date.now())) : null;
    const read: typeof fetch = signal ? (url, opts) => fetch(url, { ...opts, signal }) : fetch;
    const after = typeof body.after === "string" && body.after ? body.after : null;   // รูปแบบตรวจอีกชั้นใน buildAccountAdsUrl

    const { data: connection, error: connectionError } = await pageDbRequest(() => auth.db.from("ad_connections")
      .select("id,provider,brand_id,external_account_id,timezone,status,authorization_id").eq("id", connectionId).maybeSingle());
    if (connectionError) throw syncError("CREATIVE_SYNC_FAILED");
    if (!connection) throw syncError("CONNECTION_NOT_FOUND");
    if (connection.provider !== "meta") throw syncError("PROVIDER_NOT_SUPPORTED");
    if (connection.status === "disabled" || !connection.authorization_id) throw syncError("CONNECTION_NOT_READY");
    const { data: authorization, error: authError } = await pageDbRequest(() => auth.db.from("ad_provider_authorizations")
      .select("id,provider,user_id,token_ciphertext,token_iv,status,expires_at,scopes").eq("id", connection.authorization_id).maybeSingle());
    if (authError) throw syncError("CREATIVE_SYNC_FAILED");
    if (!authorization || authorization.status !== "connected" || !(await activeMemberUserIds(db)).has(authorization.user_id)) throw syncError("AUTHORIZATION_NOT_READY");
    if (authorization.expires_at && new Date(authorization.expires_at).getTime() <= Date.now()) throw syncError("META_TOKEN_INVALID");
    const scopes: string[] = authorization.scopes ?? [];
    // A service-only post refresh never enters the paid-creative sync path.
    const scanOnly = !auth.user && body.pageAction === "scan" && !after && connection.status === "connected";
    if (body.pageAction && !scanOnly) {
      if (!auth.user || auth.user.id !== authorization.user_id || connection.status !== "connected" ||
          !scopes.includes("pages_show_list") || !scopes.includes("pages_read_engagement"))
        return json(request, { error:"PAGE_OWNER_REQUIRED" },403);
      try {
        const token = await decryptTokenFor(authorization,"meta");
        const stop = AbortSignal.timeout(20000);
        const result = await discoverPages({ version:graphVersion(), token, scopes,
          fetch:(url: string, opts: RequestInit) => fetch(url,{ ...opts,signal:stop }) });
        if (body.pageAction === "list") return json(request,result);
        if (body.pageAction !== "link" || body.brand !== connection.brand_id ||
            !result.pages.some(p=>p.id===body.pageId)) return json(request,{ error:"BAD_PAGE" },400);
        const { error } = await db.rpc("ads_link_page",{ p_connection:connection.id,p_brand:connection.brand_id,
          p_page:body.pageId,p_owner:auth.user.id });
        return error ? json(request,{error:"PAGE_LINK_FAILED"},409) : json(request,{ linked:true });
      } catch { return json(request,{error:"PAGE_LIST_FAILED"},502); }
    }

    const token = await decryptTokenFor(authorization, "meta");
    const scan = async () => {
      if (after) return null;
      const deadline = Math.min(startedAt + 138_000, fetchUntil - 3500, Date.now() + 25_000);
      const stop = AbortSignal.timeout(Math.max(1, deadline - Date.now()));
      return await refreshPagePosts({ db, connectionId, token, version:graphVersion(), scopes,
        fetch:(url: string, opts: RequestInit) => fetch(url, { ...opts, signal:stop }), deadline });
    };
    if (scanOnly) {
      const pagePosts = await scan();
      const complete = pagePosts?.total && pagePosts.checked === pagePosts.total;
      return json(request, { pagePosts }, complete ? 200 : 502);
    }

    // บันทึกรอบ (หน้า Sync) — หน้าต่อ (after) ไม่เปิดรอบใหม่ นับรวมเป็นรอบเดียวของการกดครั้งนั้น
    if (!after) runId = await startRun(db, { pipeline: "creatives", trigger: runTriggerOf(auth.user, body), userId: auth.user?.id ?? null, connectionId: connection.id });

    // ad ที่มีค่าแอดใน 30 วันล่าสุด (ตาม timezone บัญชี)
    const today = todayInTimeZone(new Date(), connection.timezone);
    const since = new Date(Date.parse(`${today}T00:00:00Z`) - (WINDOW_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
    const facts: { ad_id: string; spend: number | null }[] = [];
    let expected: number | null = null;
    do {
      if (Date.now() >= fetchUntil) throw syncError("CREATIVE_SYNC_FAILED");
      const { data, count, error } = await db.from("ad_daily_facts").select("ad_id,spend", { count: "exact" })
        .eq("connection_id", connection.id).eq("level", "ad").gte("fact_date", since).lte("fact_date", today)
        .order("id").range(facts.length, facts.length + 999);
      if (error) throw error;
      if (!data || count == null || count > 50_000 || (expected != null && count !== expected) ||
          facts.length + data.length > count || (!data.length && facts.length < count)) throw syncError("SYNC_PARTIAL_RESULT");
      expected = count;
      facts.push(...data);
    } while (facts.length < expected);
    const wanted = new Set(rankAdIdsBySpend(facts, MAX_ADS));
    if (!wanted.size) {
      const pagePosts = await scan();
      await finishRun(db, runId, { status: "success", rowsRead: 0, rowsWritten: 0, summary: { total: 0, pagePosts, reason: "NO_SPEND_30D" } });
      return json(request, { total: 0, saved: 0, pages: 0, pagePosts, nextCursor: null });
    }

    const { ads, pages, after: nextCursor, lastError } = await fetchAccountCreatives(connection.external_account_id, wanted, {
      version: graphVersion(), fetch: read, token, sleep, after, deadline: Math.min(startedAt + TIME_BUDGET_MS, fetchUntil),
    });
    if (!pages || signal?.aborted) throw syncError("CREATIVE_SYNC_FAILED");
    // ข้อความ error ของ Meta (ไม่มี token) ไว้วินิจฉัยใน log ฝั่ง server เท่านั้น
    if (lastError) console.error("[ads-creatives] meta", connection.id, String(lastError).slice(0, 300));
    const now = new Date().toISOString();
    let rows = ads.map((ad) => creativeRowFromAd(ad, connection.id, now)).filter(Boolean);

    /* อัลบั้ม/carousel: Meta ส่ง image_hash มาโดยไม่มี URL → ทุกชิ้นตกไปใช้ภาพระดับ creative ตัวเดียวกัน
       ขอ URL ตาม hash ก่อน (บัญชีเดียวกัน ใช้ ads_read ที่มีอยู่) แล้วค่อยให้ขั้นดึงจากโพสต์ทำที่เหลือ */
    const hashes = hashesNeedingUrl(rows);
    let hashImages: { resolved: number; asked: number; reason: string | null } = { resolved: 0, asked: hashes.length, reason: null };
    if (hashes.length) {
      const found = await fetchImageUrls({ version: graphVersion(), accountId: connection.external_account_id, hashes, fetch: read, token, sleep, deadline: Math.min(fetchUntil, Date.now() + 20_000) });
      rows = applyImageHashUrls(rows, found.urls);
      hashImages = { resolved: found.urls.size, asked: hashes.length, reason: found.reason };
      if (found.reason) console.error("[ads-creatives] image hashes", connection.id, found.reason);
    }

    // โฆษณาแบบบูสต์โพสต์เพจ: Meta ให้แค่รูปโปรไฟล์เพจ → ดึงภาพจากโพสต์จริงด้วย Page token (ในหน่วยความจำเท่านั้น)
    let postMedia: { enriched: number; needed: number; missingPages: number; usedUserToken: number; businesses: number; reason: string | null } = { enriched: 0, needed: 0, missingPages: 0, usedUserToken: 0, businesses: 0, reason: null };
    if (scopes.includes("pages_read_engagement") && scopes.includes("pages_show_list")) {
      const budget = Math.min(fetchUntil, startedAt + 140_000, Date.now() + 30_000);
      const enriched = await enrichRowsWithPosts(rows, { version: graphVersion(), fetch: read, token, sleep, deadline: budget, scopes });
      rows = enriched.rows;
      postMedia = {
        enriched: enriched.enriched, needed: enriched.needed, missingPages: enriched.missingPages.length,
        usedUserToken: enriched.usedUserToken, businesses: enriched.businesses, reason: enriched.reason,
      };
      if (enriched.reason || enriched.missingPages.length) console.error("[ads-creatives] post media", connection.id, enriched.reason ?? "", `missingPages=${enriched.missingPages.join(",")}`);
    } else if (rows.some((row) => row.source_spec?.object_type === "STATUS")) {
      postMedia = { enriched: 0, needed: 0, missingPages: 0, usedUserToken: 0, businesses: 0, reason: "NEEDS_RECONNECT" };
    }
    if (Date.now() >= fetchUntil || signal?.aborted) throw syncError("CREATIVE_SYNC_FAILED");
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await db.from("ad_creatives").upsert(rows.slice(i, i + 200), { onConflict: "connection_id,external_creative_id,external_ad_id" });
      if (error) { console.error("[ads-creatives] write", error.message); throw syncError("SYNC_WRITE_FAILED"); }
    }
    /* สิทธิ์ที่ token ปัจจุบันยังไม่มี — บอกตรงๆ ว่าต้องกดเชื่อม Meta ใหม่ถึงจะได้ความสามารถนั้น
       (เช่น business_management ที่เพิ่มทีหลัง: ไม่มีแล้วเพจใต้ Business จะยังหาไม่เจอ) */
    const pagePosts = await scan();
    const missingScopes = OAUTH_SCOPES.filter((scope) => !scopes.includes(scope));
    const incomplete = Boolean(nextCursor) || Boolean(hashImages.reason) || Boolean(postMedia.reason) || postMedia.missingPages > 0;
    await finishRun(db, runId, {
      status: incomplete ? "partial" : "success", rowsRead: wanted.size, rowsWritten: rows.length,
      summary: {
        total: wanted.size, pages, hasMore: Boolean(nextCursor), missingScopes,
        withPostMedia: rows.filter((row) => Array.isArray(row.media_assets) && row.media_assets.some((m: { source?: string }) => m?.source === "post")).length,
        creativeOnly: rows.filter((row) => Array.isArray(row.media_assets) && row.media_assets.length > 0 && row.media_assets.every((m: { source?: string }) => m?.source === "creative")).length,
        hashImages, postMedia, pagePosts,
      },
      errorCode: hashImages.reason ?? postMedia.reason ?? null,
    });
    return json(request, { total: wanted.size, saved: rows.length, pages, nextCursor, hashImages, postMedia, pagePosts, missingScopes });
  } catch (error) {
    const code = publicSyncCode(error, "CREATIVE_SYNC_FAILED");
    if (db) await finishRun(db, runId, { status: "failed", errorCode: runCode(code, "CREATIVE_SYNC_FAILED") });
    console.error("[ads-creatives]", code, error instanceof Error ? error.message : error, (error as { detail?: string })?.detail ?? "");
    const status = code === "AUTH_REQUIRED" ? 401 : code === "TEAM_LEAD_REQUIRED" ? 403 : code === "CONNECTION_NOT_FOUND" ? 404
      : ["CONNECTION_ID_REQUIRED", "CURSOR_INVALID"].includes(code) ? 400 : ["CONNECTION_NOT_READY", "AUTHORIZATION_NOT_READY", "PROVIDER_NOT_SUPPORTED"].includes(code) ? 409 : 502;
    return json(request, { error: code }, status);
  }
});
