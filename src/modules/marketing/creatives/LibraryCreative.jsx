import { useRef } from "react";
import { Check, CircleAlert, CircleCheck, Clock3, Repeat2, TrendingDown, X } from "lucide-react";
import { BrandMark } from "../ads/BrandMark.jsx";
import { ACTION_RULES } from "../adsOverview.js";
import { fmtInt, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { useDialogFocus } from "../ui/useDialogFocus.js";
import { CreativeMedia } from "./CreativeMedia.jsx";
import { creativeMetrics, fatigueReasons, resultNoun } from "./creativeMetrics.js";
import { actionLabel, actionTone } from "./creativeStatus.js";
import { RULE_STATUS_TEXT } from "./creativeRules.js";
import "./creativeCard.css";

function Verdict({ row }) {
  const tone = actionTone(row);
  const Icon = row.fallingCtr ? TrendingDown : row.highFrequency ? Repeat2 :
    tone === "emerald" ? CircleCheck : tone === "zinc" ? Clock3 : CircleAlert;
  const reason = fatigueReasons(row)[0] || row.why;
  return <p className={`cc-verdict cc-verdict--${tone}`}>
    <span className={`cc-action cc-action--${tone}`}><Icon size={16} />{actionLabel(row)}</span>
    {reason && <span className="cc-why" title={reason}>{reason}</span>}
  </p>;
}

export function KeyMetrics({ row, compare = false }) {
  const values = creativeMetrics(row);
  if (compare) values.push(
    [resultNoun(row), fmtInt(row.leads)], [row.platform === "Meta Ads" ? "การซื้อ (Meta)" : "การซื้อ", fmtInt(row.purchases)],
    ["ความถี่เฉลี่ยรายวัน", fmtNum(row.frequency, 2)], ["CTR ทั้งหมด ครึ่งแรก", fmtPct(row.ctrEarly)],
    ["CTR ทั้งหมด ครึ่งหลัง", fmtPct(row.ctrLate)], ["การแสดงผล", fmtInt(row.impressions)],
  );
  return <dl className="cl-values">{values.map(([label, value]) =>
    <div key={label}><dt title={label}>{label}</dt><dd title={value}>{value}</dd></div>)}</dl>;
}

export function LibraryCard({ row, brand, rule, reviewed, picking, selected, onToggle, onOpen }) {
  const activate = picking ? onToggle : onOpen;
  const status = rule && rule.status !== "pass" && rule.status !== "na" ? rule.status : null;
  return <article className={`cc cl-card${selected ? " is-selected" : ""}`} onClick={activate}>
    <div className="cl-picture" onClick={(e) => {
      e.stopPropagation();
      if (!e.target.closest("button") && !(row.asset?.adId && row.asset.connectionId)) activate();
    }}>
      <CreativeMedia row={row} onPreview={activate} openLabel={picking ? "เลือกเทียบ" : "เปิดดูชิ้นนี้"} />
      <span className="cl-brand"><BrandMark brand={brand ?? { id: row.brandId, name: row.brand }} size={23} />{row.brand}</span>
      <div className="cl-flags">
        {status && <span className={`cc-rule cc-rule--${status}`} title={rule.text}>
          {status === "fail" ? <CircleAlert size={14} /> : <Clock3 size={14} />}
          <b>{RULE_STATUS_TEXT[status]}</b><span className="cl-sr">{rule.text}</span>
        </span>}
        {reviewed && <span className="cl-done"><Check size={14} />ตรวจแล้ว</span>}
      </div>
      <button className="cl-tick" type="button" aria-label={`เลือกเปรียบเทียบ ${row.creative}`} aria-pressed={selected}
        onClick={onToggle}>{selected && <Check size={17} />}</button>
    </div>
    <div className="cc-body">
      <h3 className="cc-title"><button className="cc-open" type="button" aria-label={`${picking ? "เลือกเทียบ" : "ดูรายละเอียด"} ${row.creative}`}><b title={row.creative}>{row.creative}</b></button></h3>
      <Verdict row={row} />
      <KeyMetrics row={row} />
    </div>
  </article>;
}

export function FatigueReport({ row }) {
  const reasons = fatigueReasons(row);
  const peak = Math.max(row.ctrEarly ?? 0, row.ctrLate ?? 0);
  const comparable = row.ctrEarly != null && row.ctrLate != null;
  const enough = row.enoughVolume && row.ctrDrop != null;
  return <section className="cl-report" aria-label="แนวโน้ม CTR ทั้งหมด">
    <Verdict row={row} />
    {reasons.length > 1 && <p>{reasons[1]}</p>}
    {comparable && <div className="cl-chart" data-drop={row.fallingCtr}>
      {[[ "CTR ครึ่งแรก", row.ctrEarly ], [ "CTR ครึ่งหลัง", row.ctrLate ]].map(([label, value]) =>
        <div key={label}><span>{label}</span><i><i style={{ width: `${peak ? value / peak * 100 : 0}%` }} /></i><b>{fmtPct(value)}</b></div>)}
    </div>}
    {row.fatigue && row.action !== "Fix" && row.why && <p>{row.why}</p>}
    {!enough && <p>ข้อมูลยังไม่พอวัดการลดลงของ CTR ทั้งหมด</p>}
    {!row.highFrequency && row.frequency != null && <p>ความถี่เฉลี่ย {fmtNum(row.frequency, 2)} ครั้งต่อคนต่อวัน</p>}
    {row.next && <strong>{row.next}</strong>}
  </section>;
}

export function LibraryDialog({ rows, ruleOf, period, onClose }) {
  const ref = useRef(null);
  useDialogFocus(true, ref, onClose);
  const title = rows ? `เปรียบเทียบ ${rows.length} ชิ้น` : "วิธีอ่านหน้า Creative";
  return <div className="cl-preview-layer">
    <button type="button" className="cl-preview-backdrop" aria-label="ปิด" tabIndex={-1} onClick={onClose} />
    <section ref={ref} role="dialog" aria-modal="true" aria-label={title} className="cl-preview cl-pop"
      style={{ "--columns": rows?.length ?? 1 }}>
      <header><h2>{title}</h2><button type="button" className="cl-preview-close" aria-label="ปิด" onClick={onClose}><X size={18} /></button></header>
      {rows ? <div className="cl-columns" tabIndex={0}>{rows.map((row) => {
        const rule = ruleOf(row);
        return <section key={row.key}>
          <CreativeMedia row={row} />
          <h3 title={row.creative}>{row.creative}</h3><small>{row.brand} · {row.platform}</small>
          <Verdict row={row} />
          <KeyMetrics row={row} compare />
          {rule && <p className={`cv-rule cv-rule--${rule.status}`}><b>{RULE_STATUS_TEXT[rule.status]}</b> {rule.text}</p>}
        </section>;
      })}</div> : <div className="cl-help-body">
        <h3>เริ่มล้าเมื่อเข้าเกณฑ์อย่างใดอย่างหนึ่ง</h3>
        <p>ความถี่เฉลี่ยรายวันเกิน {ACTION_RULES.fatigueFreq} ครั้งต่อคน คำนวณจากยอดแสดงผลรวม ÷ ผลรวมการเข้าถึงรายวัน</p>
        <p>CTR ทั้งหมดในครึ่งหลังลดลงเกิน {ACTION_RULES.fatigueCtrDrop * 100}% เทียบกับครึ่งแรก และแต่ละครึ่งมีอย่างน้อย {fmtInt(ACTION_RULES.fatigueMinImpressions)} การแสดงผล</p>
        <h3>ไม่ผ่านกฎ</h3><p>ใช้กฎที่เลือกในตัวกรอง ชิ้นเดียวกันอาจทั้งเริ่มล้าและไม่ผ่านกฎ</p>
        <h3>ตรวจชิ้นที่เริ่มล้า</h3><p>เปิดชิ้นที่ยังไม่ได้ตรวจตามตัวกรองและลำดับที่เลือก ใช้ปุ่ม ← → เลื่อนดู กด Esc เพื่อปิด</p>
        <p>สถานะตรวจแล้วเก็บในเบราว์เซอร์นี้แยกตามผู้ใช้และช่วงวันที่ ไม่มีผลต่อการเปิดหรือปิดโฆษณา</p>
      </div>}
      <footer className="cl-foot"><span>{period}</span><button type="button" className="cl-btn" onClick={onClose}>กลับไปที่คลัง</button></footer>
    </section>
  </div>;
}
