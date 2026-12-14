import { adPlatformOf } from "../adsOverview.js";
import { META_RESULT_EVENTS, OPENAI_RESULT_EVENTS } from "../ads/adsConnectorContract.js";

export const channels = { meta: "Meta Ads", openai: "ChatGPT Ads", google: "Google Ads" };
export const groups = { check: "ควรตรวจ", test: "น่าทดลอง", waiting: "รอวัดผล", watch: "ติดตาม", limited: "ข้อมูลจำกัด", off: "หยุดอยู่" };
export const addDays = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export const bangkok = (now = new Date()) => new Date(+now + 7 * 3600000).toISOString().slice(0, 10);
export const windowOf = (today, days) => ({
  today,
  days,
  start: addDays(today, -days),
  end: addDays(today, -1),
  before: addDays(today, -2 * days),
  until: addDays(today, -days - 1),
});
const fmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
export const num = (n) => !Number.isFinite(n) ? "—" : n !== 0 && Math.abs(n) < 0.01 ? "<0.01" : fmt.format(n);
export const cash = (n, currency = "THB") =>
  !Number.isFinite(n) ? "—" : (currency === "THB" ? "฿" : currency + " ") + num(n);
const divide = (a, b, m = 1) => Number.isFinite(a) && b > 0 ? a / b * m : null;
export const delta = (now, then) => now != null && then > 0 ? 100 * (now - then) / then : null;
export const percent = (n) => n == null ? "—" : (n > 0 ? "+" : "") + num(n) + "%";
const sum = (rows, key) =>
  rows.length && rows.every((r) => Number.isFinite(r[key]) && r[key] >= 0)
    ? rows.reduce((n, r) => n + r[key], 0)
    : null;
export function measure(rows) {
  const [spend, results, clicks, impressions] = ["spend", "results", "clicks", "impressions"].map((k) => sum(rows, k));
  return {
    spend,
    results,
    clicks,
    impressions,
    count: new Set(rows.map((r) => r.day)).size,
    cost: divide(spend, results),
    ctr: divide(clicks, impressions, 100),
    cpc: divide(spend, clicks),
    cpm: divide(spend, impressions, 1000),
    per100: divide(results, clicks, 100),
  };
}

const eventOf = (provider, key) => {
  if (provider === "google") return "Conversion";
  if (provider === "meta" && key === "messaging_conversation_started_7d") return "เริ่มแชท";
  return (provider === "meta" ? META_RESULT_EVENTS : OPENAI_RESULT_EVENTS).find(([k]) => k === key)?.[1];
};
export function googleMatch(report, connection, w) {
  return Boolean(
    connection && report?.connected && report.connection?.id === connection.id &&
      report.range?.startDate === w.start && report.range.endDate === w.end,
  );
}
export function googleDaily(report, connection, w) {
  if (!googleMatch(report, connection, w)) return null;
  const rows = report.result?.daily?.rows;
  if (!rows?.length || !rows.every((r) => r.id && r.day >= w.before && r.day <= w.end && Number.isFinite(r.spend))) {
    return null;
  }
  return rows.map((r) => ({
    source: "google",
    connection_id: connection.id,
    account_id: connection.external_account_id,
    brand_id: connection.brand_id,
    campaign_id: String(r.id),
    campaign: r.name,
    fact_date: r.day,
    currency: connection.currency,
    metrics: { ...r, leads: r.conversions },
    liveStatus: r.status,
    live: true,
  }));
}

