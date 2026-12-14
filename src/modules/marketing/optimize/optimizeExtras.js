/* ============================================================
   optimizeExtras — ฟีเจอร์เสริมหน้า Optimize แอด (สเปก 2026-12-11 ads-optimize ข้อ 7.1 · pure · มีเทส)
   ก2 ย้ายงบ · ก3 คาดผล · ก6 จับการปรับงบ + วัดผล · ก7 คำแนะนำค้าง · ข1 รูปแบบที่ชนะ · ข2 ชิ้นงานใหม่ · ค1 แผนงบรายวัน · จ3 ลิงก์
   ไม่ import optimizeModel (กันวน) — รับแถว/คำตัดสินที่ตัดสินแล้วเข้ามา
   ============================================================ */
import { ACTION_RULES, adFactRows } from "../adsOverview.js";
import { OPTIMIZE_LABEL } from "../ads/glossary.js";
import { cardAnchorISO } from "../mktAnalytics.js";
import { creativeFormatOf, formatBreakdown } from "../creatives/creativeLibrary.js";
import { OPTIMIZE_RULES } from "./optimizeRules.js";

const DAY_MS = 86_400_000;
const cents = (n) => Math.round(n * 100) / 100;
const ALL_TIME = { start: "1970-01-01T00:00:00.000Z", end: "2100-01-01T00:00:00.000Z" };
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
/** วันที่ตามเวลาไทยของเวลา ISO (snapshot ถูกเก็บตอนเช้าเวลาไทย) */
const bangkokDay = (iso) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 10);

/* ---------- ก2 ย้ายงบ ---------- */
const GIVERS = new Set(["pause", "decrease"]);
/** จับคู่ในแบรนด์×ช่องทางเดียวกัน: ตัวลด/ปิดที่ปล่อยเงินมากสุด (เท่ากัน = ตัวปิดก่อน) → ตัวที่อยากเพิ่มที่ต้นทุนถูกสุด */
export function pairMoves(rows, keyOf = (row) => row.campaignId) {
  const groups = new Map();
  for (const r of rows) {
    const k = JSON.stringify([r.brandId, r.platform, r.budgetRow?.connection_id ?? r.accountId]);
    if (!groups.has(k)) groups.set(k, { givers: [], takers: [] });
    const d = r.decision ?? {};
    if (GIVERS.has(d.action) && d.budgetNow != null && d.budgetNext != null && d.budgetNow > d.budgetNext)
      groups.get(k).givers.push({ row: r, left: cents(d.budgetNow - d.budgetNext) });
    if (d.wantsIncrease > 0) groups.get(k).takers.push({ row: r, need: d.wantsIncrease });
  }
  const moves = [];
  for (const { givers, takers } of groups.values()) {
    givers.sort((a, b) => b.left - a.left || Number(b.row.decision.action === "pause") - Number(a.row.decision.action === "pause"));
    takers.sort((a, b) => (a.row.cpl ?? Infinity) - (b.row.cpl ?? Infinity));
    for (const t of takers) {
      for (const g of givers) {
        if (t.need <= 0) break;
        const amount = cents(Math.min(g.left, t.need));
        if (amount <= 0) continue;
        moves.push({ brandId: t.row.brandId, from: keyOf(g.row), to: keyOf(t.row), amount });
        g.left = cents(g.left - amount); t.need = cents(t.need - amount);
      }
    }
  }
  return moves;
}

/** แปลงคำตัดสินตามคู่ย้ายงบ: ตัวรับ = ย้ายงบ (งบใหม่ = เดิม + ที่ได้) · ตัวให้ติดรายชื่อปลายทาง · ตัวที่ไม่ได้คู่ยังคงไว้ */
export function applyMoves(rows) {
  const keyOf = (row) => row.lookup ?? row.campaignId;
  const moves = pairMoves(rows, keyOf);
  if (!moves.length) return rows;
  const accounts = new Map(rows.map((r) => [keyOf(r), r]));
  const incoming = new Map(), outgoing = new Map();
  for (const move of moves) {
    if (!incoming.has(move.to)) incoming.set(move.to, []);
    if (!outgoing.has(move.from)) outgoing.set(move.from, []);
    incoming.get(move.to).push(move);
    outgoing.get(move.from).push(move);
  }
  const link = (key, amount) => {
    const { campaignId, name } = accounts.get(key);
    return { campaignId, name, amount };
  };
  return rows.map((r) => {
    const into = incoming.get(keyOf(r)) ?? [];
    const out = outgoing.get(keyOf(r)) ?? [];
    if (!into.length && !out.length) return r;
    const d = { ...r.decision };
    if (into.length) {
      const got = cents(into.reduce((n, m) => n + m.amount, 0));
      Object.assign(d, { action: "move", label: OPTIMIZE_LABEL.move, tone: "emerald", budgetNext: cents(d.budgetNow + got), note: null,
        moveFrom: into.map((m) => link(m.from, m.amount)) });
    }
    if (out.length) d.moveTo = out.map((m) => link(m.to, m.amount));
    return { ...r, decision: d };
  });
}

