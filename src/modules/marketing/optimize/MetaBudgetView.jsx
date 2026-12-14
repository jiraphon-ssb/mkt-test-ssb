/* OptimizeView — หน้า "Optimize แอด": บอกว่าแคมเปญ Meta ไหนควรปิด ลด เพิ่ม หรือย้ายงบ วันนี้ (สเปก 2026-12-11 ads-optimize)
   รื้อหน้าตา 12 ธ.ค. (สเปก 2026-12-12 optimize-queue · อาร์ต "เอาแบบนี้เลย"): ให้เข้าชุดหน้าแคมเปญ
     หัวหน้า → แถบสรุป 4 ช่อง → แผนที่แคมเปญ (เงียบลง สีเฉพาะจุดที่ต้องทำ) → แท็บ
     แท็บต้องทำ/ไม่ต้องแก้ = คิว: รายการซ้าย · รายละเอียดขวา · "ทำใน Ads Manager แล้ว · ถัดไป"
   เว็บอ่านอย่างเดียว (ads_read): ไม่มีปุ่มที่เปลี่ยนงบ — ทีมไปกดเองใน Ads Manager · "ทำแล้ว" จำเฉพาะเครื่องนี้ */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Eye, SlidersHorizontal, ThumbsDown, ThumbsUp } from "lucide-react";
import { Link } from "react-router-dom";
import { useApp } from "../useMkt.jsx";
import { isoDay } from "../adsScope.js";
import { useAdsData } from "../ads/useAdsData.js";
import { AdsSourceNotice } from "../ads/AdsSourceControl.jsx";
import { adsErrorText } from "../ads/adsSyncMessages.js";
import { useReportFilters } from "../ui/useReportFilters.js";
import { useMediaQuery } from "../ui/useMediaQuery.js";
import { fmtNum } from "../dash/charts/theme.js";
import { FORMAT_LABELS } from "../creatives/creativeLibrary.js";
import { ACTIONABLE, OptimizeDetail } from "./OptimizeDetail.jsx";
import { OPTIMIZE_LABEL } from "../ads/glossary.js";
import { campaignMap, moveLinks, resultsChangeText } from "./optimizeExtras.js";
import { normalizeOptimizeRules } from "./optimizeRules.js";
import { buildOptimizeModel, optimizeNeedFrom } from "./optimizePageModel.js";
import { THAI_MONTH, baht, dayOf, signedBaht } from "./optimizeFormat.js";
import { Thumb } from "./optimizeUi.jsx";
import "../ads/adsWorkspace.css";
import "../campaigns/campaigns.css";
import "./optimize.css";

