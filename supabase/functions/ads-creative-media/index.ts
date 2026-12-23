// Same authorization boundary as ads-preview. No writes, no ad changes, no binary storage.
import { activeMemberUserIds, corsHeaders, decryptTokenFor, graphVersion, json, requireTeamLead } from "../_shared/adsOAuth.ts";
import { publicSyncCode } from "../_shared/adsSyncJob.js";
import { syncError } from "../_shared/metaInsights.js";
import { recoverMetaMedia, recoveryTargets } from "../_shared/creativeRecovery.js";

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST") return json(request, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const { db } = await requireTeamLead(request);
    const body = await request.json().catch(() => null);
    const connectionId = body?.connectionId;
    if (typeof connectionId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(connectionId))
      throw syncError("CONNECTION_ID_REQUIRED");
    const targets = recoveryTargets(body.ads);
    const { data: account, error } = await db.from("ad_connections")
      .select("id,provider,status,authorization_id,external_account_id").eq("id", connectionId).maybeSingle();
    if (error || !account || account.provider !== "meta" || account.status !== "connected" || !account.authorization_id)
      throw syncError("CONNECTION_NOT_READY");
    const { data: auth, error: authError } = await db.from("ad_provider_authorizations")
      .select("provider,user_id,token_ciphertext,token_iv,status,expires_at,scopes").eq("id", account.authorization_id).maybeSingle();
    if (authError || !auth || auth.provider !== "meta" || auth.status !== "connected" ||
        !(await activeMemberUserIds(db)).has(auth.user_id)) throw syncError("AUTHORIZATION_NOT_READY");
    if (auth.expires_at && Date.parse(auth.expires_at) <= Date.now()) throw syncError("META_TOKEN_INVALID");

    // Exact DB identity per item, including the account. A missing creative needs an actual ad-level fact.
    const known = await Promise.all(targets.map(async ({ adId, creativeId }) => {
      const query = db.from("ad_creatives")
        .select("connection_id,external_ad_id,external_creative_id,effective_story_id,media_assets,format")
        .eq("connection_id", connectionId).eq("external_ad_id", adId);
      if (creativeId) query.eq("external_creative_id", creativeId);
      const { data, error } = await query.order("media_refreshed_at", { ascending: false, nullsFirst: false }).limit(1);
      if (error) throw syncError("CREATIVE_SYNC_FAILED");
      if (data?.length) return data[0];
      if (creativeId) return null;
      const facts = await db.from("ad_daily_facts").select("ad_id").eq("connection_id", connectionId)
        .eq("level", "ad").eq("ad_id", adId).limit(1);
      if (facts.error) throw syncError("CREATIVE_SYNC_FAILED");
      return facts.data?.length ? { connection_id: connectionId, external_ad_id: adId, media_assets: [] } : null;
    }));
    const allowed = known.filter(Boolean);
    if (!allowed.length) throw syncError("AD_NOT_FOUND");
    const token = await decryptTokenFor(auth, "meta");
    const signal = AbortSignal.timeout(20000);
    const items = await recoverMetaMedia(allowed, {
      accountId: account.external_account_id, version: graphVersion(), token, scopes: auth.scopes ?? [],
      deadline: Date.now() + 18500, fetch: (url: string, opts: RequestInit) => fetch(url, { ...opts, signal }),
    });
    return json(request, { items });
  } catch (error) {
    const code = publicSyncCode(error, "CREATIVE_SYNC_FAILED");
    const status = code === "AUTH_REQUIRED" ? 401 : code === "TEAM_LEAD_REQUIRED" ? 403 :
      ["AD_ID_INVALID", "CONNECTION_ID_REQUIRED"].includes(code) ? 400 : code === "AD_NOT_FOUND" ? 404 :
        code === "META_RATE_LIMIT" ? 429 : 502;
    return json(request, { error: code }, status);
  }
});
