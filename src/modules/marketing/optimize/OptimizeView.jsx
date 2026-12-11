/* OptimizeView — หน้า "Optimize แอด": บอกว่าแคมเปญไหนควรปิด ลด เพิ่ม หรือย้ายงบ วันนี้ (สเปก 2026-12-11 ads-optimize)
   เว็บอ่านอย่างเดียว (ads_read): ไม่มีปุ่มที่เปลี่ยนงบ — ทีมไปกดเองใน Ads Manager ผ่านลิงก์ของแต่ละแถว
   หน้าตา (อาร์ต 11 ธ.ค. รอบ 2 "อย่าโหล"): ตัวเอก = แผนที่แคมเปญ (ต้นทุน × ค่าแอด แบ่งเขตตามเกณฑ์จริง)
   ภาษาภาพเดียวทั้งหน้า = จุดสีตามเขต (แผนที่ · จุด 7 วันในแถว) · ติ๊ก "ทำแล้ว" จำเฉพาะเครื่องนี้ ไม่ส่งอะไรไป Meta */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Check, ExternalLink, Eye, Film, Hourglass, Image as ImageIcon, Minus, PauseCircle, Play, Shapes, ThumbsDown, ThumbsUp, TrendingDown, TrendingUp, X } from "lucide-react";
import { Link } from "react-router-dom";
import { mediaView } from "../creatives/creativeMedia.js";
import { useApp } from "../useMkt.jsx";
import { isoDay } from "../adsScope.js";
import { useAdsData } from "../ads/useAdsData.js";
import { AdsSourceNotice } from "../ads/AdsSourceControl.jsx";
import { adsErrorText } from "../ads/adsSyncMessages.js";
import { useReportFilters } from "../ui/useReportFilters.js";
import { useDialogFocus } from "../ui/useDialogFocus.js";
import { fmtNum } from "../dash/charts/theme.js";
import { FORMAT_LABELS, creativeFormatOf } from "../creatives/creativeLibrary.js";
import { CampaignDetail } from "../campaigns/CampaignDetail.jsx";
import { OPTIMIZE_LABEL } from "../ads/glossary.js";
import { adsManagerUrl, campaignMap, dayZones, moveLinks, resultsChangeText } from "./optimizeExtras.js";
import { normalizeOptimizeRules } from "./optimizeRules.js";
import { buildOptimizeModel, optimizeNeedFrom } from "./optimizePageModel.js";
import "../ads/adsWorkspace.css";
import "../campaigns/campaigns.css";
import "./optimize.css";

