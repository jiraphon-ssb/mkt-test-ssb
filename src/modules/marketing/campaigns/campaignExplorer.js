/* รายการสำหรับดูการตั้งค่าใช้ทุกแถวที่โหลดไว้ ไม่ผูกกับวันที่รายงาน
   c/s/a ยังคงสัญญาลิงก์เดิม · คีย์ภายในใช้ JSON เพื่อไม่ชนเมื่อชื่อมีตัวคั่น */
import { ADS_PROVIDERS } from "../ads/adsConnectorContract.js";
import { currencyOf, dailyMetrics, isAsset, periodPair } from "./campaignInsights.js";
import { demoProfile, profileIndex, snapshotKey } from "./campaignProfiles.js";
import { campaignGroupKey, campaignNameKey, NO_CAMPAIGN } from "../adsCampaigns.js";
import { adFactRows, adPlatformOf } from "../adsOverview.js";
import { creativeAssetOf } from "../ads/metaCreativeContract.js";
import { adStatusOf } from "../creatives/creativeStatus.js";
import { adKeyOf, adNameOf, adsetKeyOf, adsetNameOf, nodeRows } from "./campaignTree.js";

export const explorerId = ({ c, s = "", a = "" }) => JSON.stringify([c, s, a]);
const LEVEL_TAB = { campaign: "", adset: "adset", ad: "ad" };
/** ตัวกรองตารางชั้นถัดไปของรายการ · ใช้ทั้งปุ่มในตารางและปุ่มในป๊อปอัปตั้งค่า */
export const drillFilters = (node) => ({ tab: LEVEL_TAB[node.children[0].kind], fc: node.c, fs: node.kind === "adset" ? node.s : "", q: "" });
export const nodeWord = (node) =>
  node.kind === "campaign"
    ? "แคมเปญ"
    : node.pmax
    ? (node.kind === "adset" ? "กลุ่มชิ้นงาน" : "ชิ้นงาน")
    : node.kind === "adset"
    ? (node.platform && node.platform !== "Meta Ads" ? "กลุ่มโฆษณา" : "ชุดโฆษณา")
    : "โฆษณา";
// คำสถานะในหน้าแคมเปญตามแบบ (ใช้งาน / หยุดชั่วคราว) · หน้าครีเอทีฟยังใช้คำเดิมของ adStatusOf
const STATUS_WORDS = { "เปิด": "ใช้งาน", "เปิดอยู่": "ใช้งาน", "ปิด": "หยุดชั่วคราว" };
export const statusText = (node) => STATUS_WORDS[node.status?.label] ?? node.status?.label ?? "ยังไม่ทราบสถานะ";
const observed = (card) =>
  card.creative_data?.statusAt ?? card.ad_creative?.statusAt ?? card.fact_date ?? card.metrics?.measured_at ?? "";

export function inventoryStatus(node) {
  if (node.kind === "ad") return adStatusOf(node.asset?.status);
  const statuses = node.children.map(inventoryStatus);
  if (statuses.some((s) => s.on === true)) return { on: true, label: "ใช้งาน" };
  if (statuses.length && statuses.every((s) => s.on === false)) return { on: false, label: "ไม่มีโฆษณาใช้งาน" };
  return { on: null, label: "ยังไม่ทราบสถานะ" };
}

