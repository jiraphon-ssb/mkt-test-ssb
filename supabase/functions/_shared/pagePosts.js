import { fetchAllPages, fetchGraphJson } from "./metaInsights.js";
import { buildBusinessPagesUrl, buildBusinessesUrl, buildPageTokensUrl, postMediaFrom } from "./metaCreative.js";
import { postText } from "./postText.js";

const DAY = 86_400_000;
const known = n => Number.isSafeInteger(n) && n >= 0;
const fields = "id,created_time,message,permalink_url,full_picture,is_eligible_for_promotion,is_hidden,is_expired,is_published,attachments{media_type,type,media,subattachments.limit(2){media_type}}";

// Discovery is on demand, by the connected team lead only. Never send page
// tokens or other businesses' post contents to the selector.
export async function discoverPages({ version, fetch, token, scopes }) {
  const opts = { fetch,token,maxRetries:0,maxPages:10 };
  const found = new Map();
  let partial = false;
  const collect = async endpoint => {
    const url = new URL(endpoint);
    url.searchParams.set("fields","id,name");
    const { rows } = await fetchAllPages(url.toString(),opts);
    for (const p of rows) if (/^\d+$/.test(p?.id) && typeof p.name==="string") {
      const name = postText(p.name,150);
      if (name) found.set(String(p.id),name);
    }
  };
  await collect(buildPageTokensUrl({version}));
  if (scopes.includes("business_management")) {
    try {
      const { rows } = await fetchAllPages(buildBusinessesUrl({version}),opts);
      for (const b of rows) for (const edge of ["owned_pages","client_pages"]) {
        try { await collect(buildBusinessPagesUrl({version,businessId:b.id,edge})); }
        catch { partial = true; }
      }
    } catch { partial = true; }
  }
  return { pages:[...found].map(([id,name])=>({id,name})), partial };
}

// An unsplit lifetime total, or a missing paid bucket, cannot prove organic performance.
export function splitViews(payload) {
  const metric = payload?.data?.find(m => m.name === "post_media_view" && m.period === "lifetime");
  const buckets = new Map();
  function take(key, value) {
    const flag = String(key).toLowerCase();
    if (!["true","false","0","1"].includes(flag) || !known(value)) return;
    const k = flag === "true" || flag === "1" ? "paid" : "organic";
    buckets.set(k, buckets.has(k) ? null : value);
  }
  const breakdown = metric?.total_value?.breakdowns?.find(b =>
    b.dimension_keys?.length === 1 && b.dimension_keys[0] === "is_from_ads");
  if (breakdown) {
    for (const r of breakdown.results ?? []) if (r.dimension_values?.length === 1) take(r.dimension_values[0], r.value);
  } else if (metric?.values?.length === 1) {
    const value = metric.values[0].value;
    const parts = value?.is_from_ads ?? value;
    if (!parts || typeof parts !== "object" || Array.isArray(parts)) return null;
    for (const [k,v] of Object.entries(parts)) take(k,v);
  }
  const organic = buckets.get("organic"), paid = buckets.get("paid");
  return known(organic) && known(paid) ? { organic, paid } : null;
}

function safeMedia(input, sites) {
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !sites.some(site => url.hostname === site || url.hostname.endsWith("." + site))) return null;
    for (const key of url.searchParams.keys()) if (/token|appsecret|authorization/i.test(key)) return null;
    return url.href;
  } catch { return null; }
}

// A transient PostgREST rejection must not look like a missing ad account.
// Retry the same read or timestamp-idempotent RPC once with the same credentials.
// Never retry a permission denial or a Meta request here.
export async function pageDbRequest(request, pause = ms => new Promise(resolve=>setTimeout(resolve,ms))) {
  const result = await request();
  if (result.error?.code !== "PGRST303") return result;
  await pause(1200);
  return await request();
}

export function pagePost(raw, page, at) {
  const story = String(raw?.id ?? ""), time = Date.parse(raw?.created_time);
  if (!/^\d+_\d+$/.test(story) || story.split("_")[0] !== page || !Number.isFinite(time) ||
      time > at || at-time > 180*DAY || raw.is_published === false || raw.is_expired || raw.is_hidden) return null;
  const media = postMediaFrom(raw);
  return { story, published:new Date(time).toISOString(), caption:postText(raw.message,500),
    format:raw.attachments?.data?.length || raw.full_picture ? media.format : "text",
    eligible:typeof raw.is_eligible_for_promotion === "boolean" ? raw.is_eligible_for_promotion : null,
    picture:safeMedia(raw.full_picture ?? media.media[0]?.imageUrl, ["fbcdn.net","facebook.com","fbsbx.com"]),
    link:safeMedia(media.permalink, ["facebook.com","fb.watch"]) };
}

