/* Explicit display allowlist only. No raw API responses, headers, URL secrets or audience member data. */
import { DEFAULT_OPENAI_LEAD_EVENT, OPENAI_LEAD_EVENTS } from "./openaiAdsReports.js";
import { fetchAllPages, syncError } from "./metaInsights.js";
import { fetchSearchStream, searchStreamUrl } from "./googleAdsReports.js";

const META_FIELDS = {
  campaigns:
    "id,name,status,effective_status,objective,buying_type,special_ad_categories,daily_budget,lifetime_budget,budget_remaining,bid_strategy,start_time,stop_time",
  adsets:
    "id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,daily_min_spend_target,daily_spend_cap,bid_strategy,bid_amount,optimization_goal,billing_event,destination_type,start_time,end_time,adset_schedule,attribution_spec,learning_stage_info,promoted_object,targeting",
  ads:
    "id,name,campaign_id,adset_id,status,effective_status,creative{id,actor_id,instagram_user_id,title,body,link_url,object_story_spec,call_to_action_type,url_tags,asset_feed_spec}",
};
const array = (x) => Array.isArray(x) ? x : [];
const list = (values) =>
  [...new Set(values.filter((v) => typeof v === "string" || typeof v === "number").map(String).filter(Boolean))].sort();
const clean = (data) =>
  Object.fromEntries(Object.entries(data).filter(([, v]) => v != null && v !== "" && (!Array.isArray(v) || v.length)));
const named = (xs) => array(xs).map((x) => typeof x === "object" ? x?.name ?? x?.id ?? x?.key : x);
const amount = (v, divisor) => v != null && v !== "" && Number.isFinite(Number(v)) && divisor > 0 ? Number(v) / divisor : null;
function safeDestination(raw) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    return url.origin + url.pathname;
  } catch {
    return null;
  }
}
const utms = (tags) =>
  [...new URLSearchParams(tags || "")].filter(([key]) => /^utm_(source|medium|campaign|term|content|id)$/i.test(key)).map(([k, v]) =>
    k + "=" + v
  ).join("&");