export function buildCampaignInventory(
  cards,
  { brands = [], selectedBrand = "all", campaignBudgets = null, snapshots = [], connections = [], channel = "all", demoDay = null, resultRange = null } =
    {},
) {
  const profiles = profileIndex(snapshots);
  // Keep inventory across dates, but label only the period on screen.
  const reportCards = resultRange ? new Set(adFactRows(cards, resultRange)) : null;
  const names = new Map(brands.map((b) => [b.id, b.name]));
  const accounts = new Map(
    (connections ?? []).filter((c) =>
      c.status !== "disabled" && names.has(c.brand_id) &&
      (selectedBrand === "all" || selectedBrand === c.brand_id)
    ).map((c) => [c.id, c]),
  );
  const groups = new Map();
  const accountCards = [];
  for (const card of [...cards].sort((a, b) => String(observed(b)).localeCompare(String(observed(a))))) {
    if (card.track !== "project" || adPlatformOf(card) == null || String(card.id).startsWith("hist")) continue;
    if (selectedBrand !== "all" && card.brand_id !== selectedBrand) continue;
    if (channel !== "all" && adPlatformOf(card) !== channel) continue;
    // ค่าใช้จ่ายจากไฟล์ที่ไม่ระบุแคมเปญมีไว้สรุปยอดเท่านั้น
    // ห้ามสร้างรายการให้เลือกเทียบ เจาะระดับ หรือนับเป็นงาน Optimize
    if (card.account_level) {
      accountCards.push(card);
      continue;
    }
    const key = campaignGroupKey(card);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(card);
  }
  const index = new Map();
  const make = (path, kind, name, rows, parent, campaign, basis = rows[0]) => {
    const asset = rows.map((c) => creativeAssetOf(c.creative_data ?? c.ad_creative)).find(Boolean) ?? null;
    const node = {
      ...path,
      id: explorerId(path),
      kind,
      name,
      cards: rows,
      parent,
      children: [],
      asset,
      brand: names.get(basis.brand_id) ?? basis.brand_id,
      brandId: basis.brand_id,
      platform: adPlatformOf(basis),
      externalId: (kind === "campaign" ? basis.campaign_id : kind === "adset" ? basis.ad_group_id : basis.ad_id || asset?.adId) ||
        null,
      connectionId: basis.connection_id,
      accountId: basis.account_id || accounts.get(basis.connection_id)?.external_account_id,
    };
    node.campaign = campaign ?? node;
    node.currency = currencyOf(rows.length ? rows : [basis]);
    const labels = new Set(rows.filter((r) => !reportCards || reportCards.has(r)).map((r) => r.result_label ?? r.metrics?.result_label).filter(Boolean));
    node.resultLabel = labels.size > 1 ? "ผลลัพธ์หลายประเภท" : [...labels][0];
    node.snapshots = node.externalId ? profiles.get(snapshotKey(node.connectionId, kind, node.externalId)) ?? [] : [];
    if (demoDay && !node.snapshots.length) {
      node.snapshots = demoProfile(node, demoDay, campaignBudgets?.get(node.campaign.externalId || node.c));
    }
    node.profile = node.snapshots[0]?.settings ?? {};
    node.name = node.snapshots[0]?.object_name || name;
    if (!node.resultLabel && node.snapshots[0]?.example) node.resultLabel = node.campaign.profile?.event || node.profile.event;
    node.pmax = node.platform === "Google Ads" &&
      /performance[ _-]?max|pmax/i.test(node.campaign.profile.campaign_type ?? basis.campaign_type ?? "");
    index.set(node.id, node);
    return node;
  };
  const grouped = (rows, keyOf) => {
    const result = new Map();
    for (const r of rows) {
      const key = keyOf(r);
      if (!result.has(key)) result.set(key, []);
      result.get(key).push(r);
    }
    return result;
  };
  const addAds = (parent, rows, c, s = "") => {
    parent.children = [...grouped(rows, adKeyOf)].map(([a, items]) =>
      make({ c, s, a }, "ad", adNameOf(items[0]), items, parent, parent.campaign)
    );
  };
  const roots = [...groups].map(([c, rows]) => {
    const name = rows[0].campaign ?? rows[0].brief?.campaign ?? NO_CAMPAIGN;
    const root = make({ c, s: "", a: "" }, "campaign", name, rows, null);
    if (rows.some((r) => r.ad_group || r.ad_group_id)) {
      root.children = [...grouped(rows, adsetKeyOf)].map(([s, items]) => {
        const set = make({ c, s, a: "" }, "adset", adsetNameOf(items[0]), items, root, root);
        addAds(set, items, c, s);
        return set;
      });
    } else if (!rows.every((r) => r.file_import && !r.ad_id && !r.creative)) addAds(root, rows, c);
    return root;
  });
  // Add configured objects with no measurements. A descriptor supplies identity only,
  // never a zero-spend fact. Parent paths must match the same scoped connection.
  for (const kind of ["campaign", "adset", "ad"]) {
    for (const [row] of profiles.values()) {
      if (row.level !== kind) continue;
      const account = accounts.get(row.connection_id);
      if (!account) continue;
      const platform = ADS_PROVIDERS.find((p) => p.id === account.provider)?.name;
      if (!platform || (channel !== "all" && platform !== channel)) continue;
      const c = snapshotKey(account.id, "campaign", row.campaign_id);
      const s = kind === "campaign" ? "" : row.ad_group_id || "";
      const a = kind === "ad" ? row.object_id : "";
      const path = { c, s, a };
      if (index.has(explorerId(path))) continue;
      const parent = kind === "campaign" ? null : index.get(explorerId({ c, s: kind === "ad" ? s : "" }));
      if (kind !== "campaign" && !parent) continue;
      const basis = {
        brand_id: account.brand_id,
        connection_id: account.id,
        account_id: account.external_account_id,
        currency: account.currency,
        ad_platform: platform,
        campaign_id: row.campaign_id,
        ad_group_id: s,
        ad_id: a,
      };
      const node = make(path, kind, row.object_name || row.object_id, [], parent, parent?.campaign, basis);
      (parent ? parent.children : roots).push(node);
    }
  }
  // Disambiguate sibling accounts without displaying the provider's account number.
  const scopeKey = n => JSON.stringify([n.brandId, n.platform]);
  const accountsByBrand = new Map();
  const collect = (scope, id) => {
    if (!id) return;
    if (!accountsByBrand.has(scope)) accountsByBrand.set(scope, new Set());
    accountsByBrand.get(scope).add(id);
  };
  for (const link of accounts.values()) {
    const platform = ADS_PROVIDERS.find(p => p.id === link.provider)?.name;
    collect(scopeKey({ brandId:link.brand_id, platform }), link.id);
  }
  for (const root of roots) collect(scopeKey(root), root.connectionId || root.accountId);
  for (const node of index.values()) {
    const ids = accountsByBrand.get(scopeKey(node));
    if (ids?.size > 1) {
      const i = [...ids].sort().indexOf(node.connectionId || node.accountId);
      if (i >= 0) node.accountLabel = "บัญชี " + (i < 26 ? String.fromCharCode(65 + i) : String(i + 1));
    }
  }
  roots.sort((a, b) =>
    a.brand.localeCompare(b.brand, "th") || Number(a.name === NO_CAMPAIGN) - Number(b.name === NO_CAMPAIGN) ||
    a.name.localeCompare(b.name, "th")
  );
  // ลิงก์ชื่อเก่าที่เคยชี้ไปยอดบัญชีต้องไม่ไปเปิดแคมเปญชื่อเดียวกัน
  const aliases = new Map(accountCards.map((card) => [campaignNameKey(card), null]));
  for (const root of roots) {
    for (const key of new Set(root.cards.map(campaignNameKey))) {
      aliases.set(key, aliases.has(key) ? null : root.c);
    }
  }
  for (const node of index.values()) {
    node.status = inventoryStatus(node);
    if (node.kind === "campaign") {
      const budget = campaignBudgets?.get(node.c) ?? campaignBudgets?.get(node.externalId);
      const direct = adStatusOf(budget?.effective_status ?? budget?.status);
      if (direct.on != null && (!node.connectionId || node.connectionId === budget?.connection_id)) node.status = direct;
    }
  }
  for (const node of [...index.values()].reverse()) {
    const state = node.profile.effective_status ?? node.profile.status;
    const status = adStatusOf(state === "ENABLED" ? "ACTIVE" : state);
    if (status.on != null && (!demoDay || node.status.on == null)) node.status = status;
    else if (node.kind !== "ad" && node.status.on == null && node.children.some((c) => c.status.on === true)) {
      node.status = { on: true, label: "ใช้งาน" };
    }
  }
  for (const node of index.values()) {
    if (node.platform === "Google Ads" && node.status.on && node.parent?.status.on === false) {
      node.status = { on: false, label: node.campaign.status.on === false ? "แคมเปญปิด" : "กลุ่มปิด" };
    }
  }
  return { roots, index, aliases, accountCards };
}

