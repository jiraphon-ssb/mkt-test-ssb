/* แผงรายละเอียดแคมเปญ หน้า Optimize แอด — รื้อ 11 ธ.ค. (อาร์ต "รื้อแล้วทำใหม่ แนวคิดกับ UI")
   เดิมยืมแผงของหน้าแคมเปญ = กองตัวเลข (CPM CPC CTR …) ที่ไม่ตอบว่าทำไมได้คำตัดสินนี้
   ใหม่ = ใบสั่งงานของแคมเปญเดียว อ่านจากบนลงล่าง:
     ต้องทำอะไร (คำสั่ง · งบเดิม → งบใหม่ · ลิงก์ Ads Manager · ติ๊กทำแล้ว)
     ทำไม (ไม้บรรทัดต้นทุน ภาษาเดียวกับแผนที่ · สิ่งที่เกณฑ์ดูทีละข้อ)
     7 วันเป็นอย่างไร (ค่าแอดรายวันเทียบงบ/วัน · ต้นทุนต่อแชทรายวันสีตามเขต)
     ชิ้นงานในแคมเปญ (กดแล้วเปลี่ยนหน้าในแผงเดิม มีปุ่มกลับ — ไม่เด้งหน้าต่างซ้อน) · ตัวเลขอื่นจาก Meta พับเก็บไว้ท้ายสุด
   เว็บอ่านอย่างเดียว: ไม่มีปุ่มเปลี่ยนงบ — ติ๊กทำแล้วจำในเครื่องนี้เหมือนแถว */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ExternalLink, X } from "lucide-react";