function record(level, id, name, campaign, group, settings) {
  if (!id || !campaign || level === "adset" && !group) throw syncError("SETTINGS_ROW_INVALID");
  return {
    level,
    object_id: String(id),
    object_name: name || null,
    campaign_id: String(campaign),
    ad_group_id: String(group || ""),
    settings: clean(settings),
  };
}
export function metaSettingsUrl(edge, version, accountId) {
  const id = String(accountId ?? "").replace(/^act_/, "");
  if (!Object.hasOwn(META_FIELDS, edge) || !/^v\d+\.\d+$/.test(version) || !/^\d+$/.test(id)) throw syncError("ACCOUNT_ID_INVALID");
  const url = new URL(`https://graph.facebook.com/${version}/act_${id}/${edge}`);
  url.searchParams.set("fields", META_FIELDS[edge]);
  url.searchParams.set("limit", edge === "campaigns" ? "200" : edge === "adsets" ? "150" : "100");
  return url.toString();
}
function locationText(geo) {
  if (!geo) return [];
  return list(["countries", "regions", "cities", "zips", "location_types"].flatMap((k) => named(geo[k])));
}
export function normalizeMetaSettings({ campaigns, adsets, ads }, connection) {
  const money = (v) => amount(v, connection.config?.currencyOffset ?? 100);
  const common = (x) => ({ status: x.status, effective_status: x.effective_status, timezone: connection.timezone });
  const terms = (x) => ({
    ...common(x),
    daily_budget: money(x.daily_budget),
    lifetime_budget: money(x.lifetime_budget),
    bid_strategy: x.bid_strategy,
    start_time: x.start_time,
    end_time: x.end_time ?? x.stop_time,
  });
  const c = campaigns.map((x) =>
    record("campaign", x.id, x.name, x.id, "", {
      ...terms(x),
      objective: x.objective,
      buying_type: x.buying_type,
      special_categories: x.special_ad_categories,
      budget_remaining: money(x.budget_remaining),
      budget_level: money(x.daily_budget) > 0 || money(x.lifetime_budget) > 0 ? "งบแคมเปญ (CBO)" : null,
    })
  );
  const g = adsets.map((x) => {
    const t = x.targeting ?? {}, obj = x.promoted_object ?? {}, branches = [t, ...array(t.flexible_spec)];
    return record("adset", x.id, x.name, x.campaign_id, x.id, {
      ...terms(x),
      budget_level: money(x.daily_budget) > 0 || money(x.lifetime_budget) > 0 ? "งบที่ชุดโฆษณา (ABO)" : null,
      adset_min: money(x.daily_min_spend_target),
      adset_max: money(x.daily_spend_cap),
      bid_amount: money(x.bid_amount),
      billing_event: x.billing_event,
      optimization_goal: x.optimization_goal,
      destination_type: x.destination_type,
      location: locationText(t.geo_locations),
      excluded_locations: locationText(t.excluded_geo_locations),
      age: t.age_min != null && t.age_max != null ? x.targeting.age_min + "–" + x.targeting.age_max : null,
      languages: list(named(t.locales)),
      genders: array(t.genders).map((g) => g === 1 ? "ชาย" : g === 2 ? "หญิง" : String(g)),
      interests: list(branches.flatMap((b) => named(b.interests))),
      behaviors: list(branches.flatMap((b) => named(b.behaviors))),
      excluded_interests: list(named(t.exclusions?.interests)),
      excluded_behaviors: list(named(t.exclusions?.behaviors)),
      audience: list(named(t.custom_audiences)),
      excluded: list(named(t.excluded_custom_audiences)),
      expansion: t.targeting_automation?.advantage_audience == null
        ? null
        : Boolean(Number(t.targeting_automation.advantage_audience)),
      platforms: t.publisher_platforms,
      devices: t.device_platforms,
      operating_systems: t.user_os,
      placements: list(
        ["facebook", "instagram", "messenger", "audience_network", "threads"].flatMap((p) =>
          array(t[p + "_positions"]).map((v) => p + " · " + v)
        ),
      ),
      attribution: array(x.attribution_spec).map((a) =>
        [a.event_type, a.window_days != null ? a.window_days + " วัน" : null].filter(Boolean).join(" ")
      ),
      schedule: array(x.adset_schedule).map((a) =>
        [array(a.days).join(","), a.start_minute, a.end_minute, a.timezone_type].filter((v) => v != null).join(" · ")
      ),
      learning: x.learning_stage_info?.status,
      pixel: obj.pixel_id,
      event: obj.custom_event_type || obj.custom_conversion_id,
      page: obj.page_id,
    });
  });
  const a = ads.map((x) => {
    const cr = x.creative ?? {}, story = cr.object_story_spec ?? {}, feed = cr.asset_feed_spec ?? {};
    const creative = story.link_data ?? story.video_data ?? story.photo_data ?? {};
    const dest = cr.link_url || creative.link || creative.call_to_action?.value?.link || feed.link_urls?.[0]?.website_url;
    return record("ad", x.id, x.name, x.campaign_id, x.adset_id, {
      ...common(x),
      creative_id: cr.id,
      page: story.page_id ?? cr.actor_id,
      instagram: story.instagram_user_id ?? cr.instagram_user_id,
      headline: cr.title ?? creative.name ?? creative.title ?? array(feed.titles).map((y) => y.text),
      text: cr.body ?? creative.message ?? array(feed.bodies).map((y) => y.text),
      description: creative.description ?? creative.link_description ?? array(feed.descriptions).map((y) => y.text),
      cta: cr.call_to_action_type ?? creative.call_to_action?.type ?? feed.call_to_action_types,
      destination: safeDestination(dest),
      url_tags: utms(cr.url_tags),
      format: feed.ad_formats ??
        (story.video_data ? "วิดีโอ" : creative.child_attachments?.length ? "คารูเซล" : story.photo_data ? "รูปภาพ" : null),
    });
  });
  return [...c, ...g, ...a];
}

