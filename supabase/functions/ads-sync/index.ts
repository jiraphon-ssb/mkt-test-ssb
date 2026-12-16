/* ads-sync — ดึง Meta Insights รายวันของ connection เดียว แล้วแทนที่ยอดช่วงนั้นใน ad_daily_facts
   สิทธิ์: team_lead (verify_jwt) · token ถอดรหัสฝั่ง server เท่านั้น · ข้อมูลไม่ครบ = run failed และไม่เขียนยอด */
import { activeMemberUserIds, adminClient, corsHeaders, decryptTokenFor, env, graphVersion, isServiceRole, json, metaTokenExpiry, requireTeamLead } from "../_shared/adsOAuth.ts";
import { authorizationTokenPatch, tokenCheckDue } from "../_shared/metaTokenDebug.js";
import { API_SYNC_PROVIDERS, authorizationFailureStatus, collectGoogleFacts, collectMetaFacts, collectOpenAiFacts, emptyResultFilter, pickSyncMode, publicSyncCode, syncFailureStatus, syncWriteCode } from "../_shared/adsSyncJob.js";
import { refreshGoogleAccessToken } from "../_shared/googleOAuth.js";
import { syncError, syncRange, todayInTimeZone } from "../_shared/metaInsights.js";
import { confirmMetaEvents } from "../_shared/adsHistory.js";
import { validateExplicitRange } from "../_shared/adsBackfill.js";
import { shouldSyncBudgets, syncCampaignBudgets } from "../_shared/adsBudgetSync.js";
import { syncAdSettings } from "../_shared/adSettings.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STALE_RUN_MINUTES = 8;   // Edge Function ถูกตัดที่ ~150–400 วินาที · run ที่เกิน 8 นาทีตายแน่แล้ว
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const statusFor = (code: string) => ({
  AUTH_REQUIRED: 401, TEAM_LEAD_REQUIRED: 403, METHOD_NOT_ALLOWED: 405, CONNECTION_NOT_FOUND: 404,
  CONNECTION_ID_REQUIRED: 400, SYNC_MODE_INVALID: 400, CONNECTION_NOT_READY: 409, AUTHORIZATION_NOT_READY: 409,
  PROVIDER_NOT_SUPPORTED: 409, SYNC_ALREADY_RUNNING: 409,
} as Record<string, number>)[code] ?? 502;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST") return json(request, { error: "METHOD_NOT_ALLOWED" }, 405);
  let db: Awaited<ReturnType<typeof requireTeamLead>>["db"] | null = null;
  let runId: string | null = null;
  let connectionId: string | null = null;
  let authorizationId: string | null = null;
  const settingsDeadline = Date.now() + 95_000; // allow time for the RPC and reply inside the 110 s cron request
  let settingsOnly = false;
  let historyOnly = false;
  try {
    // คนกดเอง = team_lead · pg_cron เรียกผ่าน ads-cron = service role (ไม่มี user ผูกกับ run)
    const auth = isServiceRole(request) ? { db: adminClient(), user: null } : await requireTeamLead(request);
    db = auth.db;
    const body = await request.json().catch(() => ({}));
    historyOnly = body.mode === "history_check" || body.mode === "history_repair";
    if (historyOnly && auth.user) return json(request, { error: "SYNC_MODE_INVALID" }, 403);
    settingsOnly = body.mode === "settings_check" || body.mode === "settings_repair";
    if (settingsOnly && auth.user) return json(request, { error: "SYNC_MODE_INVALID" }, 403);
    connectionId = typeof body.connectionId === "string" && UUID.test(body.connectionId) ? body.connectionId : null;
    if (!connectionId) throw syncError("CONNECTION_ID_REQUIRED");

    const { data: connection, error: connectionError } = await db.from("ad_connections")
      .select("id,provider,external_account_id,timezone,status,config,authorization_id,last_success_at")
      .eq("id", connectionId).maybeSingle();
    if (connectionError) throw connectionError;
    if (!connection) throw syncError("CONNECTION_NOT_FOUND");
    if (!API_SYNC_PROVIDERS.includes(connection.provider)) throw syncError("PROVIDER_NOT_SUPPORTED");
    if (connection.status === "disabled" || !connection.authorization_id) throw syncError("CONNECTION_NOT_READY");

    const { data: authorization } = await db.from("ad_provider_authorizations")
      .select("id,provider,user_id,token_ciphertext,token_iv,status,expires_at,last_verified_at").eq("id", connection.authorization_id).maybeSingle();
    if (!authorization || authorization.status !== "connected") throw syncError("AUTHORIZATION_NOT_READY");
    // token ต้องเป็นของช่องทางเดียวกับบัญชี — ไม่ตรง = หยุดก่อนถอดรหัส
    if (authorization.provider !== connection.provider) throw syncError("AUTHORIZATION_NOT_READY");
    authorizationId = authorization.id;
    // เจ้าของ token ต้องยังเป็นสมาชิกที่ active — คนออกจากทีมแล้ว token ไม่ถูกใช้ต่อ
    if (!(await activeMemberUserIds(db)).has(authorization.user_id)) throw syncError("AUTHORIZATION_NOT_READY");
    if (authorization.expires_at && new Date(authorization.expires_at).getTime() <= Date.now()) throw syncError("META_TOKEN_INVALID");

    // A settings repair is separate from spending and coverage. Do not open a facts
    // run, touch budgets or change the connection, even on a failed preflight.
    if (settingsOnly) {
      if (connection.provider !== "meta") throw syncError("PROVIDER_NOT_SUPPORTED");
      const checkOnly = body.mode === "settings_check";
      const settings = await syncAdSettings({
        db, connection, token: await decryptTokenFor(authorization, "meta"), version: graphVersion(),
        loginCustomerId: null, fetch, sleep, facts: [], checkOnly, requireInventory: true, deadline: settingsDeadline,
      });
      return json(request, { mode: body.mode, ...settings }, settings.error ? 502 : 200);
    }

    const mode = historyOnly ? "backfill" : pickSyncMode(body.mode, connection);
    const config = connection.config ?? {};
    const today = todayInTimeZone(new Date(), connection.timezone);
    // client สั่งเป็นก้อน ≤14 วัน (planSyncJobs) → ไม่ชนเพดาน 546 · ไม่ส่งช่วงมา = โหมดเดิม
    const range = validateExplicitRange(body, today) ?? syncRange(mode, today, config.backfillDays ?? 30);

    if (historyOnly) {
      // No generic sync side effects, no writes before day-by-day reconciliation.
      if (!body.from || !body.to || range.from < "2026-11-01" || range.to > "2026-12-15" || range.to >= today ||
        !["meta", "google"].includes(connection.provider)) throw syncError("SYNC_RANGE_INVALID");
      const token = await decryptTokenFor(authorization, connection.provider);
      let history;
      if (connection.provider === "meta") {
        history = await collectMetaFacts({ accountId: connection.external_account_id, ...range, config,
          version: graphVersion(), token, fetch, sleep });
      } else {
        const { data: account, error } = await db.from("ad_authorized_accounts")
          .select("login_customer_id,is_manager").eq("authorization_id", authorization.id)
          .eq("external_account_id", connection.external_account_id).maybeSingle();
        if (error || !account || account.is_manager) throw syncError("GOOGLE_MANAGER_ACCOUNT");
        const fresh = await refreshGoogleAccessToken({ clientId: env("GOOGLE_OAUTH_CLIENT_ID"),
          clientSecret: env("GOOGLE_OAUTH_CLIENT_SECRET"), refreshToken: token, fetch });
        history = await collectGoogleFacts({ customerId: connection.external_account_id, ...range, config,
          accessToken: fresh.accessToken, loginCustomerId: account.login_customer_id ?? null, fetch, sleep });
      }
      const days: Record<string, string> = {};
      const evidence: Record<string, ReturnType<typeof confirmMetaEvents>> = {};
      for (let date = range.from; date <= range.to; date = new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10)) {
        const rows = history.facts.filter((r: { fact_date: string }) => r.fact_date === date);
        const event = history.summary.leadEvent ?? null;
        const verifyOnly = body.verifyEventOnly === true && connection.provider === "meta";
        const args = {
          p_connection: connection.id, p_day: date, p_rows: rows, p_event: event,
          p_apply: !verifyOnly && body.mode === "history_repair",
        };
        const result = await db.rpc("mkt_repair_ad_day", args);
        if (result.error) return json(request, { error: syncWriteCode(result.error), days, date }, 409);
        days[date] = result.data;
        if (verifyOnly && ["cost_conflict","key_conflict","ready"].includes(result.data)) {
          const old = await db.from("ad_daily_facts").select("*", { count:"exact" })
            .eq("connection_id", connection.id).eq("level","ad").eq("fact_date",date);
          if (old.error || !old.data || old.count !== old.data.length) { days[date] = "incomplete"; continue; }
          const proof = confirmMetaEvents(old.data,rows,event);
          evidence[date] = proof;
          if (proof.state !== "events_match") { days[date] = proof.state; continue; }
          // Keep the old amounts intact. The RPC locks and rechecks the keys, date
          // and amounts before backing up and attaching the verified result type.
          const verified = await db.rpc("mkt_repair_ad_day", { ...args, p_rows:old.data, p_apply:body.mode === "history_repair" });
          if (verified.error) return json(request, { error: syncWriteCode(verified.error), days, date }, 409);
          days[date] = verified.data;
        }
      }
      return json(request, { mode: body.mode, days, evidence });
    }

    // run ที่ค้าง (function ตายกลางทาง) ปิดเป็น failed ก่อน ไม่งั้น unique index กันรันใหม่ตลอดไป
    await db.from("ad_sync_runs").update({ status: "failed", error_code: "STALE_RUN", finished_at: new Date().toISOString() })
      .eq("connection_id", connection.id).in("status", ["queued", "running"])
      .lt("started_at", new Date(Date.now() - STALE_RUN_MINUTES * 60_000).toISOString());
    const { data: run, error: runError } = await db.from("ad_sync_runs").insert({
      connection_id: connection.id, mode, range_from: range.from, range_to: range.to, status: "running", triggered_by: auth.user?.id ?? null,
    }).select("id").single();
    if (runError) throw runError.code === "23505" ? syncError("SYNC_ALREADY_RUNNING") : runError;
    runId = run.id;

    let facts, summary;
    let googleAccess: string | null = null, googleLogin: string | null = null;
    let metaToken: string | null = null;   // ใช้ต่อตอนดึงงบแคมเปญหลังเขียนค่าแอด
    if (connection.provider === "google") {
      const token = await decryptTokenFor(authorization, "google");
      /* ของ Google ที่เก็บไว้คือ refresh token — ต้องแลกเป็น access token สดก่อนทุกครั้ง (อายุ 1 ชม.)
         บัญชีลูกใต้บัญชีผู้จัดการต้องเรียกผ่าน login-customer-id ที่จำไว้ตอนค้นหาบัญชี */
      const { data: authorized } = await db.from("ad_authorized_accounts")
        .select("login_customer_id,is_manager").eq("authorization_id", authorization.id)
        .eq("external_account_id", connection.external_account_id).maybeSingle();
      if (authorized?.is_manager) throw syncError("GOOGLE_MANAGER_ACCOUNT");
      const fresh = await refreshGoogleAccessToken({
        clientId: env("GOOGLE_OAUTH_CLIENT_ID"), clientSecret: env("GOOGLE_OAUTH_CLIENT_SECRET"),
        refreshToken: token, fetch,
      });
      const {data: imported, error: importError} = await db.from("ad_daily_facts").select("fact_date")
        .eq("connection_id",connection.id).eq("level","account").not("import_batch_id","is",null)
        .gte("fact_date",range.from).lte("fact_date",range.to);
      if (importError) throw importError;
      const importedDays = new Set<string>(imported.map((r:{fact_date:string}) => r.fact_date));
      googleAccess = fresh.accessToken;
      googleLogin = authorized?.login_customer_id ?? null;
      ({ facts, summary } = await collectGoogleFacts({
        importedDays, customerId: connection.external_account_id, from: range.from, to: range.to, config,
        accessToken: fresh.accessToken, loginCustomerId: authorized?.login_customer_id ?? null, fetch, sleep,
      }));
    } else if (connection.provider === "meta") {
      const token = await decryptTokenFor(authorization, "meta");
      /* วันหมดอายุจริงจาก Meta วันละครั้งต่อ token — ads-cron ใช้ค่านี้เตือนล่วงหน้า 7 วัน (ตัว cron ไม่แตะ token เอง)
         ตรวจไม่ได้ = ดึงข้อมูลต่อตามปกติ · Meta บอกว่า token ใช้ไม่ได้แล้ว = หยุดเลย ไม่ยิง insights ให้เสียโควตา */
      if (tokenCheckDue(authorization)) {
        const patch = authorizationTokenPatch(await metaTokenExpiry(token), new Date().toISOString());
        if (patch) {
          const { error: patchError } = await db.from("ad_provider_authorizations").update(patch).eq("id", authorization.id);
          if (patchError) console.error("[ads-sync] token expiry", patchError.message);
          if (patch.status === "expired") throw syncError("META_TOKEN_INVALID");
        }
      }
      ({ facts, summary } = await collectMetaFacts({
        accountId: connection.external_account_id, from: range.from, to: range.to, config,
        version: graphVersion(), token, fetch, sleep,
      }));
      metaToken = token;
    } else if (connection.provider === "openai") {
      ({ facts, summary } = await collectOpenAiFacts({
        apiKey: await decryptTokenFor(authorization, "openai"), from: range.from, to: range.to, timezone: connection.timezone,
        config, fetch, sleep,
      }));
    } else {
      throw syncError("PROVIDER_NOT_SUPPORTED");
    }
    await db.from("ad_sync_runs").update({ rows_read: summary.rowsRead }).eq("id", runId);
    /* Meta ตอบ 200 พร้อม data: [] ได้ทั้งกรณี "ไม่มีโฆษณาวิ่งจริง" และกรณีขัดข้องฝั่งเขา
       RPC ลบช่วงวันก่อนเขียนเสมอ → ถ้าปล่อยผ่าน ข้อมูลที่เคยมีจะหายและถูกบันทึกว่า "สำเร็จ"
       จึงเช็คก่อน: ช่วงนี้เคยมีข้อมูลไหม ถ้าเคยมีแต่รอบนี้ว่าง = ถือว่าล้มเหลว ไม่แตะของเดิม */
    if (facts.length === 0) {
      const filter = emptyResultFilter(connection.provider);
      let countQuery = db.from("ad_daily_facts")
        .select("id", { count: "exact", head: true })
        .eq("connection_id", connection.id).gte("fact_date", range.from).lte("fact_date", range.to);
      if (connection.provider === "google") countQuery = countQuery.eq("level","ad");
      if (filter) countQuery = countQuery.or(filter);
      const { count, error: countError } = await countQuery;
      if (countError) { console.error("[ads-sync] guard", countError.message); throw syncError("SYNC_WRITE_FAILED"); }
      if ((count ?? 0) > 0) throw syncError("SYNC_EMPTY_RESULT", `${range.from}..${range.to} มี ${count} แถวเดิม`);
    }
    const { data: written, error: writeError } = await db.rpc("ads_replace_daily_facts", {
      p_run_id: runId, p_connection_id: connection.id, p_level: "ad", p_from: range.from, p_to: range.to, p_rows: facts, p_summary: summary,
      ...(connection.provider === "openai" ? { p_supersede_file: true } : {}),
    });
    if (writeError) { console.error("[ads-sync] write", writeError.message); throw syncError(syncWriteCode(writeError)); }
    /* งบแคมเปญสำหรับหน้า Optimize — หลังค่าแอดเขียนสำเร็จแล้วเท่านั้น · ล้ม = ค่าแอดยังสำเร็จ แค่บอกในคำตอบ/log */
    const budgets = metaToken && shouldSyncBudgets({ provider: connection.provider, rangeTo: range.to, today })
      ? await syncCampaignBudgets({ db, connection, token: metaToken, version: graphVersion(), fetch, sleep })
      : null;
    if (budgets?.error) console.error("[ads-sync] budgets", budgets.error);
    // Capture today's settings only. Historical backfills cannot reconstruct past settings.
    const settings = range.to === today ? await syncAdSettings({
      db, connection, token: metaToken ?? googleAccess, version: metaToken ? graphVersion() : null,
      loginCustomerId: googleLogin, fetch, sleep, facts, deadline: settingsDeadline,
      requireInventory: connection.provider === "meta" && facts.length > 0,
    }) : null;
    if (settings?.error) console.error("[ads-sync] settings", settings.error);
    return json(request, { runId, mode, from: range.from, to: range.to, rowsWritten: written, summary, budgets, settings });
  } catch (error) {
    const code = publicSyncCode(error);
    if (settingsOnly || historyOnly) return json(request, { error: code }, statusFor(code));
    console.error("[ads-sync]", code, error instanceof Error ? error.message : error, (error as { detail?: string })?.detail ?? "");
    if (db && runId) {
      // A lost RPC response must not turn a committed success or a closed stale run into a new failure.
      const { data: failed } = await db.from("ad_sync_runs")
        .update({ status: "failed", error_code: code, error_detail: code, finished_at: new Date().toISOString() })
        .eq("id", runId).eq("status", "running").select("id").maybeSingle();
      if (!failed) return json(request, { error: code, runId }, statusFor(code));
    }
    if (db && connectionId && (runId || code.startsWith("META_") || code === "OPENAI_KEY_INVALID")) {
      await db.from("ad_connections").update({ status: syncFailureStatus(code), last_error_code: code, last_error_at: new Date().toISOString() }).eq("id", connectionId);
    }
    // key ของ ChatGPT Ads ตาย = authorization ใช้ไม่ได้ด้วย — liveTeamAccounts จะไม่เลือกตัวนี้ผูกบัญชีอีก (วาง key ใหม่ = กลับเป็น connected)
    const authStatus = authorizationFailureStatus(code);
    if (db && authorizationId && authStatus) {
      await db.from("ad_provider_authorizations").update({ status: authStatus }).eq("id", authorizationId);
    }
    return json(request, { error: code, runId }, statusFor(code));
  }
});
