/* ads-snapshot — ดึง snapshot บัญชีแอดทุกตัวที่ token เห็น "ตอนนี้เลย" จากปุ่มในหน้า Sync
   (spec docs/superpowers/specs/2026-09-22-billing-recon.md — ปกติ ads-cron เก็บทุกชั่วโมงอยู่แล้ว
   ปุ่มนี้มีไว้ตอนไม่อยากรอรอบ เช่น เพิ่งเปิดหน้า บิล & กระทบยอด ครั้งแรก)
   สิทธิ์ team_lead (หรือ service role) · token ถอดรหัสฝั่ง server · เขียนตาราง ad_account_snapshots อย่างเดียว */
import { activeMemberUserIds, adminClient, corsHeaders, decryptTokenFor, graphVersion, isServiceRole, json, requireTeamLead } from "../_shared/adsOAuth.ts";
import { publicSyncCode } from "../_shared/adsSyncJob.js";
import { todayInTimeZone } from "../_shared/metaInsights.js";
import { fetchAccountMonthSpend, fetchAccountSnapshots, monthsToFetch, pickSnapshotAuthorization } from "../_shared/adsAccountSnapshot.js";
import { syncBillingCharges } from "../_shared/adsBillingCharges.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST") return json(request, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const { db } = isServiceRole(request) ? { db: adminClient() } : await requireTeamLead(request);
    /* billingSince (ไม่บังคับ) = ดึงรายการตัดบัตรย้อนตั้งแต่วันนั้น (ครั้งเดียว เติมรอยรั่ว) · ค่าเสีย/ไม่ส่ง = รอบปกติ — syncBillingCharges ตรวจรูปแบบวันที่เอง */
    const body = await request.json().catch(() => ({}));
    const billingSince = typeof body?.billingSince === "string" ? body.billingSince : null;
    // token ที่ใช้ได้จริงเท่านั้น (เชื่อมอยู่ · ไม่หมดอายุ · เจ้าของยัง active) — เกณฑ์เดียวกับ ads-reconcile
    const { data: auths } = await db.from("ad_provider_authorizations")
      .select("id,provider,user_id,status,expires_at,token_ciphertext,token_iv").eq("provider", "meta");
    const authorization = pickSnapshotAuthorization(auths ?? [], { activeUsers: await activeMemberUserIds(db) });
    if (!authorization) return json(request, { error: "AUTHORIZATION_NOT_READY" }, 409);
    const token = await decryptTokenFor(authorization, "meta");
    const rows = await fetchAccountSnapshots({ fetch, token, sleep, version: graphVersion() });
    if (rows.length) {
      // ยอดเดือนต่อบัญชี (รวมบัญชีที่ยังไม่ได้เชื่อม) — ทับเฉพาะเดือนที่ดึง ไม่ลบเดือนเก่า
      const months = monthsToFetch(todayInTimeZone(new Date(), "Asia/Bangkok"));
      const monthSpend = await fetchAccountMonthSpend({
        fetch, token, sleep, version: graphVersion(),
        accountIds: rows.map((row) => row.external_account_id), months,
      });
      const { data: prior } = await db.from("ad_account_snapshots").select("external_account_id,month_spend");
      const priorById = new Map((prior ?? []).map((row) => [row.external_account_id, row.month_spend ?? {}]));
      const fetchedAt = new Date().toISOString();
      const { error } = await db.from("ad_account_snapshots")
        .upsert(rows.map((row) => ({
          ...row, fetched_at: fetchedAt,
          month_spend: { ...(priorById.get(row.external_account_id) ?? {}), ...(monthSpend[row.external_account_id] ?? {}) },
        })), { onConflict: "external_account_id" });
      if (error) throw error;
    }
    /* รายการตัดบัตรจริงของ Meta (29 ก.ย.) — ปุ่มเดียวกันดึงให้ด้วย ไม่ต้องรอรอบ 09:00 · ล้มไม่ทำให้ snapshot ล้ม */
    let charges = null;
    if (rows.length) try {
      const result = await syncBillingCharges({
        db, fetch, token, sleep, version: graphVersion(),
        accountIds: rows.map((row) => row.external_account_id), today: todayInTimeZone(new Date(), "Asia/Bangkok"),
        since: billingSince,
      });
      charges = { rows: result.rows, failedAccounts: result.failed.length, stored: !result.error, since: result.since };
      if (result.error) console.error("[ads-snapshot] billing charges", result.error);
    } catch (error) {
      console.error("[ads-snapshot] billing charges", error instanceof Error ? error.message : error);
    }
    return json(request, { accounts: rows.length, charges });
  } catch (error) {
    const code = publicSyncCode(error);
    console.error("[ads-snapshot]", code, error instanceof Error ? error.message : "");
    return json(request, { error: code }, 500);
  }
});
