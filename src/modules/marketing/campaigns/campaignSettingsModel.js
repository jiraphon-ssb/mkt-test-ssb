/* ช่องตั้งค่าจากสัญญาที่ frontend ได้รับจริงเท่านั้น · null คือยังไม่มีข้อมูล ไม่ใช่ "ไม่ได้ใช้" */
import { printable, PROFILE_FIELDS, profileGroups } from "./campaignProfiles.js";
import { metricText, resultName } from "./campaignInsights.js";
import { campaignSettings } from "./campaignTree.js";
import { adStatusOf } from "../creatives/creativeStatus.js";
import { postLinksOf } from "../ads/metaCreativeContract.js";
import { FORMAT_LABELS } from "../creatives/creativeLibrary.js";

export const settingTime = (iso) =>
  iso && Number.isFinite(Date.parse(iso))
    ? new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(iso))
    : null;
const group = (title, items) => ({ title, items });
const CTA = {
  MESSAGE_PAGE: "ส่งข้อความ",
  SEND_MESSAGE: "ส่งข้อความ",
  SHOP_NOW: "ซื้อเลย",
  LEARN_MORE: "ดูเพิ่มเติม",
  CONTACT_US: "ติดต่อเรา",
  SIGN_UP: "สมัคร",
  WHATSAPP_MESSAGE: "ส่งข้อความทาง WhatsApp",
  CALL_NOW: "โทรเลย",
};
const pendingFields = (names) => names.map((n) => [n, null]);
const STATE_WORDS = { "เปิดอยู่": "ใช้งาน", "ปิดอยู่": "หยุดชั่วคราว" };

