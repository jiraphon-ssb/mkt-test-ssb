// Read-through only. Never put a token, a raw Graph response or a video file in this response.
import { buildAccountAdsUrl, creativeRowFromAd, applyImageHashUrls, enrichRowsWithPosts, fetchImageUrls, hashesNeedingUrl } from "./metaCreative.js";
import { fetchGraphJson, syncError } from "./metaInsights.js";

export const RECOVERY_BATCH = 8;
const numeric = value => typeof value === "string" && /^\d{1,30}$/.test(value);

export function recoveryTargets(input) {
  if (!Array.isArray(input) || !input.length || input.length > RECOVERY_BATCH) throw syncError("AD_ID_INVALID");
  const seen = new Set();
  return input.map(item => {
    const { adId, creativeId = null } = item ?? {};
    if (!numeric(adId) || seen.has(adId) || (creativeId !== null && !numeric(creativeId))) throw syncError("AD_ID_INVALID");
    seen.add(adId);
    return { adId, creativeId };
  });
}

function safeImage(value) {
  if (!value || typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !/(^|\.)(fbcdn\.net|cdninstagram\.com|facebook\.com)$/i.test(url.hostname)) return null;
    if ([...url.searchParams.keys()].some(k => /^(access_token|appsecret_proof|authorization|token)$/i.test(k))) return null;
    return url.href;
  } catch { return null; }
}

function output(row) {
  const media = row.media_assets.slice(0, 20).map(item => ({
    type: item.type === "video" ? "video" : "image",
    imageUrl: safeImage(item.imageUrl), thumbnailUrl: safeImage(item.thumbnailUrl),
  })).filter(item => item.imageUrl || item.thumbnailUrl);
  return media.length ? { adId: row.external_ad_id, format: row.format, media } : null;
}

// The DB provides story IDs, never the caller. Prefer the original post even for an archived ad.
// Only fetch individual ads when no post is available. Never scan the whole account for a card.
export async function recoverMetaMedia(known, { accountId, version, token, scopes, fetch, deadline }) {
  const opts = { version, token, fetch, deadline, maxRetries: 0 };
  const fields = new URL(buildAccountAdsUrl({ version, accountId })).searchParams.get("fields");
  const restored = new Map();
  const postScope = scopes.includes("pages_show_list") && scopes.includes("pages_read_engagement");
  const stopOnLimit = code => {
    if (code === "META_RATE_LIMIT" || code === "META_TOKEN_INVALID") throw syncError(code);
  };
  async function fromPosts(rows) {
    if (!postScope || !rows.length) return;
    const result = await enrichRowsWithPosts(rows, { ...opts, scopes, concurrency: 2 });
    stopOnLimit(result.reason);
    for (const row of result.rows) {
      if (!row.media_assets.some(m => m.source === "post")) continue;
      const safe = output(row);
      if (safe) restored.set(safe.adId, safe);
    }
  }
  const posts = known.filter(r => r.effective_story_id && (!r.media_assets.length || r.media_assets.every(m => ["post","creative"].includes(m.source))));
  await fromPosts(posts.map(r => ({ ...r, media_assets: [] })));
  const ads = [];
  for (const original of known) {
    if (Date.now() >= deadline) break;
    const id = original.external_ad_id;
    if (restored.has(id) || !numeric(id)) continue;
    const url = new URL(`https://graph.facebook.com/${version}/${id}`);
    url.searchParams.set("fields", "account_id," + fields);
    try {
      const { payload } = await fetchGraphJson(url, opts);
      if (payload?.id !== id || String(payload.account_id) !== accountId.slice(4)) continue;
      const next = creativeRowFromAd(payload, original.connection_id);
      if (!next) continue;
      if (original.effective_story_id && next.effective_story_id !== original.effective_story_id) continue;
      if (original.external_creative_id && original.external_creative_id !== next.external_creative_id &&
          !original.effective_story_id) continue;
      ads.push(next);
    } catch (error) { stopOnLimit(error?.code); }
  }
  const hashes = hashesNeedingUrl(ads);
  let resolved = ads;
  if (hashes.length && Date.now() < deadline) {
    const { urls, reason } = await fetchImageUrls({ ...opts, accountId, hashes });
    stopOnLimit(reason);
    resolved = applyImageHashUrls(ads, urls);
  }
  const attempted = new Set(posts.map(r => r.external_ad_id));
  if (Date.now() < deadline) await fromPosts(resolved.filter(r => !attempted.has(r.external_ad_id)));
  for (const row of resolved) {
    // A boosted post's generic creative thumbnail can be the page avatar.
    if (row.effective_story_id && row.media_assets.every(m => m.source === "creative")) continue;
    const safe = output(row);
    if (safe && !restored.has(safe.adId)) restored.set(safe.adId, safe);
  }
  return [...restored.values()];
}
