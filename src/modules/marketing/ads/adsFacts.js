import { accountFreshness } from "./adsFreshness.js";
import { ADS_PROVIDERS, META_RESULT_EVENTS, OPENAI_RESULT_EVENTS, metaResultLabel, openAiResultLabel } from "./adsConnectorContract.js";

/* ============================================================
   adsFacts — ยอดจริงจาก ad_daily_facts → "การ์ดแอด" รูปเดียวกับ mock (pure · มีเทส)
   ทุกหน้า ads คำนวณจากการ์ด → ต่อข้อมูลจริงได้โดยไม่เขียนตัวคำนวณใหม่
   กติกา: ไม่ผสมยอดจำลองกับยอดจริง · null ≠ 0 · วันนี้ยังไม่จบ = provisional
   ============================================================ */
/* ป้ายที่คนอ่านเข้าใจ — "Meta Pilot" เป็นชื่อภายใน ไม่ได้บอกว่าตัวเลขมาจากไหน
   (ค่าคีย์ 'meta_pilot' / 'mock' ยังเดิม มีข้อมูลใน localStorage และฐานอ้างอยู่) */
export const ADS_SOURCE_OPTIONS = [["mock", "ตัวอย่าง"], ["meta_pilot", "ของจริง"]];
export const normalizeAdsSource = (value) => ADS_SOURCE_OPTIONS.some(([key]) => key === value) ? value : "mock";