function baseSettings(node, budget, campaignMeta = null) {
  const fmtMoney = (value) => metricText("spend", value, node.currency);
  const isMeta = node.platform === "Meta Ads";
  if (!isMeta) {
    const fields = {
      ...node.profile,
      event: node.profile?.event || node.resultLabel || (node.platform === "Google Ads" ? resultName(node) : null),
    };
    return {
      missing: "ยังไม่มีข้อมูล",
      reference: [["แบรนด์", node.brand], ["ช่องทาง", node.platform], ["รหัสรายการ", node.externalId], ["รหัสบัญชี", node.accountId]],
      groups: profileGroups(node).map(([title, keys]) =>
        group(title, keys.map((k) => [PROFILE_FIELDS[k], printable(k, fields[k], node.currency)]))
      ),
    };
  }
  const missing = isMeta ? "ยังไม่ได้ดึงจาก Meta" : "ยังไม่มีข้อมูล";
  const asset = node.asset;
  const reference = [
    ["แบรนด์", node.brand],
    ["ช่องทาง", node.platform],
    ["รหัสบัญชี", node.accountId],
    [node.kind === "campaign" ? "Campaign ID" : node.kind === "adset" ? "Ad group ID" : "Ad ID", node.externalId],
  ];
  if (node.kind === "campaign") {
    const labels = new Set(node.cards.map((c) => c.result_label ?? c.metrics?.result_label).filter(Boolean));
    const values = new Map(
      campaignSettings(
        { ...campaignMeta, key: node.c, name: node.name, resultLabel: labels.size === 1 ? [...labels][0] : null },
        budget,
        node.cards,
      ),
    );
    for (const [label, key] of [["งบรายวัน", "daily_budget"], ["งบตลอดแคมเปญ", "lifetime_budget"], ["งบคงเหลือ", "budget_remaining"]]) {
      if (budget?.[key] != null) values.set(label, fmtMoney(budget[key]));
    }
    const pick = (label, source = label) => [label, values.get(source) ?? null];
    return {
      missing,
      stamp: budget?.observed_at ? `งบ ณ ${settingTime(budget.observed_at)}` : null,
      reference: [...reference, ["เวลาของงบ", settingTime(budget?.observed_at)]],
      groups: [
        group("เป้าหมาย", [pick("เป้าหมายแคมเปญ"), pick("เหตุการณ์ผลลัพธ์"), ["ประเภทการซื้อ", null], ["หมวดโฆษณาพิเศษ", null]]),
        group("งบประมาณ", [pick("จัดสรรงบที่", "ระดับงบ"), pick("งบรายวัน"), pick("งบตลอดแคมเปญ"), pick("งบคงเหลือ"), [
          "กลยุทธ์การประมูล",
          null,
        ]]),
        group("กำหนดเวลา", [pick("วันเริ่ม"), pick("วันสิ้นสุด", "วันจบ"), ["เขตเวลาของบัญชี", null]]),
        group("การตั้งค่าอื่น", [pick("สถานะแคมเปญ", "สถานะ"), ["การทดสอบ A/B", null]]),
      ],
    };
  }
  if (node.kind === "adset") {
    const inherited = budget?.budget_level === "campaign";
    return {
      missing,
      stamp: null,
      reference,
      note: isMeta ? "การตั้งค่าชุดโฆษณายังไม่ได้ดึงจาก Meta" : "ยังไม่มีข้อมูลการตั้งค่าชุดโฆษณา",
      groups: [
        group("กลุ่มเป้าหมาย", pendingFields(["พื้นที่", "อายุ", "เพศ", "ภาษา", "ความสนใจ", "กลุ่มที่กำหนดเอง", "กลุ่มที่ยกเว้น", "การขยายกลุ่ม"])),
        group("งบประมาณ", [
          ["แหล่งงบ", inherited ? "ใช้ร่วมจากแคมเปญ (CBO)" : budget?.budget_level === "adset" ? "งบที่ชุดโฆษณา (ABO)" : null],
          ["งบเฉพาะชุด", inherited ? "ไม่ได้กำหนดแยก · ใช้งบร่วม" : null],
          ...(inherited
            ? [[
              "งบแคมเปญ",
              budget.daily_budget != null
                ? `${fmtMoney(budget.daily_budget)} / วัน`
                : budget.lifetime_budget != null
                ? `${fmtMoney(budget.lifetime_budget)} ตลอดแคมเปญ`
                : null,
            ], ["ต้นทางงบ", { node: node.campaign, text: "ดูการตั้งค่างบแคมเปญ" }, "งบก้อนนี้ใช้ร่วมกันทุกชุด ไม่ใช่งบเฉพาะชุดนี้"]]
            : []),
          ["ขั้นต่ำ / สูงสุดของชุด", null],
        ]),
        group("การส่งโฆษณา", pendingFields(["ปลายทางผลลัพธ์", "เป้าหมายการปรับ", "วิธีประมูล", "เป้าหมายต้นทุน", "Attribution", "การเรียนรู้"])),
        group("ตำแหน่งโฆษณา", pendingFields(["รูปแบบตำแหน่ง", "แพลตฟอร์ม", "ตำแหน่งที่แสดง", "อุปกรณ์", "ระบบปฏิบัติการ"])),
        group("กำหนดเวลา", pendingFields(["วันเริ่ม", "วันสิ้นสุด", "เวลาส่งโฆษณา", "เขตเวลาของบัญชี"])),
      ],
    };
  }
  const copy = asset?.copy ?? {};
  const url = asset?.destinationUrl;
  const format = asset?.format && asset.format !== "unknown" ? FORMAT_LABELS[asset.format] ?? asset.format : null;
  return {
    missing,
    stamp: asset?.sourceUpdatedAt ? `ครีเอทีฟแก้ไขเมื่อ ${settingTime(asset.sourceUpdatedAt)}` : null,
    reference: [...reference, ["Creative ID", asset?.creativeId ?? null], ["Post ID", asset?.storyId ?? null], [
      "Instagram media ID",
      asset?.instagramMediaId ?? null,
    ], ["เวลาของสถานะ", settingTime(asset?.statusAt)]],
    groups: [
      group("ตัวตน", [["เพจ Facebook", null], ["บัญชี Instagram", null], ["แหล่งครีเอทีฟ", null], [
        "สถานะการส่ง",
        asset?.status ? adStatusOf(asset.status).label : null,
      ]]),
      group("ชิ้นงาน", [
        ["รูปแบบ", format],
        ["ข้อความโฆษณา", copy.primaryText ?? null],
        ["หัวข้อ", copy.headline ?? null],
        ["คำอธิบาย", copy.description ?? null],
        ["ปุ่มโฆษณา", copy.callToAction ? CTA[copy.callToAction] ?? copy.callToAction : null],
        ["ปรับครีเอทีฟอัตโนมัติ", null],
      ]),
      group("ปลายทาง", [
        ["ลิงก์ปลายทาง", url ? { href: url, text: url } : null],
        ["ข้อความเริ่มต้น", null],
        ...postLinksOf(asset).map((l) => [l.label, { href: l.url, text: "เปิดโพสต์" }]),
      ]),
      group("การติดตาม", pendingFields(["UTM", "Pixel / Dataset", "เหตุการณ์ผลลัพธ์"])),
    ],
  };
}

