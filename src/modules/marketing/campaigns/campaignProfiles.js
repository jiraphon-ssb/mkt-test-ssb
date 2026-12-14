/* สัญญาข้อมูลตั้งค่าแบบอ่านอย่างเดียว แยกจากตัวเลขรายวัน */
import { metricText, resultName } from "./campaignInsights.js";
import { shiftDay } from "../adsScope.js";

export const PROFILE_FIELDS = {
  objective: "เป้าหมายแคมเปญ",
  campaign_type: "ประเภทแคมเปญ",
  buying_type: "ประเภทการซื้อ",
  special_categories: "หมวดโฆษณาพิเศษ",
  daily_budget: "งบรายวัน",
  lifetime_budget: "งบตลอดแคมเปญ",
  budget_remaining: "งบคงเหลือ",
  bid_strategy: "กลยุทธ์การประมูล",
  bid_amount: "ราคาเสนอ",
  cost_goal: "เป้าหมายต้นทุน",
  budget_level: "แหล่งงบ",
  start_time: "วันเริ่ม",
  end_time: "วันสิ้นสุด",
  timezone: "เขตเวลาของบัญชี",
  schedule: "เวลาส่งโฆษณา",
  effective_status: "สถานะการส่ง",
  status: "สถานะที่ตั้งไว้",
  optimization_goal: "เป้าหมายการปรับ",
  billing_event: "การคิดเงิน",
  destination_type: "ปลายทางผลลัพธ์",
  attribution: "Attribution",
  learning: "การเรียนรู้",
  location: "พื้นที่",
  excluded_locations: "พื้นที่ที่ยกเว้น",
  behaviors: "พฤติกรรม",
  excluded_interests: "ความสนใจที่ยกเว้น",
  excluded_behaviors: "พฤติกรรมที่ยกเว้น",
  age: "อายุ",
  genders: "เพศ",
  languages: "ภาษา",
  interests: "ความสนใจ",
  audience: "กลุ่มที่กำหนดเอง",
  excluded: "กลุ่มที่ยกเว้น",
  expansion: "การขยายกลุ่ม",
  placements: "ตำแหน่งที่แสดง",
  platforms: "แพลตฟอร์ม",
  devices: "อุปกรณ์",
  operating_systems: "ระบบปฏิบัติการ",
  keywords: "คีย์เวิร์ด",
  negatives: "คีย์เวิร์ดเชิงลบ",
  match: "ประเภทการจับคู่",
  networks: "เครือข่าย",
  themes: "ธีมการค้นหา",
  context: "บริบทการสนทนา",
  hints: "หัวข้อที่เกี่ยวข้อง",
  page: "เพจ Facebook",
  instagram: "บัญชี Instagram",
  headline: "หัวข้อ",
  text: "ข้อความโฆษณา",
  description: "คำอธิบาย",
  format: "รูปแบบ",
  cta: "ปุ่มโฆษณา",
  destination: "ลิงก์ปลายทาง",
  url_tags: "UTM",
  pixel: "Pixel / Dataset",
  event: "เหตุการณ์ผลลัพธ์",
  tracking: "การติดตาม",
  identity: "ผู้ลงโฆษณา",
  path: "เส้นทางที่แสดง",
  asset_type: "ประเภทชิ้นงาน",
  creative_id: "Creative ID",
  adset_min: "ขั้นต่ำของชุด",
  adset_max: "สูงสุดของชุด",
  message: "ข้อความเริ่มต้น",
};
const fields = {
  campaign: [["เป้าหมาย", "objective campaign_type event"], ["งบประมาณ", "daily_budget lifetime_budget bid_strategy"], [
    "กำหนดเวลา",
    "start_time end_time timezone",
  ], ["สถานะ", "status effective_status"]],
  adset: [["กลุ่มเป้าหมาย", "location age genders languages audience excluded"], [
    "งบประมาณและการประมูล",
    "daily_budget bid_strategy bid_amount optimization_goal",
  ], ["การส่งโฆษณา", "placements devices start_time end_time schedule"]],
  ad: [["ตัวตน", "identity effective_status"], ["ชิ้นงาน", "format headline text description cta"], ["ปลายทาง", "destination url_tags"], [
    "การติดตาม",
    "pixel event tracking",
  ]],
};
export function profileGroups(node) {
  const out = fields[node.kind].map(([label, keys]) => [label, keys.split(" ")]);
  if (node.platform === "Google Ads") {
    if (node.kind === "campaign") out[0][1].push("networks", "location", "languages");
    if (node.kind === "adset") {
      out.unshift(node.pmax ? ["สัญญาณกลุ่มชิ้นงาน", ["themes", "audience", "destination"]] : ["คำค้น", ["keywords", "match", "negatives"]]);
    }
    if (node.kind === "ad") out[1][1].push(node.pmax ? "asset_type" : "path");
  }
  if (node.platform === "ChatGPT Ads" && node.kind === "adset") out.unshift(["บริบท", ["context", "hints"]]);
  return out;
}
/* สถานะจาก Meta ใช้คำเดียวกับตารางแคมเปญ (ใช้งาน / หยุดชั่วคราว) */
const STATUS_WORDS = {
  ACTIVE: "ใช้งาน", PAUSED: "หยุดชั่วคราว", CAMPAIGN_PAUSED: "หยุดที่แคมเปญ", ADSET_PAUSED: "หยุดที่ชุดโฆษณา",
  ARCHIVED: "เก็บแล้ว", DELETED: "ลบแล้ว", IN_PROCESS: "กำลังประมวลผล", WITH_ISSUES: "มีปัญหา",
  PENDING_REVIEW: "รอตรวจ", DISAPPROVED: "ไม่ผ่านการตรวจ", PREAPPROVED: "ผ่านการตรวจเบื้องต้น",
};
export function printable(key, value, currency) {
  if (value == null || value === "") return null;
  if ((key === "status" || key === "effective_status") && STATUS_WORDS[value]) return STATUS_WORDS[value];
  if (typeof value === "boolean") return value ? "เปิด" : "ปิด";
  if (Array.isArray(value)) return value.map((x) => printable(key, x, currency)).filter(Boolean).join(" · ") || "ไม่มี";
  if (typeof value === "object") return value.name ?? value.label ?? null;
  if (
    ["daily_budget", "lifetime_budget", "bid_amount", "cost_goal", "adset_min", "adset_max", "budget_remaining"].includes(key) &&
    Number.isFinite(+value)
  ) return currency === null ? String(+value) + " (ไม่ระบุสกุลเงิน)" : metricText("spend", +value, currency);
  if (["start_time", "end_time"].includes(key) && /(?:Z|[+-]\d\d:?\d\d)$/.test(value) && Number.isFinite(Date.parse(value))) {
    return new Date(value).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
  }
  return String(value);
}

