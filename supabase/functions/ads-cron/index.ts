/* ads-cron — pg_cron ยิงเข้ามาช่วงเช้า 07:30–08:20 ไทย ทุก 10 นาที (dailySchedule.js) แล้วสั่งดึง/ตรวจยอดเท่าที่ถึงคิว
   ทุกแหล่ง (Meta · ยอดขาย SSB/TMK · creative · ยอดค้าง + รายการตัดบัตร) ดึงตามวันที่ไทย — รอบ 07:40–08:20 เก็บตกงานที่ค้าง
   ปุ่ม "ดึงข้อมูลทั้งหมด" ในหน้า Sync ต้องดึงชุดเดียวกัน (ALL_STEPS ใน src/modules/marketing/ads/syncProgress.js) — เพิ่มแหล่งใหม่ต้องเพิ่มทั้งสองที่
   รอบที่ไม่มีงานเหลือ อ่านแค่ฐานข้อมูลเรา ไม่ยิงออกไปหา Meta / ระบบขาย (23 ก.ย.: ลดภาระเครื่องต้นทาง)
   สิทธิ์: service role เท่านั้น · งาน sync/reconcile ไม่แตะ token เอง ปล่อยให้ ads-sync / ads-reconcile ถอดรหัสตามเดิม
   (ยกเว้นงาน snapshot บัญชี — เบาพอที่จะทำในนี้ตรงๆ: 1 request/รอบ ไม่คุ้มแตกเป็น function ใหม่ · spec 2026-09-22)
   แบ่งงานตามจำนวนบัญชีและหยุดรับงานใหม่ก่อนถึงเพดานเวลาของฟังก์ชัน
   ทุกรอบบันทึกลง ad_cron_ticks แม้ไม่มีอะไรต้องทำ เพื่อให้ตอบได้ว่าระบบยังวิ่งอยู่จริง */
import { activeMemberUserIds, adminClient, corsHeaders, decryptTokenFor, env, graphVersion, isServiceRole, json } from "../_shared/adsOAuth.ts";
import { planCreativeTargets, planCronJobs, planReconcileTargets, jobOutcome, planSalesJobs, summarizeTick, syncNote, tokenWarning } from "../_shared/adsCron.js";
import { hourInTimeZone, todayInTimeZone } from "../_shared/metaInsights.js";
import { API_SYNC_PROVIDERS } from "../_shared/adsSyncJob.js";
import { accountDispatcher, creativeHistory, creativeRequest, finalTick, JOB_TIMEOUT_MS, morningCapacity, morningDeadlines, runPool } from "../_shared/morningWorkers.js";
import { DAILY_TZ, doneToday } from "../_shared/dailySchedule.js";
import { fetchAccountMonthSpend, fetchAccountSnapshots, monthsToFetch, pickSnapshotAuthorization } from "../_shared/adsAccountSnapshot.js";
import { syncBillingCharges } from "../_shared/adsBillingCharges.js";

const cronSleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const KEEP_TICK_DAYS = 90;

type JobResult = Record<string, unknown> & { ok: boolean };

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST") return json(request, { error: "METHOD_NOT_ALLOWED" }, 405);
  if (!isServiceRole(request)) return json(request, { error: "SERVICE_ROLE_REQUIRED" }, 401);

  const db = adminClient();
  const crashed = { tickId: null as string | null };
  return await runTick(request, db, crashed).catch(async (error) => {
    console.error("[ads-cron] crash", error instanceof Error ? error.message : error);
    // ปิดเฉพาะ tick ของรอบนี้ — ห้ามเหมารวม tick อื่นที่อาจกำลังวิ่งอยู่จริง
    if (crashed.tickId) {
      await db.from("ad_cron_ticks")
        .update({ status: "failed", error_code: "CRON_CRASHED", finished_at: new Date().toISOString() })
        .eq("id", crashed.tickId);
    }
    return json(request, { error: "CRON_CRASHED" }, 500);
  });
});

