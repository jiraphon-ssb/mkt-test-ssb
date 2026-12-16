import { dayText, LEVELS, lowVolumeSignal, metricText, signedPct } from "../campaigns/campaignInsights.js";
import { cash, num, percent } from "./optimizeAnalysis.js";
import { firstCreative } from "./queueGuidance.js";

// The queue already owns ranking, permissions and review state. Never turn a
// settings-only campaign into a job, or a missing day into a performance loss.
export function gapGuide(entry, showGaps, onOpen) {
  const { node, forecast: f } = entry;
  const end = f.kind === "ending";
  return {
    campaign: node, tone: end ? "warn" : "wait",
    label: end ? "ตรวจวันจบก่อน" : f.kind === "wait" ? "รอรายงาน" : "ตรวจข้อมูล",
    why: end ? (f.bySets ? "ชุดโฆษณาจบ " : "จบ ") + dayText(f.end) + " · ขาด " + f.shortfall + " วัน"
      : f.reason,
    next: end ? "ต้องมีข้อมูลถึง " + dayText(f.neededThrough) + (f.required > 2 ? " ถ้าจบตามเดิม ให้ลองเทียบช่วงสั้นลง" : " จึงจะเทียบได้")
      : f.kind === "wait" ? "คาดว่าเทียบได้ " + dayText(f.ready) + " ถ้ารายงานเข้าครบ" : f.note,
    button: end && !f.bySets ? "ดูวันจบแคมเปญนี้" : "ดูวันที่ขาด",
    run: end && !f.bySets ? () => onOpen(node) : showGaps,
  };
}

function signalGuide(row, signal, reason, go) {
  const { node, hits, now, before, pct } = signal;
  const key = hits.includes(reason) ? reason : hits.includes("leads") ? "leads" : hits[0];
  const label = { cpl: "ต้นทุนต่อผล", leads: row.unit, linkCpc: "ต้นทุนต่อคลิกลิงก์" }[key];
  const level = LEVELS[node.kind];
  const low = lowVolumeSignal(signal) && key !== "linkCpc";
  return {
    label: row.group === "check" ? "ควรตรวจ" : "ตรงเกณฑ์ทีม",
    tone: "warn",
    why: level + " · " + label + " " + metricText(key, before[key], before.currency) + " → " +
      metricText(key, now[key], now.currency) + " (" + signedPct(pct[key]) + ")",
    next: (low ? "ฐานน้อย ยังสรุปแนวโน้มไม่ได้ · " : "") + (node.kind === "campaign"
      ? "แยกดูว่าโฆษณาไหนเปลี่ยนมากที่สุด" : "เริ่มตรวจที่" + level + " “" + node.name + "”"),
    button: node.kind === "campaign" ? "ดูที่มาของผลต่าง" : "ดูผล" + level + "นี้",
    run: () => go("breakdown", { item: node.id, detail: node.kind !== "campaign", metric: key === "linkCpc" ? "linkClicks" : "leads" }),
  };
}

export function jobGuide(row, reason, inspect, go, onOpen) {
  const { group, now, prev, currency, intervention, gap } = row;
  const detail = (label, why, next, button, tone = "normal", stage = "") =>
    ({ label, why, next, button, tone, run: () => inspect(row, stage) });
  if (row.mixed || (!row.unit && !row.noDelivery && !row.sourceIssue && group === "limited")) {
    const why = row.unverified || !row.mixed ? "ยังยืนยันไม่ได้ว่าแต่ละวันนับผลอะไร"
      : row.currency ? "ช่วงนี้นับผลต่างชนิดกัน" : "รวมข้อมูลต่างสกุลเงินไม่ได้";
    return detail("ตรวจข้อมูล", why, row.action, "ดูรายละเอียด");
  }
  if (row.sourceIssue || row.stale || group === "off") {
    return detail(group === "off" ? "หยุดอยู่" : "ตรวจข้อมูล", row.title, row.action, "ดูรายละเอียด");
  }
  if (group === "check" && row.complete && now.spend > 0 && now.results === 0) {
    return detail("ควรตรวจ", "ใช้ไป " + cash(now.spend, currency) + " · " + row.unit + " 0",
      row.action, "ตรวจผลรายวัน", "warn");
  }
  if (intervention && !row.blocked) {
    return {
      label: "หลังปรับ " + dayText(intervention.day), why: row.title, next: row.action,
      tone: group === "check" ? "warn" : "wait", button: "ดูผลก่อนและหลังปรับ",
      run: () => go("history", { detail: true, days: 7, observation: {
        account: intervention.account, campaign: intervention.campaign, at: intervention.at,
      } }),
    };
  }
  if (!row.comparable) {
    const f = gap?.forecast;
    if (f?.kind === "ending" || f?.kind === "wait") {
      return gapGuide({ node: row.node, forecast: f }, () => inspect(row), onOpen);
    }
    return detail("ตรวจข้อมูล", row.title, gap?.reasons.find(text => text !== row.title) || row.action, "ดูรายละเอียด");
  }
  const signal = firstCreative(row) ?? row.signals[0];
  if (signal) return signalGuide(row, signal, reason, go);
  if (group === "check" || group === "test") {
    const why = "ต้นทุนต่อผล " + cash(prev.cost, currency) + " → " + cash(now.cost, currency) +
      " (" + percent(row.change) + ")";
    return group === "test"
      ? detail("น่าทดลอง", why, row.action, "ประเมินความคุ้มค่า", "good", "2")
      : detail("ควรตรวจ", why, row.action, "ตรวจผลรายวัน", "warn");
  }
  const low = !row.latest.learning && now.spend > 0 && Math.min(now.results, prev.results) < 10;
  return detail("ติดตาม", low ? row.unit + " " + num(prev.results) + " → " + num(now.results) + " · ฐานน้อย" : row.title,
    row.action, "ดูแนวโน้ม");
}