const investigate = {
  google: "ตรวจการนับ Conversion แล้วเปิดคำค้นจริง ดูว่าคนค้นตรงกับข้อเสนอและหน้าแรกที่เข้าไหม",
  meta: "สุ่มเปิดบทสนทนาเทียบกับตัวเลขที่นับ ตรวจชิ้นงานและข้อความแรกที่ลูกค้าเห็น",
  openai: "ทดสอบเส้นทางจากลิงก์ไปถึง LINE โทร หรือฟอร์ม ดูว่า Pixel ส่งเหตุการณ์ครั้งเดียวต่อการกดหรือไม่",
};
const creative = {
  meta: "ลองเปลี่ยนภาพหรือประโยคเปิดหนึ่งอย่าง คงกลุ่มเดิม แล้วเทียบ CTR และต้นทุนต่อผล",
  google: "ลองเขียนหัวโฆษณาให้ตรงเจตนาค้นหนึ่งกลุ่ม คงหน้าเดิม แล้วเทียบ CTR และต้นทุนต่อผล",
  openai: "ลองเปลี่ยนหัวข้อให้เจาะปัญหาของผู้ถาม คงปลายทางเดิม แล้วเทียบ CTR และต้นทุนต่อผล",
};
// Triage rules, not statistical significance. No budget instruction derives from a platform event.
function diagnose(r, w) {
  const { now: a, prev: b, provider: p, change, unit, latest } = r;
  const result = (group, title, action) => ({ group, title, action });
  if (latest.status && ["PAUSED", "REMOVED", "DELETED", "ARCHIVED", "CAMPAIGN_PAUSED"].includes(latest.status)) {
    return result("off", "แคมเปญหยุดอยู่", "ใช้ผลย้อนหลังเป็นข้อมูลอ้างอิง ตรวจสถานะในบัญชีก่อนวางแผนใหม่");
  }
  if (r.rows.some((f) => f.unverified && f.day >= w.start)) {
    return result(
      "limited",
      "ยืนยันชนิดผลของ ChatGPT Ads ไม่ครบ",
      "ตรวจประวัติการซิงก์และชนิดเหตุการณ์ Pixel ให้ตรงกันทุกวัน จึงจะรวมผลหรือเทียบต้นทุนได้",
    );
  }
  if (r.stale || a.count < w.days || a.spend == null || a.results == null || !unit) {
    return result(
      "limited",
      r.stale
        ? "ต้องตรวจสถานะการซิงก์"
        : a.count < w.days
        ? `พบข้อมูล ${a.count} จาก ${w.days} วัน`
        : "ข้อมูลผลลัพธ์หรือต้นทุนไม่ครบ",
      "ดูวันที่มีข้อมูลและการตั้งค่าเหตุการณ์ก่อน วันที่ไม่มีแถวอาจหยุดส่งโฆษณาหรือยังไม่ซิงก์",
    );
  }
  if (latest.learning) return result("watch", "Meta อยู่ระหว่างเรียนรู้", "รอให้พ้นช่วงเรียนรู้แล้ววัดใหม่ เก็บชิ้นงานและกลุ่มเดิมไว้เทียบ");
  if (!a.spend) return result("watch", "ยังไม่พบค่าใช้จ่าย", "ตรวจสถานะการส่งโฆษณาและวันที่เริ่มรัน");
  if (a.results === 0) {
    return result("check", `ใช้ ${cash(a.spend, r.currency)} แพลตฟอร์มนับได้ 0 ผล`, investigate[p] + " ผลอาจเข้าย้อนหลัง");
  }
  if (r.rows.some((f) => f.unverified)) {
    return result("limited", "ช่วงก่อนหน้ายืนยันชนิดผลไม่ได้", "ตรวจประวัติการซิงก์ ChatGPT Ads ให้ชนิดผลตรงกันทั้งสองช่วง");
  }
  if (!r.comparable) {
    return result("limited", "ฐานเปรียบเทียบยังไม่ครบ", "ตรวจช่วงก่อนหน้าและวันเริ่มแคมเปญ ลองเปลี่ยนเป็นช่วงสั้นที่มีข้อมูลครบ");
  }
  if (Math.min(a.results, b.results) < 10 || b.cost <= 0) {
    return result("watch", "ฐานผลลัพธ์ยังน้อย", "ขยายช่วงดูข้อมูลหรือรอให้มีอย่างน้อย 10 ผลทั้งสองช่วง แล้วตรวจคุณภาพกับทีมขาย");
  }
  if (change >= 20) {
    const ctr = delta(a.ctr, b.ctr), cpc = delta(a.cpc, b.cpc), rate = delta(a.per100, b.per100);
    if (rate != null && rate <= -15) return result("check", "ต้นทุนสูงขึ้น ผลต่อ 100 คลิกลดลง", investigate[p]);
    if (ctr != null && ctr <= -15) return result("check", "ต้นทุนสูงขึ้น อัตราคลิกลดลง", creative[p]);
    if (cpc >= 15) {
      return result(
        "check",
        "ต้นทุนต่อคลิกสูงขึ้นพร้อมต้นทุนต่อผล",
        "แยกดูตำแหน่งแสดงผลและกลุ่มเป้าหมายที่คลิกแพงขึ้น คงข้อเสนอเดิมเพื่อเทียบผล",
      );
    }
    return result("check", "ต้นทุนต่อผลสูงขึ้น", investigate[p]);
  }
  if (change <= -20 && a.results >= b.results) {
    return result(
      "test",
      "ต้นทุนต่อผลลดลง ปริมาณไม่ลด",
      "สุ่มตรวจคุณภาพกับทีมขายก่อน แล้วทดสอบข้อเสนอเดียวกันกับอีกกลุ่ม วัดทั้งต้นทุนต่อผลและงานที่ปิดได้",
    );
  }
  if (delta(a.results, b.results) <= -20) {
    return result("watch", "จำนวนผลลัพธ์ลดลง", "เทียบการใช้เงินและจำนวนครั้งที่แสดงก่อน ตรวจว่าโฆษณาถูกจำกัดการส่งหรือไม่");
  }
  return result("watch", "ยังไม่มีสัญญาณชัดให้เปลี่ยน", "คงเงื่อนไขเดิม เก็บคุณภาพผลลัพธ์และตรวจซ้ำในรอบถัดไป");
}