/** เนื้องานของหนึ่งรอบ — แยกออกมาเพื่อให้ตัวเรียกดักพังได้ทุกกรณี ไม่ทิ้ง tick ค้างสถานะ running */
async function runTick(request: Request, db: ReturnType<typeof adminClient>, crashed: { tickId: string | null }) {
  const body = await request.json().catch(() => ({}));
  const source = body?.source === "manual" ? "manual" : "pg_cron";
  const now = new Date().toISOString();
  const { data: tick } = await db.from("ad_cron_ticks").insert({ source, started_at: now }).select("id").single();
  const tickId = tick?.id ?? null;
  crashed.tickId = tickId;

  const finish = async (patch: Record<string, unknown>) => {
    if (tickId) await db.from("ad_cron_ticks").update({ finished_at: new Date().toISOString(), ...patch }).eq("id", tickId);
    // เก็บประวัติ 90 วันพอ — ticks โตวันละ 6 แถว (รอบเช้า) · data_pipeline_runs (ยอดขาย/creative/สำรวจ) ไม่กี่แถวต่อวัน
    const keepSince = new Date(Date.now() - KEEP_TICK_DAYS * 86_400_000).toISOString();
    await db.from("ad_cron_ticks").delete().lt("started_at", keepSince);
    await db.from("data_pipeline_runs").delete().lt("started_at", keepSince);
  };

  /** ประวัติ run — PostgREST คืนทีละ ≤1000 แถว ต้องไล่หน้าเอง ไม่งั้นความครอบคลุมจะคำนวณผิดเมื่อประวัติโต
      (ตารางนี้โตได้ถึง ~96 แถว/วันจาก cron) */
  const loadRuns = async (after?: string) => {
    const rows: Record<string, unknown>[] = [];
    const since = after ?? new Date(Date.now() - 200 * 86_400_000).toISOString();
    for (let page = 0; ; page += 1) {
      const { data, error } = await db.from("ad_sync_runs")
        .select("connection_id,mode,status,range_from,range_to,started_at,finished_at,error_code,lead_event:summary->>leadEvent")
        .gte("started_at", since).order("started_at", { ascending: false }).order("id")
        .range(page * 1000, page * 1000 + 999);
      if (error) return { data: null, error };
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    return { data: rows, error: null };
  };

  const [connectionsResult, runsResult] = await Promise.all([
    // บัญชีที่ป้อนข้อมูลด้วยไฟล์ (config.source = 'file') ไม่มี authorization จึงไม่อยู่ในชุดนี้ — กรองออกด้านล่าง
    db.from("ad_connections").select("id,provider,status,timezone,config,authorization_id,last_success_at").in("provider", API_SYNC_PROVIDERS),
    loadRuns(),
  ]);
  const loadError = connectionsResult.error ?? runsResult.error;
  if (loadError) {
    console.error("[ads-cron] load", loadError.message);
    await finish({ status: "failed", error_code: "CRON_LOAD_FAILED" });
    return json(request, { error: "CRON_LOAD_FAILED" }, 502);
  }

  /* ดึงค่าแอดอัตโนมัติทุกช่องทางที่เชื่อมผ่าน API (เดิมเฉพาะ Meta — Google ที่เชื่อมแล้วจะไม่ถูกดึงรายวันเลย)
     งานที่เป็นของ Meta โดยเฉพาะ (ตรวจยอด · ภาพครีเอทีฟ) ใช้ metaConnections */
  const connections = (connectionsResult.data ?? []).filter((c) => (c.config as { source?: string } | null)?.source !== "file");
  const metaConnections = connections.filter((c) => c.provider === "meta");
  const runs = runsResult.data ?? [];
  // ค่า "ดึงทุก X ชม." ในหน้าตั้งค่าเลิกใช้แล้ว (ค่าเก่าใน mkt_settings ยังอยู่แต่ไม่มีใครอ่าน) — บันทึก 24 ลงประวัติรอบ
  const syncEveryHours = 24;
  const todayOf = (timezone: string) => todayInTimeZone(new Date(now), timezone);
  const hourOf = (timezone: string) => hourInTimeZone(new Date(now), timezone);

  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const base = `${env("SUPABASE_URL")}/functions/v1`;
  const deadlines = morningDeadlines(Date.parse(now));
  const call = async (fn: string, payload: unknown): Promise<JobResult> => {
    const started = Date.now();
    const creative = fn === "ads-creatives" ? creativeRequest(deadlines.finishBy, started) : null;
    if (fn === "ads-creatives" && !creative) return { ok: false, code: "DEADLINE" };
    try {
      const response = await fetch(`${base}/${fn}`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify(creative ? { ...payload as object, fetchUntil: creative.fetchUntil } : payload),
        signal: AbortSignal.timeout(creative?.timeout ?? JOB_TIMEOUT_MS),
      });
      const data = await response.json().catch(() => ({}));
      // note = ปัญหาที่ไม่ถึงขั้นล้มงาน (เช่น ขอภาพจาก hash ไม่ได้ / ดึงภาพจากโพสต์ไม่ทัน) — ต้องเห็นในประวัติ ไม่งั้นเงียบหาย
      const note = syncNote(data);
      return { ...jobOutcome(fn, payload, data, response.status), rows: data?.rowsWritten ?? data?.saved ?? data?.written ?? null, ms: Date.now() - started, ...(note ? { note } : {}) };
    } catch (error) {
      return { ...jobOutcome(fn, payload, null, 502), code: error instanceof Error ? error.name : "FETCH_FAILED", ms: Date.now() - started };
    }
  };

  /* เตือนเรื่อง token ก่อนที่มันจะพัง — เขียน code ลง ad_connections ให้หน้าสถานะ Sync ขึ้นสีทันที
     (ไม่มีเส้นทางต่ออายุอัตโนมัติ ผู้ใช้ต้องกดเชื่อมใหม่เอง จึงต้องรู้ล่วงหน้าอย่างน้อย 7 วัน) */
  const { data: auths } = await db.from("ad_provider_authorizations").select("id,expires_at,status");
  const warnByAuth = new Map((auths ?? []).map((a) => [a.id, tokenWarning(a.expires_at, Date.parse(now))]));
  const tokenWarnings: Record<string, string> = {};
  for (const connection of connections) {
    const warn = warnByAuth.get(connection.authorization_id);
    if (!warn) continue;
    tokenWarnings[connection.id] = warn.code;
    if (warn.daysLeft === 0) connection.status = "expired";
    await db.from("ad_connections")
      .update({ last_error_code: warn.code, last_error_at: new Date().toISOString(), ...(warn.daysLeft === 0 ? { status: "expired" } : {}) })
      .eq("id", connection.id);
  }

  const capacity = morningCapacity(connections);
  // Leave room for the last in-flight request and recording this tick.
  const dispatch = accountDispatcher(connections, deadlines.accounts);
  const jobs = planCronJobs({ connections, runs, now, maxJobs: connections.length, todayOf });

  // Sales and billing do not depend on the ad refresh. They must not wait
  // behind a long queue of accounts.
  const { data: salesTicks, error: salesHistoryError } = await db.from("ad_cron_ticks")
    .select("started_at,source,detail").order("started_at", { ascending: false }).limit(72);
  const plannedSales = planSalesJobs(salesTicks, now, hourOf(DAILY_TZ));
  const runSales = async (): Promise<{ sales: JobResult | null; inventory: JobResult | null }> => {
    let sales: JobResult | null = null;
    let inventory: JobResult | null = null;
    if (salesHistoryError) {
      sales = { ok: false, code: "CRON_LOAD_FAILED" };
    } else {
      for (const job of plannedSales) {
        const result = await call("sales-sync", job.payload);
        if (job.name === "sales") sales = result;
        else inventory = result;
      }
    }

    /* รูป/ข้อความโฆษณา — Meta เปลี่ยนได้ตลอดและ URL สื่อหมดอายุ ถ้าไม่รีเฟรชเองหน้า Creative จะค้างที่ครั้งที่กดมือล่าสุด
       media_refreshed_at ล่าสุดของแต่ละบัญชี = เวลาที่รีเฟรชครั้งก่อน (บัญชีน้อย จึงถามทีละบัญชี แถวเดียว)
       ขอบเขต: ยิงครั้งเดียวต่อรอบ ไม่ไล่ nextCursor ต่อ — ads-creatives เรียงตามค่าแอดอยู่แล้ว ครั้งเดียวจึงได้ตัวที่คนดูจริง
       บัญชีใหญ่ที่ไม่จบใน 90 วิ ส่วนที่เหลือยังต้องกดปุ่มรีเฟรชในหน้า Creative เอง */
    return { sales, inventory };
  };
  const runBilling = async (): Promise<JobResult | null> => {
    const { data: newestSnap, error: snapReadError } = await db.from("ad_account_snapshots").select("fetched_at")
      .order("fetched_at", { ascending: false }).limit(1).maybeSingle();
    if (snapReadError) return { ok: false, code: "SNAPSHOT_READ_FAILED" };
    const snapshotDue = !doneToday(newestSnap?.fetched_at ?? null, todayOf(DAILY_TZ), DAILY_TZ);
    if (!snapshotDue) return null;
    try {
      const { data: snapAuths } = await db.from("ad_provider_authorizations")
        .select("id,provider,user_id,status,expires_at,token_ciphertext,token_iv").eq("provider", "meta");
      const snapAuth = pickSnapshotAuthorization(snapAuths ?? [], { activeUsers: await activeMemberUserIds(db), now: Date.parse(now) });
      if (snapAuth) {
        const snapToken = await decryptTokenFor(snapAuth, "meta");
        const snapshots = await fetchAccountSnapshots({ fetch, token: snapToken, sleep: cronSleep, version: graphVersion() });
        if (snapshots.length) {
          /* ยอดเดือนต่อบัญชี — หัวใจของ "เงินออกนอกระบบ": บัญชีที่ยังไม่ได้เชื่อมไม่มีแถวใน ad_daily_facts
             จึงต้องถาม Meta ตรงๆ · เก็บทับเฉพาะเดือนที่ดึงมา ไม่ลบเดือนเก่าในแถวเดิม */
          const months = monthsToFetch(todayInTimeZone(new Date(now), "Asia/Bangkok"));
          const monthSpend = await fetchAccountMonthSpend({
            fetch, token: snapToken, sleep: cronSleep, version: graphVersion(),
            accountIds: snapshots.map((row) => row.external_account_id), months,
          });
          const { data: prior, error: priorError } = await db.from("ad_account_snapshots").select("external_account_id,month_spend");
          if (priorError) return { ok: false, code: "SNAPSHOT_READ_FAILED" };
          const priorById = new Map((prior ?? []).map((row) => [row.external_account_id, row.month_spend ?? {}]));
          const fetchedAt = new Date().toISOString();
          const { error: snapError } = await db.from("ad_account_snapshots")
            .upsert(snapshots.map((row) => ({
              ...row, fetched_at: fetchedAt,
              month_spend: { ...(priorById.get(row.external_account_id) ?? {}), ...(monthSpend[row.external_account_id] ?? {}) },
            })), { onConflict: "external_account_id" });
          if (snapError) return { ok: false, code: "SNAPSHOT_WRITE_FAILED" };
          /* รายการตัดบัตรจริงของ Meta (29 ก.ย.) — ทุกบัญชีที่ token เห็น รวมบัญชีนอกระบบ · ล้มไม่กระทบ snapshot/รอบ sync */
          try {
            const charges = await syncBillingCharges({
              db, fetch, token: snapToken, sleep: cronSleep, version: graphVersion(),
              accountIds: snapshots.map((row) => row.external_account_id), today: todayInTimeZone(new Date(now), "Asia/Bangkok"),
            });
            if (charges.error || charges.failed.length) return { ok: false, code: "BILLING_CHARGES_FAILED" };
          } catch (error) {
            console.error("[ads-cron] billing charges", error instanceof Error ? error.message : error);
            return { ok: false, code: "BILLING_CHARGES_FAILED" };
          }
        }
      }
    } catch (error) {
      console.error("[ads-cron] snapshot", error instanceof Error ? error.message : error);
      return { ok: false, code: "SNAPSHOT_FAILED" };
    }
    return null;
  };
  const readCreativeTimes = () => runPool(metaConnections, async (connection) => {
    const { data, error } = await db.from("ad_creatives").select("media_refreshed_at")
      .eq("connection_id", connection.id).not("media_refreshed_at", "is", null)
      .order("media_refreshed_at", { ascending: false }).limit(1).maybeSingle();
    return { id: connection.id, at: data?.media_refreshed_at ?? null, error };
  });

  const runAccounts = async () => {
    const batch = await dispatch(jobs, capacity.sync, (job: unknown) => call("ads-sync", job));
    const sync: JobResult[] = batch.done;
    const { data: recent, error } = sync.length ? await loadRuns(now) : { data: [], error: null };
    const freshRuns = [...runs, ...(recent ?? [])];
    // Reconciliation must wait for the account's pending sync.
    const waiting = new Set(jobs.map((j) => j.connectionId));
    for (const result of sync) if (result.ok) waiting.delete(String(result.connectionId));
    const targets = error ? [] : planReconcileTargets({
      connections: metaConnections.filter((c) => !waiting.has(c.id)), runs: freshRuns, now, todayOf, hourOf, max: metaConnections.length,
      retryHours: 10 / 60,
    });
    const check = await dispatch(targets.map((connectionId) => ({ connectionId })), capacity.reconcile,
      (job: unknown) => call("ads-reconcile", job));
    const remaining = finalTick(now) && !error
      ? planCronJobs({ connections, runs: freshRuns, now, todayOf, maxJobs: connections.length }).length
      : batch.deferred;
    return { sync, reconcile: check.done as JobResult[], pending: remaining + check.deferred, waiting, error };
  };
  const runAdJobs = async () => {
    const [accounts, times] = await Promise.all([runAccounts(), readCreativeTimes()]);
    const refreshedAt = creativeHistory(salesTicks, Object.fromEntries(times.map((t) => [t.id, t.at])), now);
    const creativeTargets = planCreativeTargets({ connections: metaConnections, refreshedAt, now, max: metaConnections.length });
    // Creative ranks ads using today's synced spend. A deferred account must
    // not be marked as scanned on the strength of yesterday's facts.
    const ready = creativeTargets.filter((id) => !accounts.waiting.has(id));
    const batch = await dispatch(ready.map((connectionId) => ({ connectionId })), capacity.creatives,
      (job: unknown) => call("ads-creatives", job), deadlines.creatives);
    return {
      ...accounts, creatives: batch.done as JobResult[], pending: accounts.pending + creativeTargets.length - batch.done.length,
      historyFailed: accounts.error || times.some((t) => t.error),
    };
  };
  const [adJobs, { sales, inventory }, billing] = await Promise.all([runAdJobs(), runSales(), runBilling()]);
  const { sync, reconcile, creatives, pending, historyFailed } = adJobs;
  const extra: JobResult[] = [...creatives];
  if (sales) extra.push(sales);
  if (inventory) extra.push(inventory);
  if (billing) extra.push(billing);
  if (historyFailed) extra.push({ ok: false, code: "CRON_LOAD_FAILED" });
  const summary = summarizeTick({ planned: sync.length + reconcile.length + extra.length + pending, sync, reconcile, extra });
  if (pending && finalTick(now) && summary.status === "success") summary.status = "partial";
  await finish({
    status: summary.status, planned: summary.planned, synced: summary.synced, reconciled: summary.reconciled,
    failed: summary.failed, rows_written: summary.rowsWritten, sync_every_hours: syncEveryHours,
    detail: {
      sync, reconcile, pending, ...(billing ? { billing } : {}), ...(sales ? { sales } : {}), ...(inventory ? { inventory } : {}), ...(creatives.length ? { creatives } : {}),
      ...(Object.keys(tokenWarnings).length ? { tokenWarnings } : {}),
    },
  });
  console.log(`[ads-cron] planned=${summary.planned} synced=${summary.synced} reconciled=${summary.reconciled} failed=${summary.failed}`);
  return json(request, { at: now, tickId, syncEveryHours, ...summary, sync, reconcile, pending, sales, inventory, creatives, billing });
}