const THAI_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const BKK = { timeZone: "Asia/Bangkok" };
/** "11 ธ.ค. 08:12" ตามเวลาไทย */
function stampOf(iso) {
  const d = new Date(iso);
  const [y, m, day] = new Intl.DateTimeFormat("en-CA", BKK).format(d).split("-").map(Number);
  const time = new Intl.DateTimeFormat("en-GB", { ...BKK, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return y ? `${day} ${THAI_MONTH[m - 1]} ${time}` : "";
}
const dayOf = (iso) => { const [, m, d] = iso.split("-").map(Number); return `${d} ${THAI_MONTH[m - 1]}`; };
const baht = (n) => `฿${Number(n).toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : 2 })}`;
const signedBaht = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${baht(Math.abs(n))}`;
const shortBaht = (n) => (n >= 1000 ? `฿${fmtNum(n / 1000, n >= 10_000 ? 0 : 1)}k` : baht(n));

const ICON = { pause: PauseCircle, decrease: TrendingDown, increase: TrendingUp, move: ArrowLeftRight, keep: Minus, learning: Hourglass, wait: Hourglass };
const ACTION_ORDER = ["pause", "decrease", "increase", "move"];
const REST_ORDER = ["keep", "learning", "wait", "nobudget", "unsupported", "off"];
const ACTIONABLE = new Set(ACTION_ORDER);
const groupHint = (rules) => ({
  pause: "ต้นทุนสูงเกินไป ปิดใน Ads Manager", decrease: "ลดงบตามตัวเลขใหม่", increase: `ต้นทุนถูก เพิ่มงบทีละ ${Math.round(rules.increaseStep * 100)}%`,
  move: "เอาเงินจากตัวที่ลดหรือปิด มาใส่ตัวที่ถูก งบเดือนรวมเท่าเดิม", keep: "ยังไม่ต้องแก้งบ",
  learning: "Meta กำลังเรียนรู้ อย่าเพิ่งแตะงบ", wait: "ผลลัพธ์ยังน้อยเกินจะตัดสิน",
});
const CONFIDENCE = { high: "มั่นใจ", ok: "พอใช้", low: "ข้อมูลน้อย" };
const MEASURE = { better: "ดีขึ้น", worse: "แย่ลง", same: "พอๆ เดิม", pending: "รอข้อมูล" };
const ZONE_WORD = { increase: "ถูก", keep: "ปกติ", decrease: "แพง", pause: "แพงมาก" };

/* ติ๊ก "ทำใน Ads Manager แล้ว" — จำต่อวันในเครื่องนี้ (localStorage) · พรุ่งนี้ระบบเห็นงบใหม่จากรอบ sync เอง */
function useDoneToday(day) {
  const key = `op-done:${day}`;
  const [done, setDone] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(key) ?? "[]")); } catch { return new Set(); }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify([...done])); } catch { /* โหมดส่วนตัว/เต็ม = จำไม่ได้ ไม่เป็นไร */ } }, [key, done]);
  const toggle = (id) => setDone((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  return [done, toggle];
}

/* ---------- แผนที่แคมเปญ ---------- */
const BAND = [["pause", "ปิด"], ["decrease", "ลดงบ"], ["keep", "คงไว้"], ["increase", "เพิ่มงบ"]];
/* ตำแหน่งบนจอ: ไม่มีผลลัพธ์ = แถบบนสุด · ที่เหลือจำกัดไม่ให้ทับเส้นแถบบน/ขอบล่าง (ค่าจริงอยู่ใน tooltip/aria) */
const topOf = (p) => (p.noResult ? 3 : Math.min(Math.max(p.y, 9), 96));
function CampaignMap({ map, moves, rules, hot, setHot, onOpen }) {
  const [pause, decrease, avg, increase] = map.lines;
  const byKey = new Map(map.points.map((p) => [p.key, p]));
  const links = moveLinks(map, moves).map((l) => ({ ...l, y1: topOf(byKey.get(l.from)), y2: topOf(byKey.get(l.to)) }));
  const edges = [[6, pause.y], [pause.y, decrease.y], [decrease.y, increase.y], [increase.y, 100]];
  const limit = { pause: `≥ ${fmtNum(rules.pauseAbove, 1)} เท่า`, decrease: `≥ ${fmtNum(rules.decreaseAbove, 1)} เท่า`, keep: "ใกล้เฉลี่ย", increase: `≤ ${fmtNum(rules.increaseBelow, 1)} เท่า` };
  const tip = map.points.find((p) => p.key === hot);
  return <section className="op-map" aria-labelledby="op-map-h">
    <header className="op-map-head">
      <h3 id="op-map-h">แผนที่แคมเปญ</h3>
      <p>จุดละ 1 แคมเปญ ยิ่งสูงยิ่งแพงเมื่อเทียบกับเฉลี่ยของแบรนด์ตัวเอง ยิ่งไปขวายิ่งใช้เงินมาก จุดใหญ่คืองบต่อวันสูง</p>
    </header>
    <div className="op-map-frame">
      <ol className="op-map-zones" aria-label="เขตตัดสินตามต้นทุนต่อผลลัพธ์">
        <li className="op-zone op-zone--none" style={{ top: 0, height: "6%" }}><b>ยังไม่มีผลลัพธ์</b></li>
        {BAND.map(([zone, word], i) => <li key={zone} className={`op-zone op-zone--${zone}`} style={{ top: `${edges[i][0]}%`, height: `${edges[i][1] - edges[i][0]}%` }}>
          <b>{word}</b><small>{limit[zone]}</small></li>)}
      </ol>
      <div className="op-map-plot" onMouseLeave={() => setHot(null)}>
        {BAND.map(([zone], i) => <i key={zone} className={`op-band op-band--${zone}`} style={{ top: `${edges[i][0]}%`, height: `${edges[i][1] - edges[i][0]}%` }} aria-hidden="true" />)}
        <i className="op-avg" style={{ top: `${avg.y}%` }} aria-hidden="true"><span>เฉลี่ยแบรนด์</span></i>
        {map.xTicks.map((t) => <i key={t.value} className="op-xgrid" style={{ left: `${t.x}%` }} aria-hidden="true" />)}
        {links.length > 0 && <svg className="op-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {links.map((l) => <path key={`${l.from}-${l.to}`} d={`M ${l.x1} ${l.y1} Q ${(l.x1 + l.x2) / 2} ${Math.min(l.y1, l.y2) - 6} ${l.x2} ${l.y2}`} />)}
        </svg>}
        {links.map((l) => <span key={`${l.from}-${l.to}-amt`} className="op-link-amt" style={{ left: `${(l.x1 + l.x2) / 2}%`, top: `${(l.y1 + l.y2) / 2 - 3}%` }} aria-hidden="true">ย้าย {baht(l.amount)}/วัน</span>)}
        {map.points.map((p) => {
          const act = ACTIONABLE.has(p.action);
          return <button key={p.key} type="button" className={`op-dot op-dot--${p.action} ${act ? "is-act" : ""} ${hot === p.key ? "is-hot" : ""}`}
            style={{ left: `${p.x}%`, top: `${topOf(p)}%`, width: p.size, height: p.size }}
            aria-label={`${p.name} ${p.brand ?? ""}: ${OPTIMIZE_LABEL[p.action] ?? p.action} ${p.noResult ? "ยังไม่มีผลลัพธ์" : p.ratio != null ? `ต้นทุน ${fmtNum(p.ratio, 2)} เท่าของเฉลี่ยแบรนด์` : ""}`}
            onMouseEnter={() => setHot(p.key)} onFocus={() => setHot(p.key)} onBlur={() => setHot(null)} onClick={() => onOpen(p.key)}>
            {act && <span className={`op-dot-label ${p.x > 66 ? "is-left" : ""}`} aria-hidden="true"><span>{p.name}</span>{p.delta != null && <b>{signedBaht(p.delta)}</b>}</span>}
          </button>;
        })}
        {tip && <div className={`op-tip ${tip.x > 60 ? "is-left" : ""} ${tip.y > 70 ? "is-up" : ""}`} style={{ left: `${tip.x}%`, top: `${topOf(tip)}%` }} aria-hidden="true">
          <b>{tip.name}</b><span>{tip.brand}</span>
          <span className={`op-tip-verdict op-tip-verdict--${tip.action}`}>{OPTIMIZE_LABEL[tip.action] ?? tip.action}</span>
          <span>{tip.noResult ? "ยังไม่มีผลลัพธ์" : tip.ratio != null ? `ต้นทุน ${fmtNum(tip.ratio, 2)} เท่าของเฉลี่ย` : "ยังเทียบเฉลี่ยไม่ได้"}</span>
          {tip.delta != null && <span>งบ {signedBaht(tip.delta)}/วัน</span>}
        </div>}
      </div>
      <div className="op-map-x" aria-hidden="true">
        {map.xTicks.map((t) => <span key={t.value} style={{ left: `${t.x}%` }}>{shortBaht(t.value)}</span>)}
        <em>ค่าแอด 7 วัน</em>
      </div>
    </div>
  </section>;
}

/* ---------- ต้องทำวันนี้: จำนวน · สะพานงบ · ความคืบหน้า ---------- */
const BRIDGE_WORD = { pause: "ปิด", decrease: "ลด", increase: "เพิ่ม", move: "ย้ายงบ" };
function Bridge({ b }) {
  const cuts = b.parts.filter((p) => p.delta < 0), adds = b.parts.filter((p) => p.delta > 0);
  const kept = b.now + cuts.reduce((n, p) => n + p.delta, 0);
  /* แถบล่าง = คงไว้ + ส่วนเพิ่ม (สีเต็ม = งบหลังทำตาม) + ส่วนที่ตัด (ลายขีด) → ยาวสุด = ตอนนี้ + ส่วนเพิ่ม */
  const scale = Math.max(b.now + adds.reduce((n, p) => n + p.delta, 0), 1);
  const pct = (n) => `${(Math.abs(n) / scale) * 100}%`;
  return <div className="op-bridge">
    <div className="op-bridge-rows" aria-hidden="true">
      <span className="op-bridge-label">ตอนนี้</span><span className="op-bridge-val">{baht(b.now)}</span>
      <span className="op-bridge-track"><i className="op-seg op-seg--base" style={{ width: pct(b.now) }} /></span>
      <span className="op-bridge-label">หลังทำตาม</span><span className="op-bridge-val op-bridge-val--after">{baht(b.after)}</span>
      <span className="op-bridge-track">
        <i className="op-seg op-seg--base" style={{ width: pct(kept) }} />
        {adds.map((p) => <i key={p.action} className={`op-seg op-seg--add op-seg--${p.action}`} style={{ width: pct(p.delta) }} />)}
        {cuts.map((p) => <i key={p.action} className={`op-seg op-seg--cut op-seg--${p.action}`} style={{ width: pct(p.delta) }} />)}
      </span>
    </div>
    <p className="op-sr">งบรวมต่อวันตอนนี้ {baht(b.now)} หลังทำตามทั้งหมด {baht(b.after)}</p>
    <ul className="op-bridge-legend" aria-label="ส่วนต่างงบแยกตามคำตัดสิน">
      {b.parts.map((p) => <li key={p.action} className={`op-leg op-leg--${p.action}`}><span>{BRIDGE_WORD[p.action]} {p.count}</span><b>{signedBaht(p.delta)}/วัน</b></li>)}
    </ul>
  </div>;
}

/* ---------- แถว ---------- */
function BudgetSlip({ d }) {
  if (d.budgetNow == null) return <span className="op-slip op-slip--none">—</span>;
  const changed = d.budgetNext != null && d.budgetNext !== d.budgetNow;
  return <span className={`op-slip ${changed ? "is-changed" : ""}`}>
    {changed ? <><s aria-label={`งบตอนนี้ ${baht(d.budgetNow)}`}>{baht(d.budgetNow)}</s>
      <b aria-label={`งบใหม่ ${baht(d.budgetNext)} ต่อวัน`}>{baht(d.budgetNext)}</b><small>{signedBaht(d.budgetNext - d.budgetNow)}/วัน</small></>
      : <><b>{baht(d.budgetNow)}</b><small>/วัน</small></>}
  </span>;
}

/* จุด 7 วัน: แต่ละวันเป็นสีของเขตที่ต้นทุนวันนั้นตก (ภาษาเดียวกับแผนที่) · คำบอกทิศอยู่ข้างจุด ไม่ใช้สีอย่างเดียว */
function Days({ r, rules }) {
  const days = dayZones(r.trend, r.brandCpl, rules);
  if (!days.length) return <span className="op-days op-days--none" role="img" aria-label="7 วันล่าสุด: ไม่มีข้อมูล">—</span>;
  const count = (z) => days.filter((d) => d.zone === z).length;
  const ch = r.trend?.change;
  const word = ch == null ? "" : Math.abs(ch) < 0.1 ? "ทรงตัว" : `${ch > 0 ? "แพงขึ้น" : "ถูกลง"} ${Math.round(Math.abs(ch) * 100)}%`;
  const summary = [...Object.entries(ZONE_WORD).map(([z, w]) => [w, count(z)]), ["ไม่มีผลลัพธ์", days.filter((d) => !d.zone).length]].filter(([, n]) => n).map(([w, n]) => `${w} ${n} วัน`).join(" ");
  return <span className={`op-days ${ch != null && Math.abs(ch) >= 0.1 ? (ch > 0 ? "is-up" : "is-down") : ""}`} role="img" aria-label={`7 วันล่าสุด: ${summary}${word ? `, ${word}` : ""}`}>
    <span className="op-days-dots" aria-hidden="true">{days.map((d) => <i key={d.day} className={`op-day op-day--${d.zone ?? "none"}`} title={`${dayOf(d.day)} ${d.cpl != null ? `${baht(d.cpl)}/ผลลัพธ์` : "ไม่มีผลลัพธ์"}`} />)}</span>
    {word && <small aria-hidden="true">{word}</small>}
  </span>;
}

function Row({ r, rules, onOpen, hideNoBudgetWhy, done, onToggle, hot, setHot }) {
  const d = r.decision;
  const Icon = ICON[d.action];
  const url = adsManagerUrl({ accountId: r.accountId, campaignId: r.campaignId });
  const why = d.action === "nobudget" && hideNoBudgetWhy ? null : d.why[0];
  const actionable = ACTIONABLE.has(d.action);
  return <article className={`op-row op-row--${d.action} ${actionable ? "" : "op-row--quiet"} ${hot === r.key ? "is-hot" : ""}`} data-action={d.action} data-done={actionable && done ? "true" : undefined}
    onClick={() => onOpen(r.key)} onMouseEnter={() => setHot(r.key)} onMouseLeave={() => setHot(null)}>
    {actionable ? <label className="op-done" title="ติ๊กกันลืม จำเฉพาะเครื่องนี้ ระบบเห็นงบใหม่เองในรอบ sync พรุ่งนี้" onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" checked={done} onChange={() => onToggle(r.campaignId)} aria-label={`ทำใน Ads Manager แล้ว: ${r.name}`} />
      <span aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
    </label> : <span className="op-done op-done--none" aria-hidden="true" />}
    <span className={`op-verdict op-verdict--${d.action}`}>{Icon && <Icon size={actionable ? 18 : 15} aria-hidden="true" />}{d.label}</span>
    <div className="op-main">
      <p className="op-name"><b>{r.name}</b><span>{r.brand}</span></p>
      {why && <p className="op-why">{why}</p>}
      {actionable && d.why.length > 1 && <p className="op-why op-why--more">{d.why.slice(1).join(" ")}</p>}
      {d.note && <p className="op-note">{d.note}</p>}
      {(d.moveFrom || d.moveTo) && <p className="op-note op-note--move">
        {d.moveFrom ? `รับ ${d.moveFrom.map((m) => `${baht(m.amount)} จาก ${m.name}`).join(", ")}` : `ย้าย ${d.moveTo.map((m) => `${baht(m.amount)} ไป ${m.name}`).join(", ")}`}</p>}
      {actionable && <p className="op-meta">
        {d.budgetNow != null && <span className={`op-conf op-conf--${d.confidence}`}>{CONFIDENCE[d.confidence]} จาก {fmtNum(r.leads ?? 0, 0)} ผลลัพธ์</span>}
        {r.stale?.days >= 2 && <span className="op-stale">แนะนำมา {r.stale.days} วันแล้ว{r.stale.wasted ? ` ใช้ไปอีก ${baht(r.stale.wasted)}` : ""}</span>}
      </p>}
    </div>
    <Days r={r} rules={rules} />
    <BudgetSlip d={d} />
    <div className="op-actions" onClick={(e) => e.stopPropagation()}>
      {url && <a className="op-am" href={url} target="_blank" rel="noopener noreferrer" aria-label={`เปิด ${r.name} ใน Ads Manager`} title="เปิดใน Ads Manager"><ExternalLink size={15} aria-hidden="true" /></a>}
      <button type="button" className="op-open" aria-haspopup="dialog" aria-label={`ดูรายละเอียด ${r.name}`} onClick={() => onOpen(r.key)}>รายละเอียด</button>
    </div>
  </article>;
}

/* หัวกลุ่มบอกเงิน: ปิด/ลด = คืนกี่บาทต่อวัน · เพิ่ม/ย้าย = เติมกี่บาทต่อวัน */
function groupMoney(list) {
  const delta = list.reduce((n, r) => n + (r.decision.budgetNow != null && r.decision.budgetNext != null ? r.decision.budgetNext - r.decision.budgetNow : 0), 0);
  if (Math.abs(delta) < 1) return null;
  return delta < 0 ? `คืน ${baht(-delta)}/วัน` : `เติม ${baht(delta)}/วัน`;
}

/* ---------- ชิ้นงาน: tile ภาพใหญ่ · ไม่มีภาพ = ไอคอนรูปแบบบนพื้นสีของกลุ่ม (ชื่ออยู่ใต้ภาพแล้ว ไม่ซ้ำ) ---------- */
const FORMAT_ICON = { video: Film, image: ImageIcon, unknown: Shapes };
function Thumb({ item }) {
  const view = mediaView(item.asset);
  const src = view.items[0]?.src ?? null;
  const [broken, setBroken] = useState(false);
  const format = creativeFormatOf(item.row ?? item);
  const video = view.kind === "video" || format === "video";
  return <span className={`op-thumb ${src && !broken ? "" : "op-thumb--type"}`} aria-hidden="true">
    {src && !broken ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
      : (() => { const Icon = FORMAT_ICON[format] ?? Shapes; return <Icon size={30} strokeWidth={1.5} />; })()}
    {video && src && !broken && <i className="op-thumb-play"><Play size={11} /></i>}
  </span>;
}
const CR_GROUPS = [
  ["good", "ดี", ThumbsUp, "ทำแนวนี้เพิ่ม หรือใช้เป็นต้นแบบชิ้นใหม่", "ยังไม่มีชิ้นที่ถูกกว่าเฉลี่ยแบรนด์ชัดๆ"],
  ["watch", "ต้องจับตา", Eye, "คนเริ่มเห็นซ้ำ หรือแพงแต่ยังขายได้ เตรียมชิ้นใหม่ไว้แทน", "ยังไม่มีชิ้นที่เริ่มล้า"],
  ["bad", "แย่", ThumbsDown, "แพงเกินเกณฑ์ ปิดชิ้นนี้ใน Ads Manager หรือทำชิ้นใหม่แทน", "ไม่มีชิ้นที่แพงเกินเกณฑ์"],
];
function CreativeItem({ item, kind, onOpen }) {
  const big = kind === "watch" && item.frequency != null ? [fmtNum(item.frequency, 2), "ครั้งที่คนเดิมเห็นซ้ำ"]
    : item.cpl != null ? [baht(item.cpl), `ต่อผลลัพธ์ จาก ${fmtNum(item.leads ?? 0, 0)}`] : [baht(item.spend), "ใช้ไป ยังไม่มีผลลัพธ์"];
  return <li><button type="button" className="op-cr" onClick={() => onOpen(item.campaignKey)} aria-label={`${item.creative} ในแคมเปญ ${item.campaign} ดูรายละเอียดแคมเปญ`}>
    <Thumb item={item} />
    <span className="op-cr-body">
      <span className="op-cr-metric"><b>{big[0]}</b><small>{big[1]}</small></span>
      <b className="op-cr-name">{item.creative}</b>
      <span className="op-cr-where">{item.campaign}</span>
      <span className="op-cr-where">{item.brand}</span>
      {item.why && <span className="op-cr-why">{item.why}</span>}
      {item.insight && <span className="op-cr-insight">{item.insight}</span>}
    </span>
  </button></li>;
}
function CreativeVerdicts({ v, onOpen, winners, refresh }) {
  const total = v.counts.good + v.counts.watch + v.counts.bad;
  return <section className="op-creatives" aria-labelledby="op-cr-h">
    <header className="op-sec-head"><div><h2 id="op-cr-h">ชิ้นงาน</h2><p>เกณฑ์เดียวกับหน้า Creative แต่ดูแยกต่อแคมเปญ 7 วันล่าสุด ชิ้นเดียวกันในแคมเปญอื่นอาจผลต่างกัน กดเพื่อดูแคมเปญ</p></div>
      <Link to="/mkt/creatives" className="op-sec-link">ดูทุกชิ้นในหน้า Creative</Link></header>
    <div className="op-cr-facts">
      <section aria-labelledby="op-win-h"><h3 id="op-win-h">รูปแบบที่ได้ผลกว่า</h3>
        {winners.length ? winners.map(({ brandId, brand, win }) => <p key={brandId}><b>{brand}: {FORMAT_LABELS[win.winner] ?? win.winner}</b> ถูกกว่า {fmtNum(win.ratio, 1)} เท่า
          <small>วิดีโอ {baht(win.video)} ภาพ {baht(win.image)} ต่อผลลัพธ์</small></p>)
          : <p className="op-muted">ยังตัดสินไม่ได้ ต้องมีผลลัพธ์อย่างน้อย 30 ทั้งวิดีโอและภาพ และต่างกัน 1.5 เท่าขึ้นไป</p>}
      </section>
      <section className="op-refresh" aria-labelledby="op-ref-h"><h3 id="op-ref-h">ต้องเตรียมชิ้นใหม่</h3>
        {refresh.length ? <ul>{refresh.map((x) => <li key={x.campaignId}><b>{x.name}</b><span>คนเห็นซ้ำเฉลี่ย {fmtNum(x.frequency, 2)} ครั้งใน 7 วัน</span></li>)}</ul>
          : <p className="op-muted">ยังไม่มีแคมเปญที่คนเห็นซ้ำจนใกล้เบื่อ</p>}
      </section>
    </div>
    {total === 0 ? <p className="op-muted">ยังไม่มีชิ้นงานที่ตัดสินได้ ต้องรันครบ 3 วันและมีผลลัพธ์อย่างน้อย 5</p> :
    <div className="op-cr-cols">{CR_GROUPS.map(([k, label, Icon, hint, empty]) => <section key={k} className={`op-cr-col op-cr-col--${k}`} aria-label={`ชิ้นงาน${label}`}>
      <h3><span><Icon size={16} aria-hidden="true" />{label}</span><small>{v.counts[k]} ชิ้น</small></h3>
      <p className="op-cr-hint">{hint}</p>
      {v[k].length ? <ul>{v[k].map((item) => <CreativeItem key={item.key} item={item} kind={k} onOpen={onOpen} />)}</ul> : <p className="op-muted">{empty}</p>}
      {v.counts[k] > v[k].length && <Link className="op-cr-more" to="/mkt/creatives">อีก {v.counts[k] - v[k].length} ชิ้นในหน้า Creative</Link>}
    </section>)}</div>}
  </section>;
}

/* แผนงบเดือน: แถบเทียบ "ตั้งรวมอยู่" กับ "ใช้ได้ต่อวัน" — เห็นทันทีว่าเกินหรือเหลือ */
function PlanBar({ brand, plan }) {
  const max = Math.max(plan.perDay, plan.setNow, 1);
  const over = plan.setNow > plan.perDay;
  return <li className={`op-plan ${over ? "is-over" : ""}`}>
    <span className="op-plan-brand">{brand}</span>
    <span className="op-plan-bar" aria-hidden="true"><i style={{ width: `${(plan.setNow / max) * 100}%` }} /><b style={{ left: `${(plan.perDay / max) * 100}%` }} /></span>
    <span className="op-plan-nums">ตั้งอยู่ <b>{baht(plan.setNow)}</b> ใช้ได้ <b>{baht(plan.perDay)}</b>/วัน
      <small>{Math.abs(plan.gap) < 1 ? "พอดีแผน" : plan.gap > 0 ? `เพิ่มได้อีก ${baht(plan.gap)}/วัน` : `เกินแผน ${baht(-plan.gap)}/วัน`}</small></span>
  </li>;
}

function Drawer({ row, onClose, canPreview }) {
  const ref = useRef(null), closeRef = useRef(null);
  useDialogFocus(true, ref, onClose, closeRef);
  return <>
    <button type="button" className="cp-drawer-backdrop" tabIndex={-1} aria-hidden="true" onClick={onClose} />
    <aside ref={ref} className="cp-drawer" role="dialog" aria-modal="true" aria-label={`รายละเอียด ${row.name}`}>
      <header className="cd-head"><div className="cd-head-text"><span>{[row.brand, row.platform].filter(Boolean).join(" · ")}</span><h2>{row.name}</h2></div>
        <button ref={closeRef} type="button" className="cv-close" aria-label="ปิดรายละเอียด" onClick={onClose}><X size={16} /></button></header>
      <div className="cp-drawer-content"><CampaignDetail row={{ ...row, decision: row.detailDecision }} compareLabel="ช่วงก่อนหน้า" canPreview={canPreview} /></div>
    </aside>
  </>;
}

export function OptimizeView() {
  const { data, inBrandScope, brandFilter } = useApp();
  const todayLocal = isoDay(new Date());
  const [filters] = useReportFilters();
  const ads = useAdsData({ needFrom: optimizeNeedFrom(todayLocal), media: true });
  const [openKey, setOpenKey] = useState(null);
  const [hot, setHot] = useState(null);
  const [done, toggleDone] = useDoneToday(todayLocal);
  const rules = useMemo(() => normalizeOptimizeRules(data.settings?.ads_control?.optimizeRules), [data.settings?.ads_control?.optimizeRules]);
  const v = useMemo(() => buildOptimizeModel({ data, ads, inBrandScope, brandFilter, brand: filters.brand ?? "all", todayLocal, rules }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, ads.cards, ads.source, ads.metaBudgets, ads.budgetsAt, ads.budgetsFailed, ads.salesGoals, ads.pilot?.status, ads.pilot?.summary?.lastSuccessAt, inBrandScope, brandFilter, filters.brand, todayLocal, rules]);
  const map = useMemo(() => campaignMap(v.rows, rules), [v.rows, rules]);
  const open = v.rows.find((r) => r.key === openKey) ?? null;
  const hint = groupHint(rules);
  const groupsOf = (order) => order.map((a) => [a, v.rows.filter((r) => r.decision.action === a)]).filter(([, list]) => list.length);
  const todo = v.rows.filter((r) => ACTIONABLE.has(r.decision.action));
  const doneCount = todo.filter((r) => done.has(r.campaignId)).length;
  const budgetDelta = v.bridge ? v.bridge.after - v.bridge.now : 0;
  const rowProps = { rules, onOpen: setOpenKey, hideNoBudgetWhy: v.noBudgets, onToggle: toggleDone, hot, setHot };

  return <main className="aw op">
    <section className="aw-toolbar aw-toolbar--bare" aria-label="หัวหน้า Optimize แอด">
      <header className="aw-header"><div className="aw-title"><h1>Optimize แอด</h1></div>
        <p className="op-stamps">
          {!v.real && <span className="op-budget-at">งบจำลองจากค่าแอด (โหมดตัวอย่าง)</span>}
          {v.real && v.budgetsAt && <span className={`op-budget-at ${v.budgetsStale ? "is-stale" : ""}`}>งบ ณ {stampOf(v.budgetsAt)}{v.budgetsStale && " — ยังไม่ได้ดึงงบของวันนี้"}</span>}
          {v.dataThrough && <span>ค่าแอดถึง {dayOf(v.dataThrough)} ตัดสินจาก 7 วันล่าสุด</span>}
        </p>
      </header>
      <AdsSourceNotice ads={ads} />
    </section>

    {v.loadError ? <div className="cp-empty cp-load-failed" role="alert"><b>โหลดตัวเลขไม่สำเร็จ{adsErrorText(ads.pilot?.error, null) ? ` · ${adsErrorText(ads.pilot?.error, null)}` : ""}</b><span>ยังตัดสินแคมเปญไม่ได้ ไม่ได้แปลว่าไม่มีอะไรต้องทำ</span><button type="button" onClick={() => ads.reload?.()}>ลองใหม่</button></div>
    : v.loading ? <div className="cp-empty" role="status"><b>กำลังโหลดค่าแอดและงบแคมเปญ…</b></div> : <>

    {v.budgetsFailed && <p className="op-banner op-banner--bad" role="alert">โหลดงบแคมเปญไม่สำเร็จ ค่าแอดยังดูได้ แต่ยังบอกงบใหม่ไม่ได้ ลองโหลดหน้าใหม่</p>}
    {v.noBudgets && !v.budgetsFailed && <p className="op-banner">ยังไม่มีงบจาก Meta — ดึงในรอบ sync ถัดไป</p>}

    <section className="op-today" aria-labelledby="op-today-h">
      <header className="op-today-head">
        <div className="op-today-say">
          <h2 id="op-today-h">{todo.length ? `วันนี้ต้องแก้ ${todo.length} แคมเปญ` : !v.scopeEmpty && !v.noBudgets ? "วันนี้ยังไม่มีแคมเปญที่ต้องแก้งบ" : "วันนี้ยังตัดสินไม่ได้"}</h2>
          {todo.length > 0 && <p>{budgetDelta !== 0 ? <>ถ้าทำครบ งบรวมต่อวัน <b>{signedBaht(budgetDelta)}/วัน</b></> : "ถ้าทำครบ งบรวมต่อวันเท่าเดิม"} ไปแก้ใน Ads Manager แล้วติ๊กไว้กันลืม</p>}
        </div>
        {todo.length > 0 && <div className="op-progress">
          <span>ทำแล้ว {doneCount}/{todo.length}</span>
          <span className="op-progress-steps" aria-hidden="true">{todo.map((r) => <i key={r.key} className={done.has(r.campaignId) ? "is-done" : ""} />)}</span>
        </div>}
      </header>
      <div className="op-hero">
        {map ? <CampaignMap map={map} moves={v.moves} rules={rules} hot={hot} setHot={setHot} onOpen={setOpenKey} />
          : <section className="op-map op-map--empty"><h3>แผนที่แคมเปญ</h3><p className="op-muted">ยังไม่มีแคมเปญ Meta ที่มีค่าแอดใน 7 วันล่าสุด</p></section>}
        <div className="op-ledger">
          {v.bridge ? <section aria-labelledby="op-bridge-h"><h3 id="op-bridge-h">งบต่อวัน</h3><Bridge b={v.bridge} /></section>
            : <p className="op-muted">ยังไม่มีงบที่ต้องเปลี่ยน</p>}
          {v.projection && <p className="op-line">ถ้าทำตามทั้งหมด ผลลัพธ์ต่อวัน<b>{resultsChangeText(v.projection.resultsPerDay)}</b>
            {v.projection.costPerResult[0] != null && v.projection.costPerResult[1] != null && <> ต้นทุนเฉลี่ย <b>{baht(v.projection.costPerResult[0])} → {baht(v.projection.costPerResult[1])}</b></>}
            <small>ประมาณจาก 7 วันล่าสุด เพิ่มงบแล้วต้นทุนมักขึ้น</small></p>}
          {v.moves.length > 0 && <ul className="op-moves" aria-label="ย้ายงบ">
            {v.moves.map((m) => <li key={`${m.campaignId}-${m.toId}`}><ArrowLeftRight size={16} aria-hidden="true" /><span>ย้าย <b>{baht(m.amount)}/วัน</b> จาก {m.name} ไป {m.toName}</span></li>)}
          </ul>}
        </div>
      </div>
    </section>

    {v.plans.length > 0 && <section className="op-plans" aria-labelledby="op-plans-h"><h2 id="op-plans-h">แผนงบเดือน Meta <small>เหลือ {v.plans[0].plan.daysLeft} วัน รวมวันนี้</small></h2>
      <p className="op-plans-key"><span><i aria-hidden="true" />ตั้งรวมอยู่</span><span className="op-plans-key--line"><i aria-hidden="true" />ใช้ได้ต่อวันตามแผน</span></p>
      <ul>{v.plans.map(({ brandId, brand, plan }) => <PlanBar key={brandId} brand={brand} plan={plan} />)}</ul></section>}

    <section className="op-list" aria-label="คำแนะนำรายแคมเปญ">
      {v.scopeEmpty ? <div className="cp-empty"><b>ยังไม่มีแคมเปญ Meta ใน 7 วันล่าสุด</b><span>หน้านี้ตัดสินเฉพาะแคมเปญ Meta ที่มีค่าแอด เลือกแบรนด์อื่นจากเมนู</span></div>
        : <>
          {todo.length > 0 && <div className="op-block">
            <h2 className="op-block-h">คำสั่งวันนี้</h2>
            <div className="op-cols" aria-hidden="true"><span /><span /><span /><span>7 วันล่าสุด</span><span>งบต่อวัน</span><span /></div>
            {groupsOf(ACTION_ORDER).map(([action, list]) => { const money = groupMoney(list); return <div key={action} className={`op-group op-group--${action}`}>
              <h3><span>{OPTIMIZE_LABEL[action]} {list.length}</span>{money && <b className="op-group-money">{money}</b>}{hint[action] && <small>{hint[action]}</small>}</h3>
              {list.map((r) => <Row key={r.key} r={r} {...rowProps} done={done.has(r.campaignId)} />)}
            </div>; })}
          </div>}
          {groupsOf(REST_ORDER).length > 0 && <div className="op-block op-block--rest">
            <h2 className="op-block-h">ไม่ต้องแก้ตอนนี้</h2>
            {groupsOf(REST_ORDER).map(([action, list]) => <div key={action} className={`op-group op-group--${action}`}>
              <h3><span>{OPTIMIZE_LABEL[action]} {list.length}</span>{hint[action] && <small>{hint[action]}</small>}</h3>
              {list.map((r) => <Row key={r.key} r={r} {...rowProps} done={false} />)}
            </div>)}
          </div>}
        </>}
      <p className="op-foot">เว็บนี้อ่านงบอย่างเดียว ไม่เปลี่ยนอะไรใน Meta กดไอคอนลิงก์เพื่อไปแก้ใน Ads Manager ติ๊ก "ทำแล้ว" จำเฉพาะเครื่องนี้</p>
    </section>

    <CreativeVerdicts v={v.creatives} onOpen={setOpenKey} winners={v.winners} refresh={v.refresh} />

    <section className="op-history" aria-labelledby="op-his-h"><h2 id="op-his-h">ที่ปรับไปแล้ว</h2>
      {v.events.length ? <table><thead><tr><th scope="col">วันที่เห็น</th><th scope="col">แคมเปญ</th><th scope="col">เปลี่ยน</th><th scope="col">ผล 3 วัน</th><th scope="col">ผล 7 วัน</th></tr></thead>
        <tbody>{v.events.map((e) => <tr key={`${e.campaignId}-${e.at}-${e.kind}`}>
          <td>{dayOf(e.day)}</td><td>{e.name}</td>
          <td>{e.kind === "budget" ? `งบ ${e.from == null ? "—" : baht(e.from)} → ${e.to == null ? "—" : baht(e.to)}` : `สถานะ ${e.from ?? "—"} → ${e.to ?? "—"}`}</td>
          {[e.after3, e.after7].map((m, i) => <td key={i} className={`op-m op-m--${m.status}`}>{MEASURE[m.status]}{m.before != null && m.after != null && <small> {baht(m.before)} → {baht(m.after)}</small>}</td>)}
        </tr>)}</tbody></table>
        : <p className="op-muted">ยังไม่เห็นการปรับงบหรือเปิด/ปิดแคมเปญ ระบบจับได้จากงบที่ดึงทุกเช้า</p>}
    </section>
    </>}
    {open && <Drawer row={open} onClose={() => setOpenKey(null)} canPreview={ads.canPreview} />}
  </main>;
}