const QUERIES = {
  campaigns:
    "SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.network_settings.target_google_search, campaign.network_settings.target_search_network, campaign.network_settings.target_content_network, campaign.bidding_strategy_type, campaign.start_date_time, campaign.end_date_time, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'",
  groups:
    "SELECT campaign.id, ad_group.id, ad_group.name, ad_group.status, ad_group.cpc_bid_micros FROM ad_group WHERE ad_group.status != 'REMOVED'",
  keywords:
    "SELECT ad_group.id, ad_group_criterion.negative, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type FROM ad_group_criterion WHERE ad_group_criterion.type = 'KEYWORD' AND ad_group_criterion.status = 'ENABLED'",
  ads:
    "SELECT campaign.id, ad_group.id, ad_group_ad.status, ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.type, ad_group_ad.ad.final_urls, ad_group_ad.ad.responsive_search_ad.path1, ad_group_ad.ad.responsive_search_ad.path2, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED'",
  assetGroups:
    "SELECT campaign.id, asset_group.id, asset_group.name, asset_group.status, asset_group.final_urls FROM asset_group WHERE asset_group.status != 'REMOVED'",
  signals: "SELECT asset_group_signal.resource_name, asset_group_signal.search_theme.text FROM asset_group_signal",
  assets:
    "SELECT asset_group.id, asset.id, asset.name, asset.type, asset.text_asset.text, asset_group_asset.field_type, asset_group_asset.status FROM asset_group_asset WHERE asset_group_asset.status != 'REMOVED'",
};
export function normalizeGoogleSettings({ campaigns, groups, keywords, ads, assetGroups, assets, signals = [] }, connection) {
  const micro = (v) => amount(v, 1e6);
  const byGroup = new Map();
  const themes = new Map();
  for (const { assetGroupSignal: signal } of signals) {
    const id = signal?.resourceName?.split("/").at(-1)?.split("~")[0];
    if (id && signal.searchTheme?.text) {
      if (!themes.has(id)) themes.set(id, []);
      themes.get(id).push(signal.searchTheme.text);
    }
  }
  const networks = (settings) =>
    Object.entries({ targetGoogleSearch: "Google Search", targetSearchNetwork: "Search partners", targetContentNetwork: "Display" })
      .filter(([key]) => settings?.[key] === true).map(([, name]) => name);
  const assetCampaign = new Map(assetGroups.map((r) => [r.assetGroup.id, r.campaign.id]));
  for (const r of keywords) {
    const v = r.adGroupCriterion, id = r.adGroup.id;
    if (!byGroup.has(id)) byGroup.set(id, { keywords: [], negatives: [] });
    if (v.keyword?.text) {
      byGroup.get(id)[v.negative ? "negatives" : "keywords"].push([v.keyword.text, v.keyword.matchType].filter(Boolean).join(" · "));
    }
  }
  return [
    ...campaigns.map(({ campaign: c, campaignBudget: b }) =>
      record("campaign", c.id, c.name, c.id, "", {
        campaign_type: c.advertisingChannelType,
        status: c.status,
        networks: networks(c.networkSettings),
        bid_strategy: c.biddingStrategyType,
        daily_budget: micro(b?.amountMicros),
        start_time: c.startDateTime,
        end_time: c.endDateTime,
        timezone: connection.timezone,
      })
    ),
    ...groups.map(({ campaign: c, adGroup: g }) => {
      const words = byGroup.get(g.id);
      return record("adset", g.id, g.name, c.id, g.id, {
        status: g.status,
        bid_amount: micro(g.cpcBidMicros),
        keywords: list(words?.keywords ?? []),
        negatives: list(words?.negatives ?? []),
      });
    }),
    ...ads.map(({ campaign: c, adGroup: g, adGroupAd: row }) => {
      const a = row.ad, rsa = a.responsiveSearchAd ?? {};
      return record("ad", a.id, a.name || rsa.headlines?.[0]?.text, c.id, g.id, {
        format: a.type,
        status: row.status,
        destination: safeDestination(a.finalUrls?.[0]),
        path: [rsa.path1, rsa.path2].filter(Boolean).join("/"),
        headline: array(rsa.headlines).map((h) => h.text),
        description: array(rsa.descriptions).map((h) => h.text),
      });
    }),
    ...assetGroups.map(({ campaign: c, assetGroup: g }) =>
      record("adset", g.id, g.name, c.id, g.id, {
        status: g.status,
        themes: list(themes.get(g.id) ?? []),
        destination: safeDestination(g.finalUrls?.[0]),
      })
    ),
    ...assets.filter((r) => assetCampaign.has(r.assetGroup.id)).map(({ assetGroup: g, asset: a, assetGroupAsset: link }) =>
      record(
        "ad",
        ["asset", g.id, a.id, link.fieldType].join(":"),
        a.name || a.textAsset?.text || link.fieldType,
        assetCampaign.get(g.id),
        g.id,
        { creative_id: a.id, asset_type: link.fieldType, format: a.type, status: link.status, text: a.textAsset?.text },
      )
    ),
  ];
}

