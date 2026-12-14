import { daysInclusive, isoDay, periodRange } from "../adsScope.js";
import { profileIndex, settingChanges } from "../campaigns/campaignProfiles.js";
import { dayOf } from "./optimizeFormat.js";
import { addDays, channels, delta, groups, measure, percent, windowOf } from "./optimizeAnalysis.js";

export function reportWindow({ period, from, to, span }, today) {
  const yesterday = addDays(today, -1);
  if (span) {
    const old = windowOf(today, Number(span));
    period = "custom";
    from = old.start;
    to = old.end;
  } else if (period !== "custom") {
    // Keep today selectable for changes. Rolling performance presets use N finished days.
    const rolling = ["7d", "14d", "30d"].includes(period);
    const range = periodRange(period, null, null, new Date(today + "T12:00:00"), rolling ? yesterday : null);
    from = isoDay(new Date(range.start));
    to = isoDay(new Date(Date.parse(range.end) - 1));
  }
  const valid = (day) => Number.isFinite(Date.parse(day)) && addDays(day, 0) === day;
  const end = to < today ? to : yesterday;
  const days = daysInclusive(from, end);
  const invalid = !valid(from) || !valid(to) || to > today || from > to || days > 90 ||
    from < addDays(today, -200 + days);
  const w = invalid ? windowOf(today, 7) : { ...windowOf(addDays(end, 1), days), today };
  // Current reports keep the decision visible through the first complete review day,
  // even when that day falls in the next week/month. Historical dates stay exact.
  const current = ["7d", "14d", "30d", "mtd", "wtd"].includes(period);
  const followFrom = current && w.start > addDays(today, -8) && days ? addDays(today, -8) : w.start;
  return { ...w, period, from, to, invalid, followFrom, followTo: current ? today : to };
}

const campaignKey = (account, campaign) => JSON.stringify([account, String(campaign)]);
export const sameCampaign = (item, r) =>
  item.account === r.account && item.brandId === r.brandId && item.provider === r.provider && item.campaign === r.id;

// The sync already stores distinct versions. Derive the log from those durable records,
// including objects with no spend. Never use a missing field or a first sighting as a change.
export function trackChanges({ snapshots, connections, brands, budgets = [] }) {
  const links = new Map(
    connections.filter((c) =>
      c.status !== "disabled" && Object.hasOwn(channels, c.provider) &&
      brands.some((b) => b.id === c.brand_id)
    ).map((c) => [c.id, c]),
  );
  const index = new Map(), campaigns = new Map(), coverage = new Map();
  for (const [id, versions] of profileIndex(snapshots)) {
    const current = versions[0], link = links.get(current.connection_id);
    if (!link || !current.campaign_id) continue;
    const key = campaignKey(link.id, current.campaign_id);
    const node = {
      id,
      snapshots: versions,
      connectionId: link.id,
      currency: link.currency,
      externalId: current.object_id,
      kind: current.level,
      name: current.object_name || current.object_id,
    };
    index.set(id, node);
    if (node.kind === "campaign") campaigns.set(key, node.name);
    const seen = coverage.get(link.provider) ?? { count: 0, at: 0 };
    seen.count++;
    seen.at = Math.max(seen.at, Date.parse(current.last_seen_at || current.observed_at));
    coverage.set(link.provider, seen);
  }
  const batches = new Map(), last = new Map();
  for (const { node, at, day, changes } of settingChanges({ index }, budgets)) {
    const diff = changes.filter((c) => !["learning", "effective_status", "budget_remaining"].includes(c.key));
    if (!diff.length) continue;
    const link = links.get(node.connectionId);
    const version = node.snapshots.find((s) => s.observed_at === at) ?? node.snapshots[0];
    const key = campaignKey(link.id, version.campaign_id);
    const id = JSON.stringify([key, at]);
    if (!batches.has(id)) {
      const item = {
        id,
        day,
        at,
        provider: link.provider,
        brandId: link.brand_id,
        account: link.id,
        campaign: String(version.campaign_id),
        name: campaigns.get(key) || version.campaign_id,
        changes: [],
        overlap: false,
      };

      batches.set(id, item);
    }
    for (const field of diff) {
      batches.get(id).changes.push({ key: field.key, label: field.label });
    }
  }
  for (const item of batches.values()) {
    if (item.changes.every((c) => c.key === "name")) continue;
    const key = campaignKey(item.account, item.campaign);
    const adjacent = last.get(key);
    if (adjacent && adjacent.day <= addDays(item.day, 7)) adjacent.overlap = item.overlap = true;
    last.set(key, item);
  }
  return { events: [...batches.values()], coverage };
}