// Runs arrive newest first. A backfill can replace an earlier event definition.
export function eventDays(runs, account, w) {
  const events = new Map();
  for (const r of runs) {
    if (r.connection_id !== account || r.range_to < w.before || r.range_from > w.end) continue;
    for (let day = w.before; day <= w.end; day = addDays(day, 1)) {
      if (!events.has(day) && day >= r.range_from && day <= r.range_to) events.set(day, r.lead_event);
    }
  }
  return events;
}

export function campaignFacts({ cards, connections = [], snapshots = [], brands, w, demo = false, coverage = [] }) {
  const buckets = new Map(), facts = [], budgets = new Map(), runs = new Map();
  const conn = new Map((connections ?? []).map((c) => [c.id, c]));
  const names = new Map(brands.map((b) => [b.id, b.name]));
  for (const s of snapshots) {
    const key = JSON.stringify([s.connection_id, String(s.campaign_id)]);
    if (!budgets.has(key) || s.observed_at > budgets.get(key).observed_at) budgets.set(key, s);
  }
  for (const c of cards) {
    if (!names.has(c.brand_id) || (demo && c.track !== "project")) continue;
    const provider = demo ? Object.keys(channels).find((p) => channels[p] === adPlatformOf(c)) : c.source;
    const day = c.fact_date ?? (demo ? (c.brief?.publish_at ?? c.metrics?.measured_at)?.slice(0, 10) : null);
    if (!Object.hasOwn(channels, provider) || !day || day < w.before || day > w.end) continue;
    const m = c.metrics ?? {},
      currency = c.currency ?? "THB",
      id = String(c.campaign_id || (demo && (c.campaign ?? c.brief?.campaign)) || (demo ? "ไม่ระบุแคมเปญ" : ""));
    const account = c.connection_id ?? c.account_id ?? (demo ? "demo" : null), brandId = c.brand_id;
    const event = provider === "google" ? "conversions" : c.result_event ?? m.result_event;
    const unit = eventOf(provider, event) ?? (demo ? "ผลตัวอย่าง" : null);
    if (!demo && provider === "openai" && !runs.has(account)) runs.set(account, eventDays(coverage, account, w));
    const unverified = !demo && provider === "openai" && runs.get(account).get(day) !== event;
    const fact = {
      day,
      spend: m.spend,
      clicks: m.clicks,
      impressions: m.impressions,
      results: unverified ? null : m.leads,
      unit,
      provider,
      currency,
      id,
      ad: c.ad_id,
      creative: c.creative,
      unverified,
    };
    facts.push(fact);
    if (!id || (!demo && !account)) continue;
    const key = JSON.stringify([provider, brandId, account, id, event, currency]);
    if (!buckets.has(key)) {
      const link = conn.get(account), budget = provider === "meta" && budgets.get(JSON.stringify([account, id]));
      const fresh = budget && Date.parse(budget.observed_at) >= Date.parse(w.end + "T00:00:00+07:00");
      buckets.set(key, {
        key,
        provider,
        id,
        brandId,
        brand: names.get(brandId),
        account,
        accountId: c.account_id,
        event,
        unit,
        currency,
        stale: !c.live &&
          Boolean(
            link &&
              (link.status !== "connected" || link.last_error_code || !link.last_success_at ||
                Date.parse(link.last_success_at) < Date.parse(w.today + "T00:00:00+07:00")),
          ),
        latest: {
          status: c.liveStatus || (fresh && (budget.effective_status ?? budget.status)),
          learning: fresh && budget.learning,
        },
        rows: [],
        name: c.campaign || id,
      });
    }
    const item = buckets.get(key);
    if (!item.last || day > item.last) {
      item.last = day;
      item.name = c.campaign || c.brief?.campaign || id;
    }
    item.rows.push(fact);
  }
  return { facts, all: [...buckets.values()] };
}