// The signed-in workspace never reads a browser's previous demo preference.
export function adsSourceAccess({ demo = false, role = null } = {}) {
  return { source: demo ? "mock" : "meta_pilot", canSwitch: false, canPreview: !demo && role === "team_lead" };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
/* เก็บวันรายงานที่เที่ยงวันไทยเพื่อให้วันของ fact ตรงกันในทุกเขตเวลา */
const reportNoonISO = (iso) => new Date(`${iso}T12:00:00+07:00`).toISOString();

/* ใบงาน ads ทุกใบ (track project) — ตรงกับ isAdsCard ที่ adsRollup ใช้ · ตัดทั้งหมดในโหมดข้อมูลจริง */
const isAdCard = (card) => card?.track === "project";

/** แถว ad_creatives → รูปที่ creativeAssetOf / Creative Library อ่าน (URL ถูกกรองอีกชั้นใน creativeAssetOf) */
export function creativeAssetFromRow(row) {
  if (!row) return null;
  return {
    provider: row.provider ?? "meta",
    connectionId: row.connection_id ?? null,          // ใช้ขอตัวอย่างโฆษณา (ads-preview)
    creativeId: row.external_creative_id || null,
    adId: row.external_ad_id || null,
    name: row.name || "ไม่ระบุชื่อครีเอทีฟ",
    format: row.format ?? "unknown",
    media: Array.isArray(row.media_assets) ? row.media_assets : [],
    mediaPending: row.media_assets === undefined,     // ภาพโหลดแยกทีหลัง (withCreativeMedia) — ยังไม่มาถึง ≠ ไม่มีภาพ
    copy: { primaryText: row.primary_text ?? null, headline: row.headline ?? null, description: row.description ?? null, callToAction: row.call_to_action ?? null },
    destinationUrl: row.destination_url ?? null,
    permalinkUrl: row.permalink_url ?? null,
    previewUrl: row.preview_url ?? null,
    storyId: row.effective_story_id ?? null,
    instagramMediaId: row.instagram_media_id ?? null,
    sourceUpdatedAt: row.source_updated_at ?? null,
    status: row.effective_status ?? null,             // เปิด/ปิดของโฆษณา ณ รอบรีเฟรชครีเอทีฟล่าสุด (creativeStatus.js)
    statusAt: row.media_refreshed_at ?? null,
  };
}

export const creativeMediaKey = row => JSON.stringify([row.connection_id, row.external_ad_id, row.external_creative_id]);

// ad_creatives เก็บแถวเก่าไว้เมื่อเปลี่ยน creative_id ลำดับรหัสจึงไม่ได้บอกว่า URL ไหนสดกว่า
function latestCreativeByAd(creatives) {
  const result = new Map();
  const refreshed = row => Date.parse(row.media_refreshed_at) || 0;
  for (const row of creatives) {
    const key = `${row.connection_id}|${row.external_ad_id}`;
    const previous = result.get(key);
    if (!previous || refreshed(row) >= refreshed(previous)) result.set(key, row);
  }
  return result;
}

/** ต่อภาพ (apiClient.ads.creativeMedia) เข้ากับแถวครีเอทีฟ — ภาพโหลดแยกเพราะเป็น ~80% ของข้อมูลครีเอทีฟ
    และใช้แค่หน้า Creative · รายละเอียดแคมเปญ · บิล · ยังไม่เสร็จ (loading/idle) = แถวที่ยังไม่มีภาพคงไม่มีคีย์ → mediaPending
    เสร็จแล้ว (ready/error) = แถวที่ไม่มีภาพได้ [] → "ยังไม่มีภาพ" ตามจริง */
export function withCreativeMedia(creatives = [], media = null, status = "idle") {
  const done = status === "ready" || status === "error";
  if (!media && !done) return creatives;
  return creatives.map((row) => {
    const found = media?.get(creativeMediaKey(row));
    if (found) return { ...row, media_assets: found };
    return done ? { ...row, media_assets: [] } : row;
  });
}

export function factsToAdCards(facts = [], connections = [], { today, creatives = [] } = {}) {
  const live = new Map(connections.filter((c) => c.status !== "disabled").map((c) => [c.id, c]));
  const creativeByAd = latestCreativeByAd(creatives);
  // เฉพาะ API ของ Meta ที่ละฟิลด์ purchase เมื่อเป็นศูนย์ ไฟล์ระดับบัญชีมีแค่ค่าแอด
  const metaRows = facts.filter(f => f.level !== "account" && (live.get(f.connection_id)?.provider ?? "meta") === "meta");
  const tracksValue = new Set(metaRows.filter(f => num(f.attributed_value) != null).map(f => f.connection_id));
  const tracksPurchases = new Set(metaRows.filter(f => num(f.attributed_conversions) != null).map(f => f.connection_id));
  /* บัญชี×วันเดียวกันมีได้ทั้งระดับบัญชี (ยอดจากไฟล์) และระดับโฆษณา (ยอดจาก API) เมื่อบัญชีที่เคยลงไฟล์ถูกเชื่อม API ทีหลัง
     เป็นเงินก้อนเดียวกัน — มีระดับโฆษณาแล้วให้ใช้ระดับโฆษณา (ได้รายละเอียดแคมเปญ) และไม่นับแถวระดับบัญชีของวันนั้นซ้ำ */
  const hasAdLevel = new Set(facts.filter((f) => f.level !== "account").map((f) => `${f.connection_id}|${f.fact_date}`));
  const cards = [];
  for (const f of facts) {
    const connection = live.get(f.connection_id);
    if (!connection || !ISO.test(f.fact_date ?? "")) continue;
    if (f.level === "account" && hasAdLevel.has(`${f.connection_id}|${f.fact_date}`)) continue;
    const spend = num(f.spend), leads = num(f.leads);
    const value = num(f.attributed_value);
    const accountLevel = f.level === "account";
    const campaign = accountLevel ? null : f.campaign_name || f.campaign_id || null;
    /* ชื่อแพลตฟอร์มต้องมาจาก provider ของ connection — เดิม hardcode Meta ทำให้ค่าแอด Google/ChatGPT
       ถูกนับเป็นของ Meta ตอนแยกตามแพลตฟอร์ม · ผลลัพธ์แบบ Meta (messaging/lead) ไม่มีความหมายกับ provider อื่น */
    const providerId = connection.provider ?? "meta";
    const platformName = ADS_PROVIDERS.find((p) => p.id === providerId)?.name ?? "Meta Ads";
    // A connection setting describes the next sync. Only the writing run identifies past results.
    const definitions = accountLevel ? null : providerId === "meta" ? META_RESULT_EVENTS
      : providerId === "openai" ? OPENAI_RESULT_EVENTS : null;
    const resultEvent = definitions?.find(([key]) => key === f.lead_event)?.[0] ?? null;
    const resultLabel = !definitions ? null : !resultEvent ? "ผลลัพธ์ (ยังไม่ยืนยัน)"
      : providerId === "meta" ? metaResultLabel(resultEvent) : openAiResultLabel(resultEvent);
    cards.push({
      id: `mf_${f.connection_id}_${f.fact_date}_${f.ad_id}`,
      source: providerId,
      ...(f.sync_issue ? { sourceIssue: f.sync_issue, syncHeld: true } : {}),
      ad_platform: platformName,
      track: "project",
      status: "measured",
      archived: true,
      brand_id: connection.brand_id,
      owner_id: null,
      pillar: null,
      // แถวจากไฟล์เป็นยอดรวมทั้งบัญชี ไม่ใช่แคมเปญที่ลืมใส่ชื่อ — ต้องอ่านแล้วไม่เข้าใจผิด
      title: accountLevel ? `ads — ${platformName} ทั้งบัญชี` : `ads — ${campaign ?? "ไม่ระบุแคมเปญ"}`,
      campaign,
      account_level: accountLevel,
      campaign_id: accountLevel ? "" : f.campaign_id ?? "",
      ad_group: accountLevel ? null : f.ad_group_name || f.ad_group_id || null,
      ad_group_id: accountLevel ? "" : f.ad_group_id ?? "",   // คีย์ชุดโฆษณาของหน้าแคมเปญเจาะ 3 ชั้น (ชื่อซ้ำได้)
      ad_id: accountLevel ? "" : f.ad_id ?? "",
      creative: accountLevel ? null : f.ad_name || f.ad_id || null,
      creative_data: accountLevel ? null : creativeAssetFromRow(creativeByAd.get(`${f.connection_id}|${f.ad_id}`)),
      account_id: connection.external_account_id,
      connection_id: connection.id,
      // บัญชีที่ป้อนยอดด้วยไฟล์ — ข้อมูลมาเป็นรอบ ไม่ได้มาทุกเช้า (จังหวะงบต้องนับถึงวันที่ไฟล์มีจริง)
      file_import: connection.config?.source === "file",
      currency: connection.currency ?? "THB",
      result_event: resultEvent,
      result_label: resultLabel,
      result_verified: definitions ? !!resultEvent : null,
      fact_date: f.fact_date,
      provisional: f.fact_date === today,
      is_realtime: false,
      plan_confirmed: true,
      brief: { channels: [platformName], publish_at: null, format: null },
      metrics: {
        spend, impressions: num(f.impressions), reach: num(f.reach), clicks: num(f.clicks), link_clicks: num(f.link_clicks),
        leads, conversions: leads, orders: null, engagement: null,
        result_event: resultEvent, result_label: resultLabel,
        cpl: spend != null && leads > 0 ? spend / leads : null,
        // Meta ไม่ส่ง action_values ที่เป็นศูนย์ → บัญชีที่วัด purchase ได้ แถวที่ไม่มี = 0 · บัญชีที่ไม่เคยมี = ไม่รู้ (null)
        revenue: value ?? (!accountLevel && tracksValue.has(f.connection_id) ? 0 : null),
        // จำนวนการซื้อที่ Meta นับ (attribution ของ Meta) — กติกาเดียวกับยอด: บัญชีที่ไม่เคยมี = ไม่รู้ ไม่ใช่ 0
        purchases: num(f.attributed_conversions) ?? (!accountLevel && tracksPurchases.has(f.connection_id) ? 0 : null),
        new_revenue: null,
        measured_at: reportNoonISO(f.fact_date),
      },
    });
  }
  return cards;
}

export function adsCardsForSource(cards = [], source = "mock", realCards = []) {
  if (normalizeAdsSource(source) === "mock") return cards;
  return [...cards.filter((card) => !isAdCard(card)), ...realCards];
}

/** firstDate = วันแรกที่มีค่าแอดจริงจากฐาน (apiClient.ads.firstFactDate) — ส่งมาเมื่อโหลดค่าแอดแค่บางช่วง
    ไม่ส่ง (undefined) = ใช้วันแรกของแถวที่โหลดมา (ข้อมูลครบหน้าต่าง หรือถามวันแรกไม่สำเร็จ) */
export function pilotSummary(connections = [], facts = [], { today, firstDate, runs } = {}) {
  const live = connections.filter((c) => c.status !== "disabled");
  const ids = new Set(live.map((c) => c.id));
  const dates = facts.filter((f) => ids.has(f.connection_id)).map((f) => f.fact_date).filter(Boolean).sort();
  const from = firstDate !== undefined ? firstDate : dates[0] ?? null;
  const health = accountFreshness(live, facts, { today, runs });
  return { accounts: live.length, ...health, from, empty: !live.length || (!health.rows && !from && !health.through) };
}

/** โหลดย้อนหลัง 200 วัน: ครอบ backfill สูงสุด 180 วัน + ช่วงเทียบเดือนก่อน */
export function factsLoadRange(today, days = 200) {
  const [y, m, d] = today.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 1, d) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return { from, to: today };
}