const BKK = { timeZone: "Asia/Bangkok" };
/** "11 ธ.ค. 08:12" ตามเวลาไทย */
function stampOf(iso) {
  const d = new Date(iso);
  const [y, m, day] = new Intl.DateTimeFormat("en-CA", BKK).format(d).split("-").map(Number);
  const time = new Intl.DateTimeFormat("en-GB", { ...BKK, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return y ? `${day} ${THAI_MONTH[m - 1]} ${time}` : "";
}
const shortBaht = (n) => (n >= 1000 ? `฿${fmtNum(n / 1000, n >= 10_000 ? 0 : 1)}k` : baht(n));

const ACTION_ORDER = ["pause", "decrease", "increase", "move"];
const REST_ORDER = ["keep", "learning", "wait", "nobudget", "unsupported", "off"];
/* คำใต้หัวกลุ่มเหลือเฉพาะกลุ่มที่ชื่อยังไม่บอกเอง */
const HINT = { learning: "อย่าเพิ่งแตะงบ", wait: "แชทยังน้อย" };
const MEASURE = { better: "ดีขึ้น", worse: "แย่ลง", same: "พอๆ เดิม", pending: "รอข้อมูล" };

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
      <div><h2 id="op-map-h">แผนที่แคมเปญ</h2><p>ต้นทุนต่อแชทเทียบเฉลี่ยแบรนด์ × ค่าแอด 7 วัน · {map.points.length} แคมเปญ</p></div>
      <ul className="op-legend" aria-label="สีของจุด">
        {[["pause", "ปิด"], ["decrease", "ลดงบ"], ["move", "ย้ายงบ"], ["increase", "เพิ่มงบ"], ["keep", "ไม่ต้องแก้"]].map(([k, w]) => <li key={k} className={`op-legend--${k}`}><i aria-hidden="true" />{w}</li>)}
      </ul>
    </header>
    <div className="op-map-frame">
      <ol className="op-map-zones" aria-label="เขตตัดสินตามต้นทุนต่อแชท">
        <li className="op-zone op-zone--none" style={{ top: 0, height: "6%" }}><b>ยังไม่มีแชท</b></li>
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
            aria-label={`${p.name} ${p.brand ?? ""}: ${OPTIMIZE_LABEL[p.action] ?? p.action} ${p.noResult ? "ยังไม่มีแชท" : p.ratio != null ? `ต้นทุน ${fmtNum(p.ratio, 2)} เท่าของเฉลี่ยแบรนด์` : ""}`}
            onMouseEnter={() => setHot(p.key)} onFocus={() => setHot(p.key)} onBlur={() => setHot(null)} onClick={() => onOpen(p.key)}>
            {act && <span className={`op-dot-label ${p.x > 66 ? "is-left" : ""}`} aria-hidden="true"><span>{p.name}</span>{p.delta != null && <b>{signedBaht(p.delta)}</b>}</span>}
          </button>;
        })}
        {tip && <div className={`op-tip ${tip.x > 60 ? "is-left" : ""} ${tip.y > 70 ? "is-up" : ""}`} style={{ left: `${tip.x}%`, top: `${topOf(tip)}%` }} aria-hidden="true">
          <b>{tip.name}</b><span>{tip.brand}</span>
          <span className={`op-tip-verdict op-tip-verdict--${tip.action}`}>{OPTIMIZE_LABEL[tip.action] ?? tip.action}</span>
          <span>{tip.noResult ? "ยังไม่มีแชท" : tip.ratio != null ? `ต้นทุน ${fmtNum(tip.ratio, 2)} เท่าของเฉลี่ย` : "ยังเทียบเฉลี่ยไม่ได้"}</span>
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

/* ---------- แถบสรุป: ต้องทำ · งบต่อวัน · ต้นทุนที่คาด · ทำแล้ว ---------- */
function Summary({ todo, groups, bridge, projection, doneCount }) {
  const delta = bridge ? bridge.after - bridge.now : 0;
  const cuts = bridge?.parts.filter((p) => p.delta < 0).reduce((n, p) => n + p.delta, 0) ?? 0;
  const adds = bridge?.parts.filter((p) => p.delta > 0).reduce((n, p) => n + p.delta, 0) ?? 0;
  const [cplNow, cplAfter] = projection?.costPerResult ?? [];
  return <dl className="op-sum" aria-label="สรุปวันนี้">
    <div>
      <dt>ต้องทำวันนี้</dt>
      <dd>{todo.length ? `${todo.length} แคมเปญ` : "ไม่มี"}</dd>
      {todo.length > 0 ? <p className="op-sum-split">{groups.map(([a, list]) => <span key={a} className={`op-tone--${a}`}>{OPTIMIZE_LABEL[a]} {list.length}</span>)}</p>
        : <small>ยังไม่มีแคมเปญที่ต้องแก้งบ</small>}
    </div>
    <div>
      <dt>งบต่อวันรวม ถ้าทำตามทั้งหมด</dt>
      {bridge ? <>
        <dd>{delta !== 0 && <s aria-label={`ตอนนี้ ${baht(bridge.now)}`}>{baht(bridge.now)}</s>}{baht(bridge.after)}
          <em className={delta < 0 ? "is-down" : delta > 0 ? "is-up" : ""}>{delta === 0 ? "เท่าเดิม" : `${signedBaht(delta)}/วัน`}</em></dd>
        <small>{[cuts < 0 && `คืน ${baht(-cuts)} จากที่ปิด/ลด`, adds > 0 && `เติม ${baht(adds)} ให้ตัวที่คุ้ม`].filter(Boolean).join(" · ") || "งบรวมเท่าเดิม"}</small>
      </> : <><dd>—</dd><small>ยังไม่มีงบที่ต้องเปลี่ยน</small></>}
    </div>
    <div>
      <dt>ต้นทุนต่อแชทเฉลี่ย (ประมาณ)</dt>
      {cplNow != null && cplAfter != null ? <>
        <dd><s aria-label={`ตอนนี้ ${baht(cplNow)}`}>{baht(cplNow)}</s>{baht(cplAfter)}</dd>
        <small>แชทต่อวัน{resultsChangeText(projection.resultsPerDay)} · เพิ่มงบแล้วต้นทุนมักขึ้น</small>
      </> : <><dd>—</dd><small>ประมาณได้เมื่อมีงบที่ต้องเปลี่ยน</small></>}
    </div>
    <div>
      <dt>ทำใน Ads Manager แล้ว</dt>
      <dd aria-live="polite">{doneCount} / {todo.length}</dd>
      {todo.length > 0 && <span className="op-meter" aria-hidden="true">{todo.map((r, i) => <i key={r.key} className={i < doneCount ? "is-on" : ""} />)}</span>}
    </div>
  </dl>;
}

/* ---------- คิว: รายการซ้าย (แบ่งกลุ่มตามคำตัดสิน) ---------- */
function groupMoney(list) {
  const delta = list.reduce((n, r) => n + (r.decision.budgetNow != null && r.decision.budgetNext != null ? r.decision.budgetNext - r.decision.budgetNow : 0), 0);
  if (Math.abs(delta) < 1) return null;
  return delta < 0 ? `คืน ${baht(-delta)}/วัน` : `เติม ${baht(delta)}/วัน`;
}
function ItemBudget({ d }) {
  if (d.budgetNow == null) return <span className="op-item-bud" />;
  const changed = d.budgetNext != null && d.budgetNext !== d.budgetNow;
  return <span className="op-item-bud">
    {changed ? <><s>{baht(d.budgetNow)}</s><b>{d.action === "pause" ? "ปิด" : baht(d.budgetNext)}</b></> : <b className="is-same">{baht(d.budgetNow)}</b>}
  </span>;
}
function itemSub(r, isDone) {
  const d = r.decision;
  const parts = [r.brand];
  if (ACTIONABLE.has(d.action)) parts.push(`จาก ${fmtNum(r.leads ?? 0, 0)} แชท`);
  else if (d.why[0]) parts.push(d.why[0]);
  return <span className="op-item-sub">{isDone && <span className="op-item-done"><Check size={13} strokeWidth={3} aria-hidden="true" />ทำแล้ว</span>}{parts.filter(Boolean).join(" · ")}</span>;
}
function QueueList({ groups, pick, onPick, done, label }) {
  return <nav className="op-qlist" aria-label={label}>
    {groups.map(([action, list]) => { const money = groupMoney(list); return <section key={action} className={`op-qgroup op-qgroup--${action}`} aria-label={`${OPTIMIZE_LABEL[action] ?? action} ${list.length}`}>
      <h3><span className={`op-tone--${action}`}>{OPTIMIZE_LABEL[action] ?? action} {list.length}</span>{money ? <small>{money}</small> : HINT[action] ? <small>{HINT[action]}</small> : null}</h3>
      <ul>{list.map((r) => { const isDone = done.has(r.campaignId) && ACTIONABLE.has(r.decision.action);
        return <li key={r.key}><button type="button" className={`op-item ${isDone ? "is-done" : ""}`} data-action={r.decision.action} data-done={isDone ? "true" : undefined}
          aria-current={pick === r.key ? "true" : undefined} onClick={() => onPick(r.key)}>
          <span className="op-item-name">{r.name}</span>
          <ItemBudget d={r.decision} />
          {itemSub(r, isDone)}
        </button></li>; })}</ul>
    </section>; })}
  </nav>;
}

/* ---------- ชิ้นงาน: 3 คอลัมน์ รายการกะทัดรัด ---------- */
const CR_GROUPS = [
  ["good", "ได้ผลดี", ThumbsUp, "ยังไม่มี"],
  ["watch", "ต้องจับตา", Eye, "ยังไม่มี"],
  ["bad", "ได้ผลน้อย", ThumbsDown, "ไม่มี"],
];
function CreativeItem({ item, kind, onOpen }) {
  const big = kind === "watch" && item.frequency != null ? [fmtNum(item.frequency, 2), "ครั้งต่อคน"]
    : item.cpl != null ? [baht(item.cpl), `ต่อแชท · ${fmtNum(item.leads ?? 0, 0)} แชท`] : [baht(item.spend), "ยังไม่มีแชท"];
  return <li><button type="button" className="op-cr" onClick={() => onOpen(item.campaignKey)} aria-label={`${item.creative} ในแคมเปญ ${item.campaign} ดูรายละเอียดแคมเปญ`}>
    <Thumb item={item} />
    <span className="op-cr-body">
      <b className="op-cr-name">{item.creative}</b>
      <span className="op-cr-where">{[item.campaign, item.brand].filter(Boolean).join(" · ")}</span>
      {(item.why || item.insight) && <span className="op-cr-why">{item.why ?? item.insight}</span>}
    </span>
    <span className="op-cr-metric"><b>{big[0]}</b><small>{big[1]}</small></span>
  </button></li>;
}
function CreativeVerdicts({ v, onOpen, winners, refresh }) {
  const total = v.counts.good + v.counts.watch + v.counts.bad;
  return <div className="op-creatives">
    {total === 0 ? <p className="op-muted op-pad">ยังไม่มีชิ้นงานที่ตัดสินได้</p> :
    <div className="op-cr-cols">{CR_GROUPS.map(([k, label, Icon, empty]) => <section key={k} className={`op-cr-col op-cr-col--${k}`} aria-label={`ชิ้นงาน${label}`}>
      <h3><span><Icon size={15} aria-hidden="true" />{label}</span><small>{v.counts[k]} ชิ้น</small></h3>
      {v[k].length ? <ul>{v[k].map((item) => <CreativeItem key={item.key} item={item} kind={k} onOpen={onOpen} />)}</ul> : <p className="op-muted">{empty}</p>}
      {v.counts[k] > v[k].length && <Link className="op-cr-more" to="/mkt/creatives">อีก {v.counts[k] - v[k].length} ชิ้นในหน้า Creative</Link>}
    </section>)}</div>}
    <div className="op-cr-facts">
      <section aria-labelledby="op-win-h"><h3 id="op-win-h">รูปแบบที่ได้ผลกว่า</h3>
        {winners.length ? winners.map(({ brandId, brand, win }) => <p key={brandId}><b>{brand}: {FORMAT_LABELS[win.winner] ?? win.winner}</b> ถูกกว่า {fmtNum(win.ratio, 1)} เท่า
          <small>วิดีโอ {baht(win.video)} ภาพ {baht(win.image)} ต่อแชท</small></p>)
          : <p className="op-muted">แชทยังน้อยเกินจะเทียบ</p>}
      </section>
      <section className="op-refresh" aria-labelledby="op-ref-h"><h3 id="op-ref-h">ต้องเตรียมชิ้นใหม่</h3>
        {refresh.length ? <ul>{refresh.map((x) => <li key={x.campaignId}><b>{x.name}</b><span>เห็นซ้ำ {fmtNum(x.frequency, 2)} ครั้ง</span></li>)}</ul>
          : <p className="op-muted">ยังไม่มี</p>}
      </section>
      <Link to="/mkt/creatives" className="op-sec-link">ดูทุกชิ้นในหน้า Creative</Link>
    </div>
  </div>;
}

/* ---------- แผนงบเดือน: ตาราง ตั้งอยู่ · ใช้ได้ตามแผน · แถบเทียบ · ส่วนต่าง ---------- */
function PlanTable({ plans }) {
  return <div className="op-pad">
    <table className="op-table">
      <thead><tr><th scope="col">แบรนด์</th><th scope="col" className="is-num">ตั้งอยู่ต่อวัน</th><th scope="col" className="is-num">ใช้ได้ต่อวันตามแผน</th><th scope="col" className="op-plan-col"><span className="op-sr">เทียบแผน</span></th><th scope="col" className="is-num">ต่าง</th></tr></thead>
      <tbody>{plans.map(({ brandId, brand, plan }) => { const max = Math.max(plan.perDay, plan.setNow, 1); const over = plan.setNow > plan.perDay;
        return <tr key={brandId} className={over ? "is-over" : ""}>
          <th scope="row">{brand}</th><td className="is-num">{baht(plan.setNow)}</td><td className="is-num">{baht(plan.perDay)}</td>
          <td className="op-plan-col"><span className="op-plan-bar" aria-hidden="true"><i style={{ width: `${(plan.setNow / max) * 100}%` }} /><b style={{ left: `${(plan.perDay / max) * 100}%` }} /></span></td>
          <td className="is-num op-plan-gap">{Math.abs(plan.gap) < 1 ? "พอดีแผน" : plan.gap > 0 ? `เพิ่มได้อีก ${baht(plan.gap)}/วัน` : `เกินแผน ${baht(-plan.gap)}/วัน`}</td>
        </tr>; })}</tbody>
    </table>
    <p className="op-caption">เหลือ {plans[0].plan.daysLeft} วัน รวมวันนี้ · ใช้ได้ต่อวัน = (งบเดือน − ใช้แล้ว) ÷ วันที่เหลือ · แถบ = งบที่ตั้งอยู่ · ขีด = ที่ใช้ได้ตามแผน</p>
  </div>;
}

function HistoryTable({ events }) {
  if (!events.length) return <div className="op-empty"><b>ยังไม่มีการปรับงบที่ระบบเห็น</b><span>เมื่อทีมเปลี่ยนงบใน Ads Manager รอบ sync ถัดไปจะบันทึกไว้ที่นี่ พร้อมเทียบผลก่อนและหลัง 3 กับ 7 วัน</span></div>;
  return <div className="op-pad"><table className="op-table">
    <thead><tr><th scope="col">วันที่เห็น</th><th scope="col">แคมเปญ</th><th scope="col">เปลี่ยน</th><th scope="col">ผล 3 วัน</th><th scope="col">ผล 7 วัน</th></tr></thead>
    <tbody>{events.map((e) => <tr key={`${e.campaignId}-${e.at}-${e.kind}`}>
      <td>{dayOf(e.day)}</td><td>{e.name}</td>
      <td>{e.kind === "budget" ? `งบ ${e.from == null ? "—" : baht(e.from)} → ${e.to == null ? "—" : baht(e.to)}` : `สถานะ ${e.from ?? "—"} → ${e.to ?? "—"}`}</td>
      {[e.after3, e.after7].map((m, i) => <td key={i} className={`op-m op-m--${m.status}`}>{MEASURE[m.status]}{m.before != null && m.after != null && <small> {baht(m.before)} → {baht(m.after)}</small>}</td>)}
    </tr>)}</tbody></table></div>;
}

/* ---------- แท็บ: role=tablist · ลูกศรซ้าย/ขวา/Home/End ---------- */
function Tabs({ tabs, tab, setTab, note }) {
  const refs = useRef({});
  const keys = tabs.map((t) => t.key);
  const onKey = (e) => {
    const i = keys.indexOf(tab);
    const next = { ArrowRight: keys[(i + 1) % keys.length], ArrowLeft: keys[(i - 1 + keys.length) % keys.length], Home: keys[0], End: keys.at(-1) }[e.key];
    if (!next) return;
    e.preventDefault(); setTab(next); refs.current[next]?.focus();
  };
  return <div className="op-tabs">
    <div role="tablist" aria-label="ส่วนของหน้า" onKeyDown={onKey}>
      {tabs.map((t) => <button key={t.key} ref={(el) => { refs.current[t.key] = el; }} type="button" role="tab" id={`op-tab-${t.key}`} aria-controls={`op-pane-${t.key}`}
        aria-selected={tab === t.key} tabIndex={tab === t.key ? 0 : -1} onClick={() => setTab(t.key)}>{t.label}<b>{t.count}</b></button>)}
    </div>
    {note && <span className="op-tabs-note">{note}</span>}
  </div>;
}

export function MetaBudgetView() {
  const { data, inBrandScope, brandFilter } = useApp();
  const todayLocal = isoDay(new Date());
  const [filters] = useReportFilters();
  const ads = useAdsData({ needFrom: optimizeNeedFrom(todayLocal), media: true });
  const [hot, setHot] = useState(null);
  const [done, toggleDone] = useDoneToday(todayLocal);
  const narrow = useMediaQuery("(max-width: 680px)");
  const panelRef = useRef(null), detailRef = useRef(null);
  const rules = useMemo(() => normalizeOptimizeRules(data.settings?.ads_control?.optimizeRules), [data.settings?.ads_control?.optimizeRules]);
  const v = useMemo(() => buildOptimizeModel({ data, ads, inBrandScope, brandFilter, brand: filters.brand ?? "all", todayLocal, rules }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, ads.cards, ads.source, ads.metaBudgets, ads.budgetsAt, ads.budgetsFailed, ads.salesGoals, ads.pilot?.status, ads.pilot?.summary?.lastSuccessAt, inBrandScope, brandFilter, filters.brand, todayLocal, rules]);
  const map = useMemo(() => campaignMap(v.rows, rules), [v.rows, rules]);
  const groupsOf = (order) => order.map((a) => [a, v.rows.filter((r) => r.decision.action === a)]).filter(([, list]) => list.length);
  const todoGroups = groupsOf(ACTION_ORDER), restGroups = groupsOf(REST_ORDER);
  const todo = todoGroups.flatMap(([, list]) => list), rest = restGroups.flatMap(([, list]) => list);
  const doneCount = todo.filter((r) => done.has(r.campaignId)).length;

  /* แท็บ + แคมเปญที่เลือก: เริ่มที่ตัวแรกที่ยังไม่ติ๊ก · ไม่มีอะไรต้องทำ = แท็บไม่ต้องแก้ */
  const [tabChoice, setTab] = useState(null);
  const [pickChoice, setPick] = useState(null);
  const tab = tabChoice ?? (todo.length || !rest.length ? "todo" : "rest");
  const queue = tab === "todo" ? todo : tab === "rest" ? rest : [];
  const firstOpen = queue.find((r) => !(tab === "todo" && done.has(r.campaignId))) ?? queue[0];
  const picked = queue.find((r) => r.key === pickChoice) ?? firstOpen ?? null;
  const index = picked ? queue.indexOf(picked) : -1;
  const [scrollTo, setScrollTo] = useState(0);
  useEffect(() => { if (scrollTo && narrow) detailRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [scrollTo, narrow]);
  const pickInQueue = (key) => { setPick(key); setScrollTo((n) => n + 1); };
  /* จากแผนที่/ชิ้นงาน: ไปแท็บที่แคมเปญนั้นอยู่ แล้วเลื่อนให้เห็นคิว */
  const openCampaign = (key) => {
    const r = v.rows.find((x) => x.key === key);
    if (!r) return;
    setTab(ACTIONABLE.has(r.decision.action) ? "todo" : "rest"); setPick(key);
    panelRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  };
  const step = (dir) => { if (queue.length) setPick(queue[(index + dir + queue.length) % queue.length].key); };
  const markDone = () => {
    if (!picked) return;
    const wasDone = done.has(picked.campaignId);
    toggleDone(picked.campaignId);
    if (wasDone) return;
    const after = [...queue.slice(index + 1), ...queue.slice(0, index)].find((r) => !done.has(r.campaignId));
    if (after) setPick(after.key);
  };
  const crTotal = v.creatives.counts.good + v.creatives.counts.watch + v.creatives.counts.bad;
  const tabs = [
    { key: "todo", label: "ต้องทำ", count: todo.length },
    { key: "rest", label: "ไม่ต้องแก้ตอนนี้", count: rest.length },
    { key: "creatives", label: "ชิ้นงาน", count: crTotal },
    ...(v.plans.length ? [{ key: "plans", label: "แผนงบเดือน", count: v.plans.length }] : []),
    { key: "history", label: "ที่ปรับไปแล้ว", count: v.events.length },
  ];

  return <main className="aw op">
    <header className="op-head">
      <div>
        <h1>Optimize แอด</h1>
        <p className="op-stamps">
          <span>Meta Ads · ตัดสินจาก 7 วันล่าสุด{v.dataThrough ? ` ถึง ${dayOf(v.dataThrough)}` : ""}</span>
          {!v.real && <span className="op-budget-at">งบจำลองจากค่าแอด (โหมดตัวอย่าง)</span>}
          {v.real && v.budgetsAt && <span className={`op-budget-at ${v.budgetsStale ? "is-stale" : ""}`}>งบ ณ {stampOf(v.budgetsAt)}{v.budgetsStale && " — ยังไม่ได้ดึงงบของวันนี้"}</span>}
        </p>
      </div>
      <Link className="op-head-btn" to="/mkt/ads?panel=settings&tab=rules"><SlidersHorizontal size={15} aria-hidden="true" />เกณฑ์</Link>
    </header>
    <AdsSourceNotice ads={ads} />

    {v.loadError ? <div className="cp-empty cp-load-failed" role="alert"><b>โหลดตัวเลขไม่สำเร็จ{adsErrorText(ads.pilot?.error, null) ? ` · ${adsErrorText(ads.pilot?.error, null)}` : ""}</b><span>ยังตัดสินแคมเปญไม่ได้ ไม่ได้แปลว่าไม่มีอะไรต้องทำ</span><button type="button" onClick={() => ads.reload?.()}>ลองใหม่</button></div>
    : v.loading ? <div className="cp-empty" role="status"><b>กำลังโหลดค่าแอดและงบแคมเปญ…</b></div> : <>

    {v.budgetsFailed && <p className="op-banner op-banner--bad" role="alert">โหลดงบแคมเปญไม่สำเร็จ ค่าแอดยังดูได้ แต่ยังบอกงบใหม่ไม่ได้ ลองโหลดหน้าใหม่</p>}
    {v.noBudgets && !v.budgetsFailed && <p className="op-banner">ยังไม่มีงบจาก Meta — ดึงในรอบ sync ถัดไป</p>}

    <Summary todo={todo} groups={todoGroups} bridge={v.bridge} projection={v.projection} doneCount={doneCount} />

    {map ? <CampaignMap map={map} moves={v.moves} rules={rules} hot={hot} setHot={setHot} onOpen={openCampaign} />
      : <section className="op-map op-map--empty"><h2>แผนที่แคมเปญ</h2><p className="op-muted">ยังไม่มีแคมเปญ Meta ที่มีค่าแอดใน 7 วันล่าสุด</p></section>}

    {v.scopeEmpty ? <div className="cp-empty"><b>ยังไม่มีแคมเปญ Meta ใน 7 วันล่าสุด</b><span>หน้านี้ตัดสินเฉพาะแคมเปญ Meta ที่มีค่าแอด เลือกแบรนด์อื่นจากเมนู</span></div>
    : <section ref={panelRef} className="op-panel" aria-label="คำแนะนำและรายละเอียด">
      <Tabs tabs={tabs} tab={tab} setTab={setTab} note="เว็บนี้ไม่เปลี่ยนงบใน Meta · ทีมกดเองใน Ads Manager" />
      <div role="tabpanel" id={`op-pane-${tab}`} aria-labelledby={`op-tab-${tab}`} className={`op-pane op-pane--${tab}`}>
        {(tab === "todo" || tab === "rest") && (queue.length ? <div className="op-queue">
          <QueueList groups={tab === "todo" ? todoGroups : restGroups} pick={picked?.key} onPick={pickInQueue} done={done} label={tab === "todo" ? "แคมเปญที่ต้องทำ" : "แคมเปญที่ไม่ต้องแก้ตอนนี้"} />
          <div ref={detailRef} className="op-detail">
            <OptimizeDetail key={picked.key} row={picked} rules={rules} canPreview={ads.canPreview} done={done.has(picked.campaignId)}
              onDone={tab === "todo" ? markDone : undefined} pager={{ index, total: queue.length, prev: () => step(-1), next: () => step(1) }} />
          </div>
        </div> : <div className="op-empty">
          <b>{tab === "todo" ? (v.noBudgets ? "วันนี้ยังตัดสินงบไม่ได้" : "วันนี้ยังไม่มีแคมเปญที่ต้องแก้งบ") : "ไม่มีแคมเปญในกลุ่มนี้"}</b>
          {tab === "todo" && rest.length > 0 && <button type="button" className="op-link" onClick={() => setTab("rest")}>ดูแคมเปญที่ไม่ต้องแก้ {rest.length} ตัว</button>}
        </div>)}
        {tab === "creatives" && <CreativeVerdicts v={v.creatives} onOpen={openCampaign} winners={v.winners} refresh={v.refresh} />}
        {tab === "plans" && v.plans.length > 0 && <PlanTable plans={v.plans} />}
        {tab === "history" && <HistoryTable events={v.events} />}
      </div>
    </section>}
    <p className="op-foot">ติ๊ก "ทำแล้ว" จำเฉพาะเครื่องนี้ · พรุ่งนี้ระบบเห็นงบใหม่จากรอบ sync เอง</p>
    </>}
  </main>;
}