export function analyze(input) {
  const { w } = input;
  const { facts, all } = campaignFacts(input);
  const rows = [];
  for (const r of all) {
    const current = r.rows.filter((f) => f.day >= w.start);
    if (!current.length) continue;
    r.now = measure(current);
    r.prev = measure(r.rows.filter((f) => f.day < w.start));
    r.complete = !r.stale && !!r.unit && r.now.count === w.days && r.now.spend != null && r.now.results != null;
    r.comparable = r.complete && r.prev.count === w.days && r.prev.spend != null && r.prev.results != null;
    r.change = r.comparable ? delta(r.now.cost, r.prev.cost) : null;
    Object.assign(r, diagnose(r, w));
    rows.push(r);
  }
  const rank = Object.keys(groups);
  rows.sort((a, b) =>
    rank.indexOf(a.group) - rank.indexOf(b.group) || a.currency.localeCompare(b.currency) || b.now.spend - a.now.spend
  );
  const totals = Object.keys(channels).map((provider) => {
    const current = facts.filter((f) => f.day >= w.start && f.provider === provider);
    const units = new Set(current.map((f) => f.unit)), currencies = new Set(current.map((f) => f.currency));
    const unit = units.size === 1 && current.every((f) => f.id) ? current[0].unit : null;
    const currency = currencies.size === 1 ? current[0].currency : null;
    const daily = Array.from(
      { length: w.days },
      (_, i) => sum(current.filter((f) => f.day === addDays(w.start, i)), "spend"),
    );
    const campaigns = rows.filter((r) => r.provider === provider);
    const m = measure(current);
    return {
      provider,
      unit,
      currency,
      daily,
      spend: currency ? m.spend : null,
      results: unit ? m.results : null,
      count: m.count,
      countRows: campaigns.length,
      checks: campaigns.filter((r) => r.group === "check").length,
      partial: current.some((f) => !f.id),
      stale: campaigns.some((r) => r.stale),
    };
  });
  return { rows, totals, all };
}
