import { activeMemberUserIds, corsHeaders, decryptTokenFor, env, json, publicErrorCode, requireMember } from "../_shared/adsOAuth.ts";
import { refreshGoogleAccessToken } from "../_shared/googleOAuth.js";
import { hasReports, readReports, reportRange, TEAMDEE } from "../_shared/googleWeb.js";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request) });
  if (request.method !== "POST") return json(request, {error:"METHOD_NOT_ALLOWED"},405);
  try {
    const { db, isLead } = await requireMember(request);
    const { days, optimize, endDate } = await request.json().catch(() => ({})) ?? {};
    const now = new Date();
    try {
      if (optimize !== true && ![7, 28, 90].includes(days)) throw new Error("INVALID_RANGE");
      reportRange(days, now, optimize === true, endDate);
    } catch {
      return json(request, {error:"INVALID_RANGE"}, 400);
    }
    const {data:accounts,error} = await db.from("ad_authorized_accounts").select("authorization_id")
      .eq("external_account_id",TEAMDEE.customer).eq("is_manager",false);
    if (error) throw error;
    const pending = {connected:false,isLead};
    if (!accounts.length) return json(request,pending);
    const {data:auths,error:authError} = await db.from("ad_provider_authorizations")
      .select("id,user_id,provider,scopes,token_ciphertext,token_iv")
      .eq("provider","google").eq("status","connected").in("id",accounts.map(a=>a.authorization_id)).order("updated_at",{ascending:false});
    if (authError) throw authError;
    const active = await activeMemberUserIds(db);
    const auth = auths.find(a => active.has(a.user_id) && hasReports(a.scopes));
    if (!auth) return json(request,pending);
    const fresh = await refreshGoogleAccessToken({clientId:env("GOOGLE_OAUTH_CLIENT_ID"), clientSecret:env("GOOGLE_OAUTH_CLIENT_SECRET"),
      refreshToken:await decryptTokenFor(auth,"google"), fetch});
    const reports = await readReports({token:fresh.accessToken,days,endDate,now,fetch,optimize:optimize === true});
    const {data:connection,error:connectionError} = await db.from("ad_connections").select("id,last_success_at,status")
      .eq("provider","google").eq("brand_id","b_td").eq("external_account_id",TEAMDEE.customer)
      .eq("authorization_id",auth.id).neq("status","disabled").maybeSingle();
    if (connectionError) throw connectionError;
    return json(request,{connected:true,isLead,...reports,connection});
  } catch (e) {
    if (e instanceof Error && e.message === "TOKEN_EXPIRED") return json(request,{connected:false,expired:true});
    const error = publicErrorCode(e,"REPORT_FAILED");
    return json(request,{error},error === "AUTH_REQUIRED" ? 401 : error === "MEMBER_REQUIRED" ? 403 : 502);
  }
});