import { useDialogFocus } from "../ui/useDialogFocus.js";
import { fmtInt, fmtMoney, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { adsManagerUrl } from "./optimizeExtras.js";
import { campaignCreatives, costRuler, dailyBars, decisionChecks } from "./optimizeDrawer.js";
import { ICON, baht, dayOf, signedBaht } from "./optimizeFormat.js";
import { Checks, CreativeRows, DailyChart, MoreNumbers, Ruler } from "./optimizeUi.jsx";
import { CreativeFocus } from "./OptimizeCreative.jsx";

const ACTIONABLE = new Set(["pause", "decrease", "increase", "move"]);

/* ---------- ต้องทำอะไร ---------- */
function Order({ row, done, onToggle }) {
  const d = row.decision;
  const Icon = ICON[d.action];
  const url = adsManagerUrl({ accountId: row.accountId, campaignId: row.campaignId });
  const actionable = ACTIONABLE.has(d.action);
  const now = d.budgetNow, next = d.budgetNext;
  const money = d.action === "pause" && now != null
    ? <p className="od-money"><b>ปิดแคมเปญ</b><span>คืนงบ {baht(now)}/วัน</span></p>
    : now != null && next != null && next !== now
      ? <p className="od-money"><s aria-label={`งบตอนนี้ ${baht(now)}`}>{baht(now)}</s><ArrowRight className="od-money-arrow" size={22} aria-hidden="true" />
        <b aria-label={`งบใหม่ ${baht(next)} ต่อวัน`}>{baht(next)}</b><span>ต่อวัน · {signedBaht(next - now)}</span></p>
      : now != null ? <p className="od-money od-money--same"><b>{baht(now)}</b><span>ต่อวัน เท่าเดิม</span></p> : null;
  return <section className="od-order" data-action={d.action} aria-label="ต้องทำอะไร">
    <p className="od-verdict">{Icon && <Icon size={20} aria-hidden="true" />}<span>{d.label}</span></p>
    {money}
    {/* ปิด: ตัวใหญ่บอก "ปิดแคมเปญ" แล้ว ไม่ต้องซ้ำ "ปิดแคมเปญนี้ใน Ads Manager" */}
    {row.detailDecision?.next && !(d.action === "pause" && now != null) && <p className="od-next">{row.detailDecision.next}</p>}
    {(d.moveFrom || d.moveTo) && <p className="od-next od-next--move">
      {d.moveFrom ? `รับ ${d.moveFrom.map((m) => `${baht(m.amount)}/วัน จาก ${m.name}`).join(", ")}` : `ย้าย ${d.moveTo.map((m) => `${baht(m.amount)}/วัน ไป ${m.name}`).join(", ")}`}</p>}
    {actionable && row.stale?.days >= 2 && <p className="od-stale">แนะนำแบบนี้มา {row.stale.days} วันแล้ว{row.stale.wasted ? ` ระหว่างนั้นใช้ไปอีก ${baht(row.stale.wasted)}` : ""}</p>}
    {(url || actionable) && <div className="od-do">
      {url && <a className="od-am" href={url} target="_blank" rel="noopener noreferrer">เปิดใน Ads Manager<ExternalLink size={15} aria-hidden="true" /></a>}
      {actionable && <label className="od-done" title="จำเฉพาะเครื่องนี้ ระบบเห็นงบใหม่เองในรอบ sync พรุ่งนี้">
        <input type="checkbox" checked={done} onChange={() => onToggle(row.campaignId)} />
        <span className="od-done-box" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
        <span>ทำใน Ads Manager แล้ว</span>
      </label>}
    </div>}
  </section>;
}

export function OptimizeDrawer({ row, rules, onClose, canPreview = false, done = false, onToggle = () => {} }) {
  const ref = useRef(null), closeRef = useRef(null), returnTo = useRef(null);
  const list = useMemo(() => campaignCreatives(row), [row]);
  const [cr, setCr] = useState(null);   // ลำดับชิ้นงานที่เปิดดูอยู่ · null = หน้าแคมเปญ
  const back = () => { returnTo.current = cr; setCr(null); };
  /* Esc ในหน้าชิ้นงาน = กลับหน้าแคมเปญก่อน · อีกครั้งถึงปิดแผง */
  useDialogFocus(true, ref, () => (cr != null ? back() : onClose()), closeRef);
  useEffect(() => {
    if (cr != null) { if (ref.current) ref.current.scrollTop = 0; return; }
    if (returnTo.current == null) return;
    ref.current?.querySelector(`[data-cr-index="${returnTo.current}"]`)?.focus();
    returnTo.current = null;
  }, [cr]);
  const last = row.series?.days?.at(-1);
  const money = (v) => (v == null ? null : fmtMoney(v));
  const count = (v) => (v == null ? null : fmtInt(v));
  return <>
    <button type="button" className="cp-drawer-backdrop" tabIndex={-1} aria-hidden="true" onClick={onClose} />
    <aside ref={ref} className="cp-drawer od" role="dialog" aria-modal="true" aria-label={`รายละเอียด ${row.name}`}>
      <header className="cd-head od-head"><div className="cd-head-text">
        <span>{[row.brand, "Meta Ads", last ? `7 วันถึง ${dayOf(last)}` : null].filter(Boolean).join(" · ")}</span><h2>{row.name}</h2></div>
        <button ref={closeRef} type="button" className="cv-close" aria-label="ปิดรายละเอียด" onClick={onClose}><X size={16} /></button></header>
      <div className="od-body">
        {cr != null && list[cr] ? <CreativeFocus list={list} index={cr} onIndex={setCr} onBack={back} row={row} rules={rules} canPreview={canPreview} /> : <>
          <Order row={row} done={done} onToggle={onToggle} />
          <section className="od-why" aria-labelledby="od-why-h">
            <header className="od-sec-head"><h3 id="od-why-h">ทำไม</h3></header>
            {row.decision.why.length > 0 && <ul className="od-reasons">{row.decision.why.map((w) => <li key={w}>{w}</li>)}</ul>}
            {row.decision.note && <p className="od-note">{row.decision.note}</p>}
            <Ruler r={costRuler(row, rules)} brandCpl={row.brandCpl} />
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
    </aside>
  </>;
}
