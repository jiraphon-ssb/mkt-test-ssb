import { metricText } from "../campaigns/campaignInsights.js";
import { fmtMoney, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { costPerNoun } from "../ads/glossary.js";

export function resultNoun(row) {
  const events = row.resultEvents ?? [];
  if (events.length > 1) return "ผลลัพธ์หลายแบบ";
  if (!row.unverified && row.platform === "Meta Ads" && (!events.length || events[0] === "messaging_conversation_started_7d")) return "แชท";
  if (row.resultLabel && row.resultLabel !== "ผลลัพธ์") return row.resultLabel;
  return row.platform === "Google Ads" ? "คอนเวอร์ชัน" : "ผลลัพธ์";
}

export function creativeMoney(row, value) {
  if (value == null) return "—";
  return row.currency === "THB" || row.currency === undefined ? fmtMoney(value) : metricText("spend", value, row.currency);
}

export function creativeMetrics(row) {
  const noun = resultNoun(row);
  const platform = row.platform?.replace(/ Ads$/, "");
  return [
    ["ค่าแอด", creativeMoney(row, row.spend)],
    [noun === "แชท" ? "ต่อแชท" : costPerNoun(noun), creativeMoney(row, row.cpl)],
    ["CTR ลิงก์", fmtPct(row.linkCtr)],
    [platform ? `ROAS (${platform})` : "ROAS", row.roas == null ? "—" : `${fmtNum(row.roas, 2)}×`],
  ];
}

export function fatigueReasons(row) {
  const reasons = [];
  if (row.fallingCtr) reasons.push(`CTR ทั้งหมดลดลง ${fmtPct(row.ctrDrop)}`);
  if (row.highFrequency) reasons.push(`เห็นซ้ำเฉลี่ย ${fmtNum(row.frequency, 2)} ครั้ง/วัน`);
  return reasons;
}