/** ค้นชื่อ/ID ทุกชั้น แสดงต้นทางของผลค้นด้วย · แม่ตรงคำค้น = แสดงลูกทั้งกลุ่ม */
export function filterInventory(roots, query = "", status = "all") {
  const q = query.trim().toLocaleLowerCase();
  const visit = (node, parentMatches = false) => {
    const match = parentMatches || !q ||
      [node.name, node.externalId, node.brand, node.accountId].filter(Boolean).join(" ").toLocaleLowerCase().includes(q);
    const own = match && (status === "all" || (status === "active" ? node.status.on === true : node.status.on === false));
    const children = node.children.map((n) => visit(n, match)).filter(Boolean);
    return own || children.length ? { ...node, children } : null;
  };
  return roots.map((n) => visit(n)).filter(Boolean);
}

export function findInventoryNode(inventory, filters) {
  if (!filters.c) return inventory.roots[0] ?? null;
  if (inventory.aliases?.get(filters.c) === null) return null;
  const c = inventory.aliases?.get(filters.c) || filters.c;
  const exact = inventory.index.get(explorerId({ ...filters, c }));
  if (exact) return exact;
  // ลิงก์เก่าที่มี c/a แต่ไม่มี s: เปิดเมื่อระบุแอดเดียวได้แน่นอนเท่านั้น
  if (filters.a && !filters.s) {
    const matches = [...inventory.index.values()].filter((n) => n.c === c && n.a === filters.a);
    if (matches.length === 1) return matches[0];
  }
  return null;
}

