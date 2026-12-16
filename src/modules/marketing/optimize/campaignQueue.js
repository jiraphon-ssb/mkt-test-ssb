import { reviewItems } from "../campaigns/campaignInsights.js";
import { calendarIssue } from "../campaigns/comparisonCoverage.js";
import { adPlatformOf } from "../adsOverview.js";
import { channels, groups, measure, num } from "./optimizeAnalysis.js";

// The table and Optimize share one selection. Joining on a display name is unsafe
// across providers and accounts. Demo rows without IDs use the demo name only.
const key = (platform, brand, account, id) => JSON.stringify([platform, brand, account, String(id)]);
const keyOf = (r) => key(channels[r.provider], r.brandId, r.account, r.id);
export function campaignScope(scoped, demo) {
  const roots = new Map(), cards = new Set(), nodeIds = new Set(), objects = new Set();
  const selections = new Map();
  function addNode(node) {
    nodeIds.add(node.id);
    objects.add(JSON.stringify([node.connectionId, node.kind, String(node.externalId)]));
    for (const child of node.children) addNode(child);
  }
  for (const node of scoped) {
    const root = node.campaign;
    const account = root.connectionId ?? root.accountId ?? (demo ? "demo" : null);
    const id = root.externalId || (demo ? root.name : null);
    if (id && account) {
      const campaign = key(root.platform, root.brandId, account, id);
      roots.set(campaign, root);
      // A search can just locate a campaign, or restrict the work to a subset of its ads.
      if (node !== root) {
        if (!selections.has(campaign)) selections.set(campaign, []);
        selections.get(campaign).push(node.id);
      }
    }
    for (const card of node.cards) cards.add(card);
    addNode(node);
  }
  for (const ids of selections.values()) ids.sort();
  return { roots, cards, nodeIds, objects, selections };
}

export function inChannel(card, channel) {
  return channel === "all" || (channels[card.source] ?? adPlatformOf(card)) === channel;
}

const totals = (m) => [m.spend, m.results, m.clicks, m.impressions, m.count];
const signalValues = (m) => [m.spend, m.leads, m.linkClicks, m.event, m.currency];
function reviewSignature(item) {
  // Use the evidence for the whole job, even if the user is viewing one level or reason.
  const evidence = item.signals.map(({ node, hits, before, now }) => [
    node.id, hits, signalValues(before), signalValues(now),
  ]);
  evidence.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return JSON.stringify([
    item.group, item.intervention?.at, item.event, item.currency,
    totals(item.prev), totals(item.now), evidence, ...(item.sourceIssue ? [item.sourceIssue] : []),
  ]);
}

export function queueRows({ rows, scope, pairs, rules, seen, filters, route, w }) {
  const source = new Map();
  const hits = new Map();
  const restricted = !!(filters.fc || filters.fs || filters.tab || filters.status !== "all");
  const search = filters.q.trim().toLocaleLowerCase();
  const candidates = [...pairs.values()].filter(({ node }) => scope.nodeIds.has(node.id));
  const invalidCalendar = calendarIssue(w);
  for (const signal of reviewItems(candidates, rules, seen)) {
    const id = signal.node.campaign.id;
    if (!hits.has(id)) hits.set(id, []);
    hits.get(id).push(signal);
  }
  for (const r of rows) {
    if (filters.channel !== "all" && channels[r.provider] !== filters.channel) continue;
    const id = keyOf(r), node = r.liveOnly ? undefined : scope.roots.get(id);
    if (!node && (restricted || ![r.brand, r.name, r.id].join(" ").toLocaleLowerCase().includes(search))) continue;
    if (source.has(id)) {
      // A single campaign with multiple event definitions/currencies is not two jobs.
      const item = source.get(id);
      const sameMoney = item.currency && item.currency === r.currency;
      const unknown = [...item.rows, ...r.rows].some((f) => f.unverified);
      const rows = sameMoney ? [...item.rows, ...r.rows].map((f) => ({ ...f, results: null })) : [];
      Object.assign(item, {
        group: "limited",
        unverified: unknown,
        title: sameMoney && unknown ? "ยืนยันชนิดผลได้เพียงบางวัน" : sameMoney ? "มีผลลัพธ์หลายประเภทในช่วงนี้" : "ชนิดผลหรือสกุลเงินต่างกัน",
        action: unknown ? "เลือกช่วงที่ยืนยันผลได้ครบ หรือดึงประวัติจากต้นทางใหม่" : "ตรวจนิยามผลและสกุลเงินในรายงานก่อนเทียบยอด",
        mixed: true,
        blocked: true,
        rows,
        now: measure(rows.filter((f) => f.day >= w.start)),
        prev: sameMoney ? { ...item.prev, results: null, cost: null, per100: null } : measure([]),
        currency: sameMoney ? item.currency : null,
        event: null,
        complete: false,
        comparable: false,
        change: null,
        unit: null,
        signals: [],
      });
      continue;
    }
    const item = { ...r, node, accountId: r.accountId || node?.accountId, name: node?.name ?? r.name, signals: hits.get(node?.id) ?? [] };
    if (node?.status.on === false && !r.noDelivery) {
      Object.assign(item, { blocked: true, group: "off", title: "แคมเปญหยุดอยู่", action: "ตรวจสถานะการส่งในบัญชีก่อนวางแผนใหม่" });
    }
    if (r.rows.some((f) => f.unverified)) {
      item.signals = item.signals.filter((s) => s.hits.includes("linkCpc")).map((s) => ({ ...s, hits: ["linkCpc"] }));
    }
    if (r.sourceIssue || r.coverage?.issue || invalidCalendar) item.signals = [];
    if (invalidCalendar && w.days && !r.sourceIssue && !r.intervention && item.group !== "off" && item.group !== "check") {
      Object.assign(item, {
        group: "limited",
        title: invalidCalendar,
        action: "เลือกช่วงก่อนหน้าที่ไม่ซ้อนกันและมีจำนวนวันเท่ากันก่อนเทียบผล",
      });
    }
    const drop = item.prev.results - item.now.results;
    if (
      !item.intervention && item.comparable && item.group === "watch" && drop > 0 &&
      Math.min(item.prev.results, item.now.results) < 10
    ) {
      item.title = (item.unit || "ผล") + " ลด " + num(drop) + " จาก " + num(item.prev.results) + " · ฐานยังน้อย";
    }
    source.set(id, item);
  }
  const result = [];
  for (const [id, item] of source) {
    const signals = item.signals.filter((s) =>
      (!route.level || route.level === s.node.kind) && (!route.reason || s.hits.includes(route.reason))
    );
    if ((route.level || route.reason) && !signals.length) continue;
    const reviewId = JSON.stringify([id, scope.selections.get(id)]);
    const signature = reviewSignature(item);
    result.push({ ...item, signals, reviewId, signature, done: seen[reviewId]?.includes(signature) ?? false });
  }
  const order = Object.keys(groups);
  return result.sort((a, b) =>
    Number(a.done) - Number(b.done) || Number(b.group === "check") - Number(a.group === "check") ||
    Number(!a.signals.length) - Number(!b.signals.length) ||
    order.indexOf(a.group) - order.indexOf(b.group)
  );
}