async function scanPage(target, { version, token, at, fetch, scopes }) {
  const page = target.page_id;
  if (!/^\d+$/.test(page) || !/^v\d+\.\d+$/.test(version)) throw new Error("INVALID_PAGE");
  if (!scopes.includes("pages_show_list") || !scopes.includes("pages_read_engagement")) return { state:"permission" };
  const url = "https://graph.facebook.com/" + version + "/" + page;
  const { payload } = await fetchGraphJson(url + "?fields=id,name,access_token", { fetch, token, maxRetries:0 });
  if (String(payload?.id) !== page || !payload.access_token) return { state:"permission" };
  const opts = { fetch, token:payload.access_token, maxRetries:0 };
  const params = new URLSearchParams({ fields, since:String(Math.floor((at - 180*DAY)/1000)), limit:"100" });
  const read = () => fetchAllPages(url + "/published_posts?" + params, { ...opts, maxPages:15 });
  // A Page may not expose optional promotion fields. Retry only a field error,
  // retaining published/hidden checks and leaving eligibility unknown.
  const { rows } = await read().catch(error => {
    if (error?.code !== "META_API_ERROR" || !/field|parameter/i.test(error.detail)) throw error;
    params.set("fields",fields.replace("is_eligible_for_promotion,","").replace("is_expired,",""));
    return read();
  });
  const posts = [...new Map(rows.map(r => pagePost(r,page,at)).filter(Boolean).map(p => [p.story,p])).values()];
  let state = scopes.includes("read_insights") ? "ready" : "insights";
  // One daily scan, only posts in the first 24–48 h observation window. The DB
  // retains the first successful observation even if a manual refresh follows.
  if (state === "ready") for (const post of posts) {
    const age = at-Date.parse(post.published);
    if (age < DAY || age >= 2*DAY) continue;
    try {
      const path = "https://graph.facebook.com/" + version + "/" + post.story +
        "/insights?metric=post_media_view&period=lifetime&breakdown=is_from_ads";
      const result = await fetchGraphJson(path, opts);
      const views = splitViews(result.payload);
      if (views) Object.assign(post, views);
      else state = "partial";
    } catch (error) {
      state = "partial";
      if (error?.code === "META_RATE_LIMIT") break;
    }
  }
  return { name:postText(payload.name,150) || null, posts, state };
}

// Independent of paid delivery. A page error never relabels a paid creative
// refresh as a failure or exposes a provider error, access token or paging URL.
export async function refreshPagePosts({ db, connectionId, token, version, scopes, fetch, deadline, now = Date.now }) {
  const summary = { total:0, checked:0, posts:0, reason:null };
  try {
    const { data, error } = await pageDbRequest(() => db.rpc("ads_page_targets", { p_connection:connectionId }));
    if (error || !Array.isArray(data)) throw new Error("PAGE_TARGETS");
    summary.total = data.length;
    const queue = [...data];
    async function worker() {
      while (queue.length && now() < deadline) {
        const target = queue.shift(), at = now();
        let result;
        try {
          result = await scanPage(target,{ version, token, at, fetch, scopes });
        } catch (err) {
          result = { state:err?.code === "META_PERMISSION" ? "permission" : "failed" };
        }
        const input = { p_connection:connectionId, p_brand:target.brand_id,
          p_page:target.page_id, p_at:new Date(at).toISOString(), p_name:result.name ?? null,
          p_state:result.state, p_posts:result.posts ?? [] };
        const { error } = await pageDbRequest(() => db.rpc("ads_page_snapshot",input));
        if (error) {
          summary.reason = error.code==="PGRST102" ? "PAGE_INVALID_PAYLOAD" : "PAGE_WRITE_FAILED";
          continue;
        }
        if (result.state !== "ready") summary.reason ??= "PAGE_" + result.state.toUpperCase();
        if (result.posts) { summary.checked++; summary.posts += result.posts.length; }
      }
    }
    await Promise.all([worker(),worker(),worker()]);
    if (queue.length) summary.reason ??= "PAGE_DEADLINE";
  } catch { summary.reason = "PAGE_REFRESH_FAILED"; }
  return summary;
}