export function followUp(item, campaigns, today) {
  const end = addDays(item.day, 7);
  const rows = campaigns.filter((r) => sameCampaign(item, r)).map((r) => ({
    ...r,
    rows: r.rows.filter((f) => f.day >= addDays(item.day, -7) && f.day <= end && f.day !== item.day),
  })).filter((r) => r.rows.length);
  if (item.changes.every((c) => c.key === "name")) return { status: "เปลี่ยนชื่อเท่านั้น" };
  if (item.changes.some((c) => c.key === "event") || rows.length > 1) return { status: "ตัววัดหรือสกุลเงินเปลี่ยน เทียบไม่ได้" };
  const r = rows[0];
  const before = measure(r?.rows.filter((f) => f.day < item.day) ?? []);
  const after = measure(r?.rows.filter((f) => f.day > item.day) ?? []);
  const stats = { before, after, end, unit: r?.unit, currency: r?.currency };
  if (end >= today) return { ...stats, status: "รอครบ 7 วัน" };
  if (!r?.unit || r.stale || [before, after].some((m) => m.count !== 7 || m.spend == null || m.results == null)) {
    return { ...stats, status: "ข้อมูลไม่ครบหรือยังไม่ยืนยัน" };
  }
  const change = delta(after.cost, before.cost);
  return { ...stats, change, status: change == null ? "เทียบต้นทุนต่อผลไม่ได้" : "ครบ 7 วัน" };
}

// Only the most recent material intervention informs the next decision.
// The complete timeline and before/after breakdown belong to Campaign History.
export function nextDecision(item, campaigns, today) {
  const result = followUp(item, campaigns, today);
  const { before, after, change, end } = result;
  const mixed = item.overlap || item.changes.filter((c) => c.key !== "name").length > 1;
  if (end >= today) {
    return {
      group: "waiting",
      title: "รอวัดผลถึง " + dayOf(end),
      action: (mixed ? "มีหลายจุดเปลี่ยนพร้อมกัน " : "") +
        "ทบทวนอีกครั้ง " + dayOf(addDays(end, 1)) + " เมื่อครบ 7 วันเต็มหลังตรวจพบ ตรวจการส่งและการนับผลก่อนปรับซ้ำ",
    };
  }
  if (change == null) {
    return { group: "limited", title: result.status, action: "ตรวจเหตุการณ์ที่นับและข้อมูลรายวันทั้งสองช่วงก่อนตัดสินใจ" };
  }
  if (mixed) {
    return {
      group: "limited",
      title: "แยกผลของการปรับแต่ละจุดไม่ได้",
      action: "มีการเปลี่ยนแปลงซ้อนกันในช่วงวัดผล ครั้งถัดไปให้เปลี่ยนทีละอย่าง",
    };
  }
  if (Math.min(before.results, after.results) < 10) {
    return {
      group: "watch",
      title: "ยังมีผลลัพธ์น้อยหลังปรับ",
      action: "อย่างน้อยหนึ่งช่วงมีไม่ถึง 10 ผล ลองดูช่วง 14 วันในประวัติ",
    };
  }
  const volume = delta(after.results, before.results);
  const summary = "ต้นทุนต่อผล " + percent(change) + " · จำนวนผล " + percent(volume);
  const check = change >= 20 || volume <= -20;
  return {
    group: check ? "check" : "watch",
    title: summary,
    action: change < 0 && volume < 0
      ? "ต้นทุนต่อผลลดลงพร้อมจำนวนผล ตรวจว่าปริมาณงานยังพอกับเป้าหมายหรือไม่"
      : check
      ? "เทียบค่าแอดและจำนวนคลิกก่อนสรุปว่าต้องเปลี่ยนชิ้นงาน"
      : "ตรวจคุณภาพกับทีมขายก่อนตัดสินใจขยายผล",
  };
}

export function applyChanges(rows, events, campaigns, brands, w) {
  const recent = new Map();
  for (const item of events) {
    if (item.day < w.followFrom || item.day > w.followTo || item.changes.every((c) => c.key === "name")) continue;
    const key = campaignKey(item.account, item.campaign);
    if (!recent.has(key)) recent.set(key, item);
  }
  if (!recent.size) return rows;
  const candidates = [...rows];
  for (const [key, item] of recent) {
    if (rows.some((r) => sameCampaign(item, r))) continue;
    // A paused campaign or a change seen today may have no reported spend.
    candidates.push({
      ...item,
      id: item.campaign,
      key,
      brand: brands.get(item.brandId)?.name,
      now: measure([]),
      prev: measure([]),
      rows: [],
      noDelivery: true,
      latest: {},
      complete: false,
      comparable: false,
    });
  }
  const order = Object.keys(groups);
  return candidates.map((r) => {
    const item = recent.get(campaignKey(r.account, r.id));
    if (!item || !sameCampaign(item, r)) return r;
    const decision = nextDecision(item, campaigns, w.today);
    const blocked = r.group === "off" || r.stale || (r.group === "check" && r.now.results === 0 && r.now.spend > 0);
    return { ...r, intervention: item, blocked, ...(blocked ? {} : decision) };
  }).sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}
