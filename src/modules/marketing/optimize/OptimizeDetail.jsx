/* รายละเอียดแคมเปญในคิวของหน้า Optimize แอด (รื้อ 12 ธ.ค. — อาร์ต "เอาแบบนี้เลย" ตาม Mockup optimize-queue)
   เดิมเป็นแผงเลื่อน (dialog) — ตอนนี้อยู่ฝั่งขวาของคิว อ่านจากบนลงล่าง:
     คำตัดสิน (กล่องสีของคำตัดสิน · งบเดิม → งบใหม่) → ต้นทุนเทียบเกณฑ์ (ไม้บรรทัด) → ทำไม → 7 วัน → ชิ้นงาน → ตัวเลขอื่น (พับ)
   ท้าย: ก่อนหน้า/ถัดไป · เปิดใน Ads Manager · "ทำใน Ads Manager แล้ว · ถัดไป"
   เว็บอ่านอย่างเดียว: ไม่มีปุ่มเปลี่ยนงบ — "ทำแล้ว" จำในเครื่องนี้ */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, ExternalLink, Undo2 } from "lucide-react";
import { fmtInt, fmtMoney, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { adsManagerUrl } from "./optimizeExtras.js";
import { campaignCreatives, costRuler, dailyBars, decisionChecks } from "./optimizeDrawer.js";
import { ICON, baht, dayOf, signedBaht } from "./optimizeFormat.js";
import { Checks, CreativeRows, DailyChart, MoreNumbers, Ruler } from "./optimizeUi.jsx";
import { CreativeFocus } from "./OptimizeCreative.jsx";

export const ACTIONABLE = new Set(["pause", "decrease", "increase", "move"]);
const CONFIDENCE = { high: "มั่นใจ", ok: "พอใช้", low: "ข้อมูลน้อย" };

/* ---------- คำตัดสิน: ไอคอน · คำ · เหตุผลข้อแรก | งบเดิม → งบใหม่ ---------- */
function Verdict({ row }) {
  const d = row.decision;
  const Icon = ICON[d.action];
  const now = d.budgetNow, next = d.budgetNext;
  const changed = now != null && next != null && next !== now;
  const word = d.action === "pause" ? "ปิดแคมเปญ" : d.label;
  const lead = row.detailDecision?.next && d.action !== "pause" ? row.detailDecision.next : d.why[0];
  return <section className="od-order" data-action={d.action} aria-label="ต้องทำอะไร">
    <span className="od-order-icon" aria-hidden="true">{Icon && <Icon size={20} />}</span>
    <div className="od-order-text">
      <p className="od-verdict">{word}</p>
      {lead && <p className="od-lead">{lead}</p>}
      {(d.moveFrom || d.moveTo) && <p className="od-lead od-lead--move">
        {d.moveFrom ? `รับ ${d.moveFrom.map((m) => `${baht(m.amount)}/วัน จาก ${m.name}`).join(", ")}` : `ย้าย ${d.moveTo.map((m) => `${baht(m.amount)}/วัน ไป ${m.name}`).join(", ")}`}</p>}
    </div>
    {now != null && <p className="od-money">
      {changed ? <>
        <s aria-label={`งบตอนนี้ ${baht(now)}`}>{baht(now)}</s>
        <b aria-label={`งบใหม่ ${baht(next)} ต่อวัน`}>{baht(next)}</b><span className="od-money-unit">/วัน</span>
        <small>{d.action === "pause" ? `คืนงบ ${baht(now)}/วัน` : `${signedBaht(next - now)} ต่อวัน`}</small>
      </> : <><b>{baht(now)}</b><span className="od-money-unit">/วัน</span><small>เท่าเดิม</small></>}
    </p>}
  </section>;
}

function Notes({ row }) {
  const d = row.decision;
  if (!ACTIONABLE.has(d.action)) return null;
  const items = [];
  if (d.budgetNow != null && d.confidence) items.push(<span key="conf" className={`od-tag od-tag--${d.confidence}`}>{CONFIDENCE[d.confidence]} · จาก {fmtNum(row.leads ?? 0, 0)} แชท</span>);
  if (row.stale?.days >= 2) items.push(<span key="stale" className="od-tag">แนะนำมา {row.stale.days} วันแล้ว{row.stale.wasted ? ` · ระหว่างนั้นใช้ไปอีก ${baht(row.stale.wasted)}` : ""}</span>);
  return items.length ? <p className="od-tags">{items}</p> : null;
}

/** รายละเอียดแคมเปญเดียว (ผู้เรียกใส่ key={row.key} ให้หน้าชิ้นงานรีเซ็ตเมื่อเปลี่ยนแคมเปญ) · pager = { index, total, prev, next } · onDone = ติ๊ก/ยกเลิกทำแล้ว (เฉพาะแถวที่ต้องทำ) */
export function OptimizeDetail({ row, rules, canPreview = false, done = false, onDone, pager }) {
  const ref = useRef(null), returnTo = useRef(null);
  const list = useMemo(() => campaignCreatives(row), [row]);
  const [cr, setCr] = useState(null);   // ลำดับชิ้นงานที่เปิดดูอยู่ · null = หน้าแคมเปญ
  const back = () => { returnTo.current = cr; setCr(null); };
  useEffect(() => {
    if (cr != null || returnTo.current == null) return;
    ref.current?.querySelector(`[data-cr-index="${returnTo.current}"]`)?.focus();
    returnTo.current = null;
  }, [cr]);
  const d = row.decision;
  const actionable = ACTIONABLE.has(d.action);
  const url = adsManagerUrl({ accountId: row.accountId, campaignId: row.campaignId });
  const last = row.series?.days?.at(-1);
  const money = (v) => (v == null ? null : fmtMoney(v));
  const count = (v) => (v == null ? null : fmtInt(v));
  return <article ref={ref} className="od" aria-labelledby="od-name" data-action={d.action}>
    <header className="od-head">
      <p className="od-crumb">{[row.brand, "Meta Ads", last ? `7 วันถึง ${dayOf(last)}` : null].filter(Boolean).join(" · ")}</p>
      <h2 id="od-name">{row.name}</h2>
    </header>
    <div className="od-body">
      {cr != null && list[cr] ? <CreativeFocus list={list} index={cr} onIndex={setCr} onBack={back} row={row} rules={rules} canPreview={canPreview} /> : <>
        <Verdict row={row} />
        <Notes row={row} />
        <section className="od-why" aria-labelledby="od-why-h">
          <header className="od-sec-head"><h3 id="od-why-h">ทำไม</h3></header>
          <Ruler r={costRuler(row, rules)} brandCpl={row.brandCpl} />
          {d.why.length > 1 && <ul className="od-reasons">{d.why.slice(1).map((w) => <li key={w}>{w}</li>)}</ul>}
          {d.note && <p className="od-note">{d.note}</p>}
          {/* ไม้บรรทัดบอกต้นทุนแล้ว — ไม่ซ้ำเป็นแถวเช็ก */}
          <Checks list={decisionChecks(row, rules).filter((c) => c.key !== "cost")} />
        </section>
        <DailyChart b={dailyBars(row, rules)} />
        <CreativeRows list={list} onOpen={setCr} />
        <MoreNumbers items={[
          ["ค่าแอด 7 วัน", money(row.spend)], ["แชท", count(row.leads)], ["CPM", money(row.cpm)], ["CPC", money(row.cpc)],
          ["การแสดงผล", count(row.impressions)], ["เข้าถึง (รวมรายวัน)", count(row.reach)],
          ["คลิกลิงก์", count(row.linkClicks)], ["CTR ลิงก์", row.linkCtr == null ? null : fmtPct(row.linkCtr, 2)],
          ["รายได้ที่ Meta เห็น", money(row.revenue)], ["ROAS (Meta)", row.roas == null ? null : `${fmtNum(row.roas, 2)}×`],
        ]} />
      </>}
    </div>
    <footer className="od-foot">
      {pager && <div className="od-pager">
        <button type="button" aria-label="แคมเปญก่อนหน้า" disabled={pager.total < 2} onClick={pager.prev}><ChevronLeft size={16} aria-hidden="true" /></button>
        <span>{pager.index + 1} / {pager.total}</span>
        <button type="button" aria-label="แคมเปญถัดไป" disabled={pager.total < 2} onClick={pager.next}><ChevronRight size={16} aria-hidden="true" /></button>
      </div>}
      <div className="od-do">
        {url && <a className="od-am" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden="true" />เปิดใน Ads Manager</a>}
        {actionable && onDone && (done
          ? <button type="button" className="od-undo" onClick={onDone}><Undo2 size={15} aria-hidden="true" />ย้ายกลับไปต้องทำ</button>
          : <button type="button" className="od-done-next" title="จำเฉพาะเครื่องนี้ ระบบเห็นงบใหม่เองในรอบ sync พรุ่งนี้" onClick={onDone}>
            <Check size={15} strokeWidth={2.5} aria-hidden="true" />ทำใน Ads Manager แล้ว · ถัดไป</button>)}
      </div>
    </footer>
  </article>;
}