const aliases = {
  "สถานะแคมเปญ": "effective_status",
  "วันสิ้นสุด": "end_time",
  "งบเฉพาะชุด": "daily_budget",
  "วิธีประมูล": "bid_strategy",
  "จัดสรรงบที่": "budget_level",
};
export function explorerSettings(node, budget, campaignMeta = null) {
  if (node.accountOnly) {
    return {
      note: "รายการนี้เป็นยอดรวมทั้งบัญชี ดูยอดใช้จ่ายได้ในผลลัพธ์ ข้อมูลที่นำเข้าไม่ได้แยกรายแคมเปญ",
      groups: [],
      missing: "ยังไม่มีข้อมูล",
      reference: [["แบรนด์", node.brand], ["ช่องทาง", node.platform], ["รหัสบัญชี", node.accountId]],
    };
  }
  const data = baseSettings(node, budget, campaignMeta);
  const profile = node.profile ?? {};
  const used = new Set();
  const byLabel = new Map(Object.entries(PROFILE_FIELDS).map(([k, label]) => [label, k]));
  for (const section of data.groups) {
    for (const item of section.items) {
      const key = aliases[item[0]] ?? byLabel.get(item[0]);
      if (!key) continue;
      used.add(key);
      const value = printable(key, profile[key], node.currency);
      if (value != null) {
        item[1] = key === "destination" && /^https?:\/\//i.test(value) ? { href: value, text: value } : value;
        if (key === "daily_budget") item.length = 2;
      }
    }
  }
  const additional = Object.entries(PROFILE_FIELDS).filter(([key]) => !used.has(key) && profile[key] != null)
    .map(([key, label]) => [label, printable(key, profile[key], node.currency)]);
  if (additional.length) data.groups.push(group("ข้อมูลเพิ่มเติม", additional));
  if (node.snapshots?.length) {
    data.stamp = "บันทึกล่าสุด " + settingTime(node.snapshots[0].last_seen_at ?? node.snapshots[0].observed_at);
    data.note = node.snapshots[0].example
      ? "ตัวอย่างการตั้งค่าเท่านั้น ไม่มีข้อมูลผลงานของรายการนี้"
      : node.platform === "ChatGPT Ads"
      ? "ข้อมูลจากรายงานที่เชื่อมไว้ รายงานนี้ไม่มีรายละเอียดการตั้งค่าการส่งโฆษณา"
      : null;
  }
  /* คำสถานะจากข้อมูลการตั้งค่าเดิม ("เปิดอยู่") ให้ตรงกับตาราง */
  for (const item of data.groups.flatMap((g) => g.items)) {
    if (item[0] === "สถานะแคมเปญ" && STATE_WORDS[item[1]]) item[1] = STATE_WORDS[item[1]];
  }
  data.reference.push(["สกุลเงิน", node.currency]);
  return data;
}