/* ---------- ก3 คาดผล ---------- */
/** เชิงเส้นจากต้นทุนต่อผลลัพธ์ 7 วัน · ฝั่งที่เพิ่มงบคิด 80–100% (เพิ่มงบแล้วต้นทุนมักขึ้น) · ไม่มีอะไรเปลี่ยน = null */
export function projectOutcome(rows) {
  let spend = 0, leads = 0, spendAfter = 0, leadsAfter = 0, gains = 0, losses = 0, budgetDelta = 0, changed = false;
  for (const r of rows) {
    if (!(r.days > 0)) continue;
    const d = r.decision ?? {};
    const factor = d.budgetNow > 0 && d.budgetNext != null ? d.budgetNext / d.budgetNow : 1;
    const spendDay = r.spend / r.days, leadsDay = (r.leads ?? 0) / r.days;
    spend += spendDay; leads += leadsDay; spendAfter += spendDay * factor; leadsAfter += leadsDay * factor;
    if (factor > 1) gains += leadsDay * (factor - 1); else if (factor < 1) losses += leadsDay * (1 - factor);
    if (factor !== 1) { changed = true; budgetDelta += d.budgetNext - d.budgetNow; }
  }
  if (!changed) return null;
  return {
    resultsPerDay: [gains * 0.8 - losses, gains - losses],
    costPerResult: [leads > 0 ? spend / leads : null, leadsAfter > 0 ? spendAfter / leadsAfter : null],
    budgetDelta: cents(budgetDelta),
  };
}

/** ข้อความ "ผลลัพธ์ต่อวัน…" จากช่วง [ต่ำ, สูง] — คำกริยาตามทั้งช่วง ไม่ใช่ขอบบนอย่างเดียว · ช่วงคร่อมศูนย์ = ใกล้เคียงเดิม */
export function resultsChangeText([lo, hi]) {
  const r = (n) => Math.round(n) + 0;   // + 0 ล้าง -0
  const [a, b] = [r(Math.min(lo, hi)), r(Math.max(lo, hi))];
  const range = (x, y) => (x === y ? `${x}` : `${x}–${y}`);
  if (a > 0) return `เพิ่มประมาณ ${range(a, b)}`;
  if (b < 0) return `ลดประมาณ ${range(-b, -a)}`;
  if (a === 0 && b === 0) return "ใกล้เคียงเดิม";
  const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
  return `ใกล้เคียงเดิม (${signed(a)} ถึง ${signed(b)})`;
}

/* ---------- หัวหน้า: สะพานงบ ---------- */
const BRIDGE_ACTIONS = ["pause", "decrease", "increase", "move"];
const NO_BUDGET = new Set(["off", "nobudget", "unsupported"]);
/** งบรวมต่อวันตอนนี้ → หลังทำตามทั้งหมด แยกส่วนต่างตามคำตัดสิน · ไม่มีอะไรต้องปรับ = null */
export function budgetBridge(rows) {
  let now = 0;
  const parts = new Map();
  for (const r of rows) {
    const d = r.decision ?? {};
    if (d.budgetNow == null || NO_BUDGET.has(d.action)) continue;
    now += d.budgetNow;
    if (!BRIDGE_ACTIONS.includes(d.action) || d.budgetNext == null || d.budgetNext === d.budgetNow) continue;
    const p = parts.get(d.action) ?? { action: d.action, delta: 0, count: 0 };
    p.delta += d.budgetNext - d.budgetNow; p.count += 1;
    parts.set(d.action, p);
  }
  if (!parts.size) return null;
  const list = BRIDGE_ACTIONS.filter((a) => parts.has(a)).map((a) => ({ ...parts.get(a), delta: cents(parts.get(a).delta) }));
  return { now: cents(now), after: cents(now + list.reduce((n, p) => n + p.delta, 0)), parts: list };
}