// OpenAI's approved reporting feed exposes identity and measured event, not ad delivery configuration.
export function settingsFromReports(facts, connection) {
  const rows = new Map();
  const configured = connection.config?.leadEvent;
  const event = OPENAI_LEAD_EVENTS.includes(configured) ? configured : DEFAULT_OPENAI_LEAD_EVENT;
  for (const f of [...facts].sort((a, b) => String(a.fact_date).localeCompare(String(b.fact_date)))) {
    if (!f.campaign_id) continue;
    const common = { timezone: connection.timezone, event };
    for (
      const [level, id, name, group] of [["campaign", f.campaign_id, f.campaign_name, ""], [
        "adset",
        f.ad_group_id,
        f.ad_group_name,
        f.ad_group_id,
      ], ["ad", f.ad_id, f.ad_name, f.ad_group_id]]
    ) {
      if (id) rows.set(level + ":" + id, record(level, id, name, f.campaign_id, group, common));
    }
  }
  return [...rows.values()];
}
export async function readSettings({ connection, version, token, loginCustomerId, fetch, sleep, facts }) {
  const accountId = connection.external_account_id;
  if (connection.provider === "meta") {
    // Validate the account first. Then overlap the two independent page chains,
    // keeping cursors sequential within each and committing only complete batches.
    const readEdge = async (edge) =>
      (await fetchAllPages(metaSettingsUrl(edge, version, accountId), { fetch, token, sleep, maxRetries: 1 })).rows;
    const campaigns = await readEdge("campaigns");
    const [adsets, ads] = await Promise.all([readEdge("adsets"), readEdge("ads")]);
    return normalizeMetaSettings({ campaigns, adsets, ads }, connection);
  }
  if (connection.provider === "google") {
    const blocks = {};
    for (const [key, query] of Object.entries(QUERIES)) {
      if (["signals", "assets"].includes(key) && !blocks.assetGroups.length) {
        blocks[key] = [];
        continue;
      }
      const { batches } = await fetchSearchStream({
        url: searchStreamUrl({ customerId: accountId }),
        query,
        accessToken: token,
        loginCustomerId,
        fetch,
        sleep,
        maxRetries: 1,
      });
      if (batches.some((b) => b.error || (b.results != null && !Array.isArray(b.results)))) throw syncError("SETTINGS_ROW_INVALID");
      blocks[key] = batches.flatMap((b) => b.results ?? []);
    }
    return normalizeGoogleSettings(blocks, connection);
  }
  if (connection.provider === "openai") return settingsFromReports(facts, connection);
  throw syncError("PROVIDER_NOT_SUPPORTED");
}

export async function syncAdSettings({ db, connection, token, version, loginCustomerId, fetch, sleep, facts, now = new Date(),
  checkOnly = false, deadline = Infinity, requireInventory = false }) {
  // Optional reads run only after facts have committed. Never surface provider text or credentials.
  const controller = new AbortController();
  const budget = Math.min(connection.provider === "meta" ? 75_000 : 25_000, deadline - Date.now());
  if (budget <= 0) return { read: 0, written: 0, error: "SETTINGS_TIMEOUT" };
  const timer = setTimeout(() => controller.abort(), budget);
  try {
    const signal = controller.signal;
    const guardedFetch = (url, options) => {
      signal.throwIfAborted();
      return fetch(url, { ...options, redirect: "error", signal });
    };
    const pause = async (ms) => { signal.throwIfAborted(); await sleep(ms); };
    const rows = await readSettings({ connection, token, version, loginCustomerId, fetch: guardedFetch, sleep: pause, facts });
    signal.throwIfAborted();
    const unique = new Map(rows.map((r) => [r.level + ":" + r.object_id, r]));
    if (unique.size !== rows.length) throw syncError("SETTINGS_ROW_INVALID");
    if (requireInventory && ["campaign", "adset", "ad"].some((level) => !rows.some((r) => r.level === level))) {
      return { read: 0, written: 0, error: "SETTINGS_INCOMPLETE" };
    }
    if (checkOnly || !rows.length) return { read: rows.length, written: 0, error: null };
    clearTimeout(timer);
    const { data, error } = await db.rpc("record_ad_settings", {
      p_connection_id: connection.id,
      p_observed_at: now.toISOString(),
      p_rows: rows,
    });
    if (error) return { read: rows.length, written: 0, error: "SETTINGS_WRITE_FAILED" };
    return { read: rows.length, written: data, error: null };
  } catch {
    return { read: 0, written: 0, error: controller.signal.aborted ? "SETTINGS_TIMEOUT" : "SETTINGS_READ_FAILED" };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
