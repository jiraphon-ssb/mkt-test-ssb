import { compareRange, daysInclusive, effectiveCompare, isoDay, periodRange } from "../adsScope.js";
import { profileIndex, settingChanges } from "../campaigns/campaignProfiles.js";
import { dayOf } from "./optimizeFormat.js";
import { addDays, channels, delta, groups, measure, percent, windowOf } from "./optimizeAnalysis.js";

export function reportWindow({ period, from, to, span, compare }, today, cutoff = null) {
  const yesterday = addDays(today, -1);
  if (span) {
    const old = windowOf(today, Number(span));
    period = "custom";
    from = old.start;
    to = old.end;
  } else if (period !== "custom") {
    // Keep today selectable for changes. Rolling performance presets use N finished days.
    const rolling = ["7d", "14d", "30d"].includes(period);
    const range = periodRange(period, null, null, new Date(today + "T12:00:00+07:00"), cutoff ?? (rolling ? yesterday : null));
    from = isoDay(new Date(range.start));
    to = range.end > range.start ? isoDay(new Date(Date.parse(range.end) - 1)) : from;
  }
  const valid = (day) => Number.isFinite(Date.parse(day)) && addDays(day, 0) === day;
  const end = to < today ? to : yesterday;
  const days = daysInclusive(from, end);
  const invalid = !valid(from) || !valid(to) || to > today || from > to || days > 90 ||
    from < addDays(today, -200 + days);
  const w = invalid ? windowOf(today, 7) : { ...windowOf(addDays(end, 1), days), today };
  if (!invalid && days) {
    const prior = compareRange(period, periodRange("custom", from, end), effectiveCompare(period, compare));
    w.before = isoDay(new Date(prior.start));
    w.until = isoDay(new Date(Date.parse(prior.end) - 1));
    w.previousDays = daysInclusive(w.before, w.until);
  }
  // Current reports keep the decision visible through the first complete review day,
  // even when that day falls in the next week/month. Historical dates stay exact.
  const current = ["7d", "14d", "30d", "mtd", "wtd"].includes(period);
  const followFrom = current && w.start > addDays(today, -8) && days ? addDays(today, -8) : w.start;
  return {
    ...w,
    period,
    from,
    to,
    invalid: invalid || w.before < addDays(today, -200),
    followFrom,
    followTo: current ? today : to,
  };
}

const campaignKey = (account, campaign) => JSON.stringify([account, String(campaign)]);
export const sameCampaign = (item, r) =>
  item.account === r.account && item.brandId === r.brandId && item.provider === r.provider && item.campaign === r.id;

const isSetting = (change) => !["learning", "effective_status", "budget_remaining"].includes(change.key);
export const isIntervention = (change) => isSetting(change) && change.key !== "name";

// Both the queue and history must decline the same unsupported comparisons.
// Renaming an object alongside one actual edit still counts as one intervention.
export function changeRestriction({ changes, overlap }, { incompatible, pending, incomplete }) {
  const edits = changes.filter(isIntervention);
  if (!edits.length) {
    const status = changes.some((c) => c.key === "name") ? "เปลี่ยนชื่อเท่านั้น" : "บันทึกสถานะเท่านั้น";
    return { status, recordOnly: true };
  }
  if (incompatible || edits.some((c) => c.key === "event")) {
    return { status: "ตัววัดหรือสกุลเงินเปลี่ยน เทียบไม่ได้" };
  }
  if (overlap || edits.length > 1) return { status: "แยกผลของการปรับแต่ละจุดไม่ได้", mixed: true, pending };
  if (pending) return { pending: true };
  if (incomplete) return { status: "ข้อมูลไม่ครบหรือยังไม่ยืนยัน" };
  return null;
}

// The sync already stores distinct versions. Derive the log from those durable records,
// including objects with no spend. Never use a missing field or a first sighting as a change.
export const actionNames = { budget:"งบ", creative:"ชิ้นงาน", target:"กลุ่มเป้าหมาย", delivery:"การส่งโฆษณา", offer:"ข้อเสนอ" };
export function teamEvents(inventory, actions = []) {
  const roots = new Map(inventory.roots.map(n => [campaignKey(n.connectionId, n.externalId), n]));
  return actions.flatMap(a => {
    const node = roots.get(campaignKey(a.account,a.campaign));
    if (!node || !actionNames[a.kind]) return [];
    return [{ id:"team-" + a.id, node, at:a.at, day:a.day, manual:a,
      changes:[{ key:"team_" + a.kind, label:actionNames[a.kind], a:"ทีมบันทึก", b:a.detail }] }];
  });
}

