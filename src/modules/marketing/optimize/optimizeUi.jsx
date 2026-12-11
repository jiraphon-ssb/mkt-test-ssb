/* ชิ้นส่วนที่หน้า Optimize แอด แผง Optimize และแผงหน้าแคมเปญใช้ร่วมกัน (ภาษาภาพเดียว — รื้อ 11 ธ.ค.)
   ภาพย่อชิ้นงาน · ไม้บรรทัดต้นทุน · รายการสิ่งที่เกณฑ์ดู · แท่งรายวัน · แถวชิ้นงาน · ตัวเลขอื่นจาก Meta (พับ) */
import { useState } from "react";
import { AlertTriangle, Check, CircleX, Film, Image as ImageIcon, Info, Play, Shapes } from "lucide-react";
import { mediaView } from "../creatives/creativeMedia.js";
import { creativeFormatOf } from "../creatives/creativeLibrary.js";
import { actionLabel, actionTone } from "../creatives/creativeStatus.js";
import { fmtNum } from "../dash/charts/theme.js";
import { baht, dayOf } from "./optimizeFormat.js";

const FORMAT_ICON = { video: Film, image: ImageIcon, unknown: Shapes };
export function Thumb({ item }) {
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

const ZONE_LABEL = { increase: "เพิ่มงบ", keep: "คงไว้", decrease: "ลดงบ", pause: "ปิด" };
const times = (n) => fmtNum(n, 2).replace(/\.?0+$/, "");   // ตัด ไม่ปัด — ตรงกับเหตุผลในแถว

/** ไม้บรรทัดต้นทุน: เขตตามเกณฑ์ (ซ้ายถูก ขวาแพง · log) · เข็ม = ต้นทุนที่ดู · วงกลวง = รายวัน · ขีดประ = แคมเปญ (หน้าชิ้นงาน)
    r = costRuler(...) / creativeFocus(...).ruler · subject = ใช้ในคำอ่านของ screen reader */
export function Ruler({ r, brandCpl, subject = "ต้นทุนต่อแชท 7 วัน" }) {
  const edge = (x) => (x < 12 ? "is-start" : x > 88 ? "is-end" : "");
  const say = r.here
    ? `${subject} ${baht(r.here.cpl)} = ${times(r.here.ratio)} เท่าของเฉลี่ยแบรนด์ ${baht(brandCpl)} อยู่ในเขต${ZONE_LABEL[r.here.zone]}${r.campaign ? ` · แคมเปญ ${times(r.campaign.ratio)} เท่า` : ""}`
    : `ยังไม่มีแชท เทียบเท่าของเฉลี่ยแบรนด์${brandCpl ? ` ${baht(brandCpl)}` : ""} ไม่ได้`;
  return <figure className={`od-ruler ${r.here ? "" : "is-empty"}`} role="img" aria-label={say}>
    {r.here && <span className={`od-ruler-pin od-ruler-pin--${r.here.zone} ${edge(r.here.x)}`} style={{ left: `${r.here.x}%` }} aria-hidden="true">
      <b>{baht(r.here.cpl)}</b><small>{times(r.here.ratio)} เท่า</small></span>}
    <div className="od-ruler-track" aria-hidden="true">
      {r.zones.map((z) => <span key={z.zone} className={`od-zone od-zone--${z.zone}`} style={{ left: `${z.x1}%`, width: `${z.x2 - z.x1}%` }}><small>{ZONE_LABEL[z.zone]}</small></span>)}
      {r.days.map((d) => <i key={d.day} className={`od-rday od-rday--${d.zone}`} style={{ left: `${d.x}%` }} />)}
      {r.campaign && <span className={`od-ruler-camp ${r.campaign.x > 80 ? "is-end" : ""}`} style={{ left: `${r.campaign.x}%` }}><small>แคมเปญ</small></span>}
      {r.here && <span className={`od-ruler-here od-ruler-here--${r.here.zone}`} style={{ left: `${r.here.x}%` }} />}
    </div>
    <div className="od-ruler-ticks" aria-hidden="true">
      {r.ticks.map((t) => <span key={t.value} className={t.value === 1 ? "is-avg" : ""} style={{ left: `${t.x}%` }}>{t.value === 1 ? `เฉลี่ย ${brandCpl ? baht(brandCpl) : ""}` : `${t.value}×`}</span>)}
    </div>
  </figure>;
}

const STATE_ICON = { good: Check, ok: Check, warn: AlertTriangle, bad: CircleX, info: Info };
const STATE_WORD = { good: "ดี", ok: "ผ่าน", warn: "ระวัง", bad: "เกินเกณฑ์", info: "ข้อมูลประกอบ" };
/** รายการสิ่งที่เกณฑ์ดู — โน้ตใต้ข้อขึ้นเฉพาะข้อที่ไม่ผ่าน (อาร์ต 11 ธ.ค. "คำใช้เยอะเกินไป") */
export function Checks({ list, label = "สิ่งที่เกณฑ์ใช้ตัดสิน" }) {
  return <ul className="od-checks" aria-label={label}>{list.map((c) => {
    const Icon = STATE_ICON[c.state];
    return <li key={c.key} className="od-check" data-key={c.key} data-state={c.state}>
      <Icon size={17} aria-hidden="true" /><span className="od-check-label">{c.label}<span className="op-sr"> ({STATE_WORD[c.state]})</span></span>
      <b>{c.value}</b>{c.note && (c.state === "warn" || c.state === "bad") && <small>{c.note}</small>}
    </li>;
  })}</ul>;
}

/** ตัวเลขอื่นจาก Meta — พับไว้ท้ายสุด · items = [ชื่อ, ค่า] (ค่า null = ไม่ขึ้นข้อนั้น) */
export function MoreNumbers({ items }) {
  const shown = items.filter(([, v]) => v != null);
  if (!shown.length) return null;
  return <details className="od-more"><summary>ตัวเลขอื่นจาก Meta</summary>
    <dl>{shown.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  </details>;
}

/** แท่งค่าแอดรายวัน + เส้นประงบ/วัน · ตัวเลขใต้แท่ง = ต้นทุนต่อแชทสีตามเขต
    เกิน 14 วัน (ดูทั้งเดือน) = ใต้แท่งเหลือวันที่เป็นระยะ ตัวเลขรายวันอยู่ใน title ของแท่ง ไม่อัดตัวเลข 30 ช่อง */
export function DailyChart({ b, title = "7 วันล่าสุด", noun = "แชท" }) {
  if (!b.days.length) return null;
  const dense = b.days.length > 14;
  const step = Math.ceil(b.days.length / 7);
  const tip = (d) => `${dayOf(d.day)} · ค่าแอด ${baht(d.spend)} · ${d.leads} ${noun}${d.cpl != null ? ` · ${baht(d.cpl)}/${noun}` : ""}`;
  return <section className="od-week" aria-labelledby="od-week-h">
    <header className="od-sec-head"><h3 id="od-week-h">{title}</h3>
      <p className="od-key"><span><i className="od-key-bar" aria-hidden="true" />ค่าแอด</span>{b.budget != null && <span className="od-key-budget"><i aria-hidden="true" />งบ {baht(b.budget)}/วัน</span>}{!dense && <span>ตัวเลข = ต่อ{noun}</span>}</p></header>
    <div className={`od-chart${dense ? " is-dense" : ""}`} style={{ "--od-days": b.days.length }}>
      <div className="od-bars" aria-hidden="true">
        {b.budgetY != null && <i className="od-budget-line" style={{ bottom: `${b.budgetY}%` }} />}
        {b.days.map((d) => <span key={d.day} className="od-bar" title={tip(d)}><i style={{ height: `${Math.max(d.h, d.spend > 0 ? 2 : 0)}%` }} /></span>)}
      </div>
      <ol className="od-daylist">{b.days.map((d, i) => dense
        ? <li key={d.day}>{i % step === 0 && <span className="od-day-date">{dayOf(d.day)}</span>}</li>
        : <li key={d.day}>
          <span className="od-day-date">{dayOf(d.day)}</span>
          <b className={`od-cpl od-cpl--${d.zone ?? "none"}`}>{d.cpl != null ? baht(d.cpl) : `ไม่มี${noun}`}</b>
          <small>{baht(d.spend)} · {d.leads} {noun}</small>
        </li>)}</ol>
    </div>
  </section>;
}

/** แถวชิ้นงานในแคมเปญ — ภาพย่อ · ชื่อ · คำตัดสิน · ต้นทุนต่อแชท · ค่าแอด (สัดส่วน) · กด = onOpen(ลำดับ) */
export function CreativeRows({ list, onOpen, noun = "แชท" }) {
  return <section className="od-cr" aria-labelledby="od-cr-h">
    <header className="od-sec-head"><h3 id="od-cr-h">ชิ้นงาน <small>{list.length}</small></h3></header>
    {list.length ? <ul>{list.map((c, i) => <li key={c.key}><button type="button" className="od-cr-row" data-cr-index={i} onClick={() => onOpen(i)} aria-label={`ดูชิ้นงาน ${c.creative}`}>
      <Thumb item={c} />
      <span className="od-cr-main"><b>{c.creative}</b>
        <span className={`od-cr-verdict od-cr-verdict--${actionTone(c)}`}><i aria-hidden="true" />{actionLabel(c)}</span>
        {c.why && <small>{c.why}</small>}</span>
      <span className="od-cr-num od-cr-num--cpl"><b>{c.cpl != null ? baht(c.cpl) : "—"}</b><small>ต่อ{noun}</small></span>
      <span className="od-cr-num od-cr-num--spend"><b>{baht(c.spend ?? 0)}</b><small>{Math.round(c.share * 100)}% ของค่าแอด</small>
        <i className="od-share" aria-hidden="true"><i style={{ width: `${Math.round(c.share * 100)}%` }} /></i></span>
    </button></li>)}</ul> : <p className="op-muted">ยังไม่มีชิ้นงานในแคมเปญนี้</p>}
  </section>;
}