/* ---------- แผนที่แคมเปญ (ตัวเอกหน้า) ---------- */
/** เขตตามเกณฑ์ตัดสิน: ต้นทุนต่อผลลัพธ์ ÷ เฉลี่ยแบรนด์ → increase / keep / decrease / pause */
export function zoneOf(ratio, rules = OPTIMIZE_RULES) {
  if (ratio == null || !Number.isFinite(ratio)) return null;
  if (ratio >= rules.pauseAbove) return "pause";
  if (ratio >= rules.decreaseAbove) return "decrease";
  if (ratio <= rules.increaseBelow) return "increase";
  return "keep";
}
const Y_LO = 0.35, Y_HI = 5;   // แกนตั้ง 0.35–5 เท่า (log) · เกินขอบ = ติดขอบ
const NO_RESULT_PAD = 6;       // % บนสุดกันไว้ให้แถว "ยังไม่มีผลลัพธ์"
const yOf = (v) => {
  const t = (Math.log(Math.min(Y_HI, Math.max(Y_LO, v))) - Math.log(Y_LO)) / (Math.log(Y_HI) - Math.log(Y_LO));
  return NO_RESULT_PAD + (1 - t) * (100 - NO_RESULT_PAD);
};
const niceTicks = (lo, hi) => {
  const out = [];
  for (let p = Math.floor(Math.log10(lo)); p <= Math.ceil(Math.log10(hi)); p += 1)
    for (const m of [1, 2, 5]) { const v = m * 10 ** p; if (v >= lo && v <= hi) out.push(v); }
  return out.length > 4 ? out.filter((_, i) => i % 2 === 0) : out;
};
/** จุดของแต่ละแคมเปญ (ไม่รวมที่ปิดอยู่แล้ว/ไม่มีค่าแอด) เป็น % · เส้นเกณฑ์ · ขีดแกนนอน — ไม่มีแคมเปญ = null */
export function campaignMap(rows, rules = OPTIMIZE_RULES) {
  const list = rows.filter((r) => r.decision?.action !== "off" && (r.spend ?? 0) > 0);
  if (!list.length) return null;
  const spends = list.map((r) => r.spend);
  const lo = Math.min(...spends) / 1.6, hi = Math.max(...spends) * 1.6;
  const xOf = (v) => (hi / lo < 1.01 ? 50 : ((Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * 100);
  const budgets = list.map((r) => r.decision?.budgetNow ?? 0);
  const maxBudget = Math.max(...budgets, 1);
  const points = list.map((r) => {
    const ratio = r.cplRatio ?? (r.leads > 0 && r.cpl != null && r.brandCpl ? r.cpl / r.brandCpl : null);
    const noResult = !(r.leads > 0);
    const d = r.decision ?? {};
    const delta = d.budgetNow != null && d.budgetNext != null && d.budgetNext !== d.budgetNow ? cents(d.budgetNext - d.budgetNow) : null;
    return { key: r.key, campaignId: r.campaignId, name: r.name, brand: r.brand, action: d.action ?? "wait", ratio, noResult, delta,
      x: xOf(r.spend), y: noResult ? 0 : ratio == null ? yOf(1) : yOf(ratio), size: 14 + Math.sqrt((r.decision?.budgetNow ?? 0) / maxBudget) * 20 };   // 14–34px: เล็กสุดยังกดง่าย
  });
  const lines = [rules.pauseAbove, rules.decreaseAbove, 1, rules.increaseBelow].map((value) => ({ value, y: yOf(value) }));
  const xTicks = niceTicks(Math.min(...spends), Math.max(...spends)).map((value) => ({ value, x: xOf(value) }));
  return { points, lines, xTicks };
}
/** เส้นย้ายงบบนแผนที่: จากจุดผู้ให้ (campaignId) ไปจุดผู้รับ (toId) · ปลายใดไม่อยู่บนแผนที่ = ไม่วาด */
export function moveLinks(map, moves = []) {
  if (!map) return [];
  const at = new Map(map.points.map((p) => [p.campaignId, p]));
  return moves.flatMap((m) => {
    const a = at.get(m.campaignId), b = at.get(m.toId);
    return a && b ? [{ from: a.key, to: b.key, amount: m.amount, x1: a.x, y1: a.y, x2: b.x, y2: b.y }] : [];
  });
}
/** สีรายวันของจุด 7 วัน: เขตของต้นทุนต่อผลลัพธ์วันนั้นเทียบเฉลี่ยแบรนด์ · วันไม่มีผลลัพธ์ = null */
export function dayZones(trend, brandCpl, rules = OPTIMIZE_RULES) {
  return (trend?.points ?? []).map((p) => ({ day: p.day, cpl: p.cpl, zone: p.cpl != null && brandCpl ? zoneOf(p.cpl / brandCpl, rules) : null }));
}

/* ---------- แถว: แนวโน้มต้นทุนต่อผลลัพธ์ ---------- */
const TREND_SIDE = 3;
/** ต้นทุนต่อผลลัพธ์รายวันในช่วงตัดสิน + ทิศ (3 วันแรกเทียบ 3 วันหลัง · ต้องมี ≥ 6 วันและผลลัพธ์ทั้งสองฝั่ง) */
export function cplTrend(series = [], range) {
  const from = bangkokDay(range.start), to = bangkokDay(range.end);
  const days = series.filter((d) => d.day >= from && d.day < to);
  const points = days.map((d) => ({ day: d.day, cpl: d.leads > 0 ? d.spend / d.leads : null }));
  const side = (list) => { const leads = list.reduce((n, d) => n + d.leads, 0); return leads > 0 ? list.reduce((n, d) => n + d.spend, 0) / leads : null; };
  const first = days.length >= TREND_SIDE * 2 ? side(days.slice(0, TREND_SIDE)) : null;
  const last = days.length >= TREND_SIDE * 2 ? side(days.slice(-TREND_SIDE)) : null;
  return { points, change: first && last != null ? (last - first) / first : null };
}

/* ---------- ก6 จับการปรับงบ + วัดผล ---------- */
/** snapshot ต่อเนื่องของแคมเปญเดียวกันที่งบ/สถานะต่างกัน = ทีมปรับ (ความถี่เปลี่ยนอย่างเดียวไม่นับ) */
export function budgetEvents(snapshots = [], keyOf = (s) => s.campaign_id) {
  const byCampaign = new Map();
  for (const s of snapshots) {
    const key = keyOf(s);
    if (!byCampaign.has(key)) byCampaign.set(key, []);
    byCampaign.get(key).push(s);
  }
  const events = [];
  for (const [campaignId, list] of byCampaign) {
    list.sort((a, b) => String(a.observed_at).localeCompare(String(b.observed_at)));
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1], next = list[i];
      const budget = (s) => (s.daily_budget ?? s.lifetime_budget ?? null) == null ? null : Number(s.daily_budget ?? s.lifetime_budget);
      const base = { campaignId, at: next.observed_at, day: bangkokDay(next.observed_at) };
      if (budget(prev) !== budget(next)) events.push({ ...base, kind: "budget", from: budget(prev), to: budget(next) });
      if ((prev.effective_status ?? null) !== (next.effective_status ?? null)) events.push({ ...base, kind: "status", from: prev.effective_status ?? null, to: next.effective_status ?? null });
    }
  }
  return events.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** ค่าแอด/ผลลัพธ์รายวันของแคมเปญเดียว (ตาม campaign_id) เรียงวัน */
export function campaignDaily(cards, campaignId) {
  const byDay = new Map();
  for (const c of adFactRows(cards, ALL_TIME)) {
    if (c.campaign_id !== campaignId) continue;
    const day = c.fact_date ?? bangkokDay(cardAnchorISO(c));
    const d = byDay.get(day) ?? { day, spend: 0, leads: 0 };
    d.spend += c.metrics?.spend ?? 0; d.leads += c.metrics?.leads ?? 0;
    byDay.set(day, d);
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** ก่อน/หลัง ช่วงยาวเท่ากัน · ข้ามวันก่อนวันที่เห็นการปรับ (ปรับระหว่างวันนั้น ยอดปนกัน) · ข้อมูลหลังยังไม่ครบ = pending */
export function measureEvent(event, series, days) {
  const sum = (from, to) => {
    const list = series.filter((d) => d.day >= from && d.day <= to);
    if (list.length < days) return null;
    const spend = list.reduce((n, d) => n + d.spend, 0), leads = list.reduce((n, d) => n + d.leads, 0);
    return leads > 0 ? spend / leads : null;
  };
  const before = sum(addDays(event.day, -days - 1), addDays(event.day, -2));
  const after = sum(event.day, addDays(event.day, days - 1));
  if (before == null || after == null) return { before, after, status: "pending" };
  const ratio = after / before;
  return { before, after, status: ratio < 0.9 ? "better" : ratio > 1.1 ? "worse" : "same" };
}

/* ---------- ก7 คำแนะนำค้าง ---------- */
const ACTIONABLE = new Set(["pause", "decrease", "increase", "move"]);
/** history = คำตัดสินย้อนหลัง ใหม่→เก่า [{ day, action, budget }] · ค้าง = แนะนำเดิมติดกัน ≥ 2 วันและงบยังไม่เปลี่ยน
    wasted (เฉพาะปิด) = ค่าแอดหลังวันแรกที่แนะนำ */
export function staleDays(history = [], series = []) {
  const head = history[0];
  if (!head || !ACTIONABLE.has(head.action)) return { days: 0, wasted: null };
  let days = 0;
  for (const h of history) { if (h.action !== head.action || h.budget !== head.budget) break; days++; }
  const firstDay = history[days - 1].day;
  const wasted = days >= 2 && head.action === "pause" ? cents(series.filter((d) => d.day > firstDay).reduce((n, d) => n + d.spend, 0)) : null;
  return { days, wasted };
}

/* ---------- ข1 รูปแบบชิ้นงานที่ชนะ ---------- */
/** วิดีโอ vs PHOTO/ALBUM (ตัวจัดรูปแบบเดียวกับคลัง Creative) · ทั้งคู่ต้องมีผลลัพธ์ ≥ 30 และต่างกัน ≥ 1.5 เท่า */
export function formatWinner(creativeRows = [], rules = OPTIMIZE_RULES) {
  const known = creativeRows.filter((r) => creativeFormatOf(r) !== "unknown");
  const g = Object.fromEntries(formatBreakdown(known).map((x) => [x.format, x]));
  const video = g.video, image = g.image;
  if (!video || !image || video.cpl == null || image.cpl == null) return null;
  if (video.leads < rules.confidentResults || image.leads < rules.confidentResults) return null;
  const ratio = Math.max(video.cpl, image.cpl) / Math.min(video.cpl, image.cpl);
  if (ratio < rules.winnerRatio) return null;
  return { winner: video.cpl < image.cpl ? "video" : "image", ratio, video: video.cpl, image: image.cpl };
}

/* ---------- ข2 ชิ้นงานใหม่ที่ต้องเตรียม ---------- */
export function refreshList(rows, rules = OPTIMIZE_RULES, actionRules = ACTION_RULES) {
  const line = actionRules.fatigueFreq * rules.freshFrequencyShare;
  return rows
    .filter((r) => !["pause", "off"].includes(r.decision?.action) && r.budgetRow?.frequency_7d != null && Number(r.budgetRow.frequency_7d) >= line)
    .map((r) => ({ campaignId: r.campaignId, name: r.name, brand: r.brand, frequency: Number(r.budgetRow.frequency_7d) }))
    .sort((a, b) => b.frequency - a.frequency);
}

/* ---------- ค1 แผนงบรายวันที่เหลือของเดือน ---------- */
export function dailyPlan({ monthBudget, monthSpend, today, activeDailyBudgets = [] }) {
  if (!(monthBudget > 0)) return null;
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), day = Number(today.slice(8, 10));
  const daysLeft = new Date(y, m, 0).getDate() - day + 1;   // รวมวันนี้ (ค่าแอดวันนี้ยังไม่เข้า)
  const perDay = (monthBudget - (monthSpend ?? 0)) / daysLeft;
  const setNow = activeDailyBudgets.reduce((n, b) => n + (Number(b) || 0), 0);
  return { perDay, setNow, gap: perDay - setNow, daysLeft };
}

/* ---------- จ3 ลิงก์ Ads Manager ---------- */
export function adsManagerUrl({ accountId, campaignId }) {
  const act = String(accountId ?? "").replace(/^act_/, "");
  if (!/^\d+$/.test(act) || !/^\d+$/.test(String(campaignId ?? ""))) return null;
  return `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${act}&selected_campaign_ids=${campaignId}`;
}