export function reportForNode(node, range, prevRange) {
  if (isAsset(node)) return null;
  const report = nodeRows(node.cards, range, prevRange, () => node.id, () => node.name)[0];
  if (!report) return null;
  const facts = adFactRows(node.cards, range);
  const { now, pct: delta, coverage, resultIssue } = periodPair(node, { range, prevRange });
  const labels = new Set(facts.map((c) => c.result_label ?? c.metrics?.result_label).filter(Boolean));
  const days = report.series.days;
  const daily = days.length ? dailyMetrics(node, days[0], days.at(-1)) : [];
  return {
    ...report,
    ...now,
    delta,
    coverage,
    resultIssue,
    complete: now.leads != null && now.spend != null,
    resultLabel: labels.size === 1 ? [...labels][0] : null,
    series: {
      days,
      spend: daily.map((d) => d.spend),
      leads: daily.map((d) => d.leads),
      eventLabels: daily.map((d) => d.eventLabel),
      cpl: daily.map((d) => d.cpl),
      frequency: daily.map((d) => d.frequency),
      ctr: daily.map((d) => d.linkCtr),
    },
  };
}

export function matchesFilters(node, f) {
  if (f.fc && node.c !== f.fc || f.fs && node.kind !== "campaign" && node.s !== f.fs) return false;
  if (f.status !== "all" && node.status.on !== (f.status === "active")) return false;
  const q = f.q.trim().toLocaleLowerCase();
  if (!q) return true;
  for (let n = node; n; n = n.parent) {
    if ([n.name, n.externalId, n.brand, n.platform, n.accountId].filter(Boolean).join(" ").toLocaleLowerCase().includes(q)) return true;
  }
  return false;
}