export function trackChanges({ snapshots, connections, brands, budgets = [], manual = [] }) {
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
    const diff = changes.filter(isSetting);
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
      batches.get(id).changes.push({ key: field.key, label: field.label, level: node.kind, objectId: node.externalId });
    }
  }
  for (const event of manual) {
    const link = links.get(event.node.connectionId);
    if (!link) continue;
    const a = event.manual;
    batches.set(event.id, { id:event.id, at:event.at, day:event.day, provider:link.provider,
      account:a.account, campaign:a.campaign, brandId:link.brand_id, name:event.node.name, manual:a,
      changes:event.changes.map(c => ({ ...c, level:"campaign", objectId:a.campaign })), overlap:false });
  }
  const events = [...batches.values()].sort((a,b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at));
  for (const item of events) {
    if (!item.changes.some(isIntervention)) continue;
    const key = campaignKey(item.account, item.campaign);
    const adjacent = last.get(key);
    if (adjacent && adjacent.day <= addDays(item.day, 7)) adjacent.overlap = item.overlap = true;
    last.set(key, item);
  }
  return { events, coverage };
}

export function followUp(item, campaigns, today) {
  const end = addDays(item.day, 7);
  const rows = campaigns.filter((r) => sameCampaign(item, r)).map((r) => ({
    ...r,
    rows: r.rows.filter((f) => f.day >= addDays(item.day, -7) && f.day <= end && f.day !== item.day),
  })).filter((r) => r.rows.length);
  // Never take a partial total from the first event/currency bucket.
  if (rows.length > 1) return changeRestriction(item, { incompatible: true });
  const r = rows[0];
  const before = measure(r?.rows.filter((f) => f.day < item.day) ?? []);
  const after = measure(r?.rows.filter((f) => f.day > item.day) ?? []);
  const stats = { before, after, end, unit: r?.unit, currency: r?.currency };
  const restriction = changeRestriction(item, {
    pending: end >= today,
    incomplete: !r?.unit || r.stale || r.rows.some((f) => f.sourceIssue) || [before, after].some((m) =>
      m.count !== 7 || m.provisional || m.spend == null || m.results == null
    ),
  });
  if (restriction?.recordOnly) return restriction;
  if (restriction) return { ...stats, ...restriction, status: restriction.status ?? "รอครบ 7 วัน" };
  const change = delta(after.cost, before.cost);
  return { ...stats, change, status: change == null ? "เทียบต้นทุนต่อผลไม่ได้" : "ครบ 7 วัน" };
}

// Only the most recent material intervention informs the next decision.
// The complete timeline and before/after breakdown belong to Campaign History.
export function nextDecision(item, campaigns, today) {
  const result = followUp(item, campaigns, today);
  const { before, after, change, end } = result;
  if (result.pending) {
    return {
      group: "waiting",
      title: "รอวัดผลถึง " + dayOf(end),
      action: (result.mixed ? "มีหลายจุดเปลี่ยนในช่วงวัดผล " : "") +
        "ทบทวนอีกครั้ง " + dayOf(addDays(end, 1)) + " เมื่อครบ 7 วันเต็มหลังตรวจพบ ตรวจการส่งและการนับผลก่อนปรับซ้ำ",
    };
  }
  if (result.mixed) {
    return {
      group: "limited",
      title: result.status,
      action: "มีการเปลี่ยนแปลงซ้อนกันในช่วงวัดผล ครั้งถัดไปให้เปลี่ยนทีละอย่าง",
    };
  }
  if (change == null) {
    return { group: "limited", title: result.status, action: "ตรวจเหตุการณ์ที่นับและข้อมูลรายวันทั้งสองช่วงก่อนตัดสินใจ" };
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
    if (item.day < w.followFrom || item.day > w.followTo || !item.changes.some(isIntervention)) continue;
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
    const blocked = !!r.sourceIssue || r.group === "off" || r.stale || (r.group === "check" && r.now.results === 0 && r.now.spend > 0);
    return { ...r, intervention: item, blocked, ...(blocked ? {} : decision) };
  }).sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}