export function snapshotKey(connection, kind, id) {
  return JSON.stringify([connection || "", kind, String(id)]);
}
export function profileIndex(snapshots = []) {
  const groups = new Map();
  for (const row of snapshots) {
    if (!row.object_id || !row.settings || !Number.isFinite(Date.parse(row.observed_at))) continue;
    const key = snapshotKey(row.connection_id, row.level, row.object_id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const list of groups.values()) list.sort((a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at));
  return groups;
}

export function settingChanges(inventory, budgets = []) {
  const events = [];
  const collect = (node, series) => {
    const list = [...series].sort((a, b) => Date.parse(a.observed_at) - Date.parse(b.observed_at));
    for (let i = 1; i < list.length; i++) {
      const before = list[i - 1], after = list[i];
      const changes = [];
      for (const [key, label] of Object.entries(PROFILE_FIELDS)) {
        if (key === "budget_remaining") continue;
        const a = printable(key, before.settings[key], node.currency);
        const b = printable(key, after.settings[key], node.currency);
        if (a != null && b != null && a !== b) changes.push({ key, label, a, b });
      }
      if (before.object_name && after.object_name && before.object_name !== after.object_name) {
        changes.unshift({ key: "name", label: "ชื่อรายการ", a: before.object_name, b: after.object_name });
      }
      if (changes.length) events.push({ node, at: after.observed_at, changes });
    }
  };
  for (const node of inventory.index.values()) {
    if (node.snapshots?.length > 1) collect(node, node.snapshots);
    else if (node.kind === "campaign") {
      const rows = budgets.filter((r) =>
        r.campaign_id && r.campaign_id === (node.externalId || node.c) &&
        (node.connectionId || null) === (r.connection_id || null) && Number.isFinite(Date.parse(r.observed_at))
      );
      collect(
        node,
        rows.map((r) => ({
          observed_at: r.observed_at,
          settings: {
            daily_budget: r.daily_budget,
            lifetime_budget: r.lifetime_budget,
            status: r.status,
            effective_status: r.effective_status,
          },
        })),
      );
    }
    if (
      node.kind === "ad" && node.asset?.sourceUpdatedAt && Number.isFinite(Date.parse(node.asset.sourceUpdatedAt)) &&
      !node.snapshots?.length
    ) {
      events.push({ node, at: node.asset.sourceUpdatedAt, changes: [], note: "เวลาแก้ไขครีเอทีฟล่าสุด · ไม่มีค่าก่อนแก้ไข" });
    }
  }
  return events.map((e) => ({
    ...e,
    id: JSON.stringify([e.node.id, e.at]),
    day: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date(e.at)),
  }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// ข้อมูลตัวอย่างสร้างเฉพาะเมื่อแอปใช้แหล่ง mock ไม่แก้ยอดหรือจำนวนรายการในหน้ารายงาน
export function demoProfile(node, today, budget) {
  const index = [...node.id].reduce((n, x) => n + x.charCodeAt(0), 0);
  const meta = node.platform === "Meta Ads", google = node.platform === "Google Ads";
  const profile = node.kind === "campaign"
    ? {
      daily_budget: budget?.daily_budget,
      objective: meta ? "การมีส่วนร่วม" : "เพิ่มผลลัพธ์",
      event: resultName(node),
      bid_strategy: "เพิ่มจำนวนผลลัพธ์สูงสุด",
      campaign_type: google ? "Search" : null,
      networks: google ? "Google Search" : null,
      status: "ACTIVE",
      timezone: "Asia/Bangkok",
    }
    : node.kind === "adset"
    ? {
      location: index % 2 ? "ไทย" : "กรุงเทพฯ และปริมณฑล",
      age: "25–54 ปี",
      genders: "ทุกเพศ",
      languages: "ไทย",
      devices: "มือถือ · คอมพิวเตอร์",
      audience: node.name,
      placements: meta ? "Facebook Feed · Instagram Reels" : null,
      optimization_goal: resultName(node),
      keywords: google ? ["เสื้อทีม", "สั่งทำยูนิฟอร์ม"] : null,
      match: google ? "แบบวลี" : null,
      context: node.platform === "ChatGPT Ads" ? "ออกแบบชุดพนักงาน" : null,
      status: "ACTIVE",
    }
    : {
      format: google ? "โฆษณา Search" : "ภาพเดี่ยว",
      headline: node.name,
      text: "ออกแบบเสื้อทีมในแบบของคุณ",
      cta: "ติดต่อเรา",
      identity: node.brand,
      page: meta ? node.brand : null,
      event: resultName(node),
      status: "ACTIVE",
    };
  const days = 4 + index % 10;
  const prior = node.kind === "campaign" && profile.daily_budget
    ? { daily_budget: Math.round(profile.daily_budget * .8) }
    : node.kind === "adset"
    ? { age: "22–50 ปี" }
    : node.kind === "ad"
    ? { headline: "ออกแบบยูนิฟอร์มสำหรับทีม" }
    : {};
  return [{ settings: profile, observed_at: shiftDay(today, -days) + "T03:00:00Z" }, {
    settings: { ...profile, ...prior },
    observed_at: shiftDay(today, -days - 7) + "T03:00:00Z",
  }];
}
