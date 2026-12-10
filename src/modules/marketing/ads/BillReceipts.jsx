/* รายการใบเสร็จ + หน้าต่างรายละเอียดบิล (29 ก.ย.)
   1 แถว = Meta ตัดบัตร 1 ครั้ง · กดแถว = หน้าต่างบอกว่าบิลนี้จ่ายค่าแอดวันไหน แคมเปญ/โฆษณาอะไร เท่าไร
   สถานะขึ้นเฉพาะที่ผิดปกติ (ตัดสำเร็จ = เงียบ) */
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Copy, ExternalLink } from "lucide-react";
import { Sheet } from "../detail/Sheet.jsx";
import { fmtNum } from "../dash/charts/theme.js";
import { BILL_KIND_TEXT, billingHubUrl } from "./billList.js";
import { billBreakdown } from "./billDetail.js";
import { coverText, dayTh, money, timeTh } from "./billFormat.js";

const KIND_TONE = { failed: "rose", declined: "rose", chargeback: "rose", refund: "amber", chargeback_reversal: "amber" };
const KIND_NOTE = {
  failed: "Meta พยายามตัดบัตรแต่ไม่สำเร็จ — ไม่มีเงินออก ตรวจบัตร/วิธีชำระเงินใน Billing hub ก่อนแอดหยุด",
  declined: "ธนาคารปฏิเสธการตัดบัตร — ไม่มีเงินออก ตรวจบัตร/วิธีชำระเงินใน Billing hub ก่อนแอดหยุด",
  refund: "Meta คืนเงินเข้าบัตร — ยอดนี้ไม่ใช่ค่าใช้จ่าย ใช้ปรับยอดกับฝ่ายบัญชี",
  chargeback: "มีการเรียกเงินคืนผ่านธนาคาร (chargeback) — Meta อาจระงับบัญชี ตรวจใน Billing hub",
  chargeback_reversal: "ยกเลิกการเรียกเงินคืน — เงินกลับไปเป็นค่าใช้จ่ายตามเดิม",
};
const COVER_FLAG = { over: ["rose", "ตัดเกินค่าแอด"], nodata: ["amber", "ค่าแอดย้อนไม่ถึง"], pending: ["amber", "รอค่าแอดวันนั้น"], vatcheck: ["amber", "เช็ก VAT"] };

/** ปุ่มคัดลอกเลขรายการ — ฝ่ายบัญชีเอาไปค้นใน Billing hub / ลงบัญชี */
function CopyRef({ value }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return undefined; const t = setTimeout(() => setDone(false), 1500); return () => clearTimeout(t); }, [done]);
  return <button type="button" className="bl-copy" aria-label={done ? "คัดลอกเลขรายการแล้ว" : `คัดลอกเลขรายการ ${value}`} title="คัดลอก"
    onClick={(e) => { e.stopPropagation(); navigator.clipboard?.writeText(value).then(() => setDone(true), () => {}); }}>
    {done ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
  </button>;
}

/* รายการใบเสร็จ (ทำให้ง่ายลง 29 ก.ย.: "ใช้งานยาก ไม่ต้องอะไรเยอะ") — 1 แถว = 1 ปุ่ม: วันที่ · บัญชี · ยอด
   ช่วงค่าแอดที่ครอบคลุม / เลขรายการ / แคมเปญ อยู่ในหน้าต่างรายละเอียดบิล · ป้ายขึ้นเฉพาะที่ผิดปกติ
   known = รู้ค่าแอดแล้ว — ยังโหลด/พัง ระบบยังไม่รู้ว่าบัญชีไหนเชื่อม ห้ามติดป้าย "นอกระบบ" (เจอบนหน้าจริงระหว่างโหลด 29 ก.ย.) */
const FIRST_ROWS = 15;
const tagOf = (i, known) => {
  if (i.kind !== "charge") return [KIND_TONE[i.kind] ?? "rose", BILL_KIND_TEXT[i.kind] ?? i.kind];
  const cf = COVER_FLAG[i.coverStatus];
  /* ตัดเกิน / เกินถ้าไม่คิด VAT บอกยอดด้วย (ฐานเดียวกับยอดที่ตัด) */
  if (cf && (i.coverStatus === "over" || i.coverStatus === "vatcheck") && i.uncoveredGross > 0) return [cf[0], `${i.coverStatus === "over" ? "ตัดเกินค่าแอด" : "เกินถ้าไม่คิด VAT"} ${money(i.uncoveredGross)}`];
  if (cf) return cf;
  if (known && !i.connected) return ["rose", "นอกระบบ"];
  return null;
};
export function ReceiptList({ items, known = true, markFor, onOpen, emptyText }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, FIRST_ROWS);
  if (!items.length) return <p className="aw-key bl-empty">{emptyText}</p>;
  return <>
    <ul className="bl-list" aria-label="รายการบิล">
      {shown.map((i, idx) => {
        const tag = tagOf(i, known);
        const cont = idx > 0 && shown[idx - 1].date === i.date;   // วันเดียวกันติดกัน = ไม่พิมพ์วันซ้ำ (ชื่อปุ่มยังบอกวัน)
        const name = i.brandName || i.accountName;
        return <li key={i.key} className={i.kind === "charge" ? "" : "is-problem"}>
          <button type="button" className="bl-item" onClick={() => onOpen(i)} aria-label={`ดูรายละเอียดบิล ${dayTh(i.date)} ${name} ${money(i.amount)}`}>
            <span className={`bl-item-date${cont ? " is-cont" : ""}`}><b>{dayTh(i.date)}</b>{timeTh(i.eventTime) && <small>{timeTh(i.eventTime)} น.</small>}</span>
            <span className="bl-item-acc">{markFor(i)}<span><b>{name}</b>{i.brandName && <small>{i.accountName}</small>}</span></span>
            <span className="bl-item-tag">{tag && <span className={`aw-flag aw-flag--${tag[0]}`}>{tag[1]}</span>}</span>
            <b className="bl-item-amt">{money(i.amount)}</b>
            <ChevronRight size={16} aria-hidden="true" className="bl-item-go" />
          </button>
        </li>;
      })}
    </ul>
    {items.length > FIRST_ROWS && <button type="button" className="bl-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
      {all ? "แสดงน้อยลง" : `ดูทั้งหมด ${items.length} รายการ`}</button>}
  </>;
}

/* ---------- หน้าต่างรายละเอียดบิล (รื้อ 10 ธ.ค. 69) ----------
   หัว: แบรนด์ซ้าย ยอดขวา · แถวเลขรายการ+คัดลอก+Billing hub · ยอดบิลแตกเป็นส่วนประกอบ · ค่าแอดรายวัน · แคมเปญ/โฆษณา
   สีกลาง (หมึก) ทั้งหน้าต่าง — น้ำเงินสงวนให้แผน · เหลืองเฉพาะส่วนที่ยังไม่มีค่าแอดรองรับ */

/** ค่าแอดรายวันที่บิลนี้จ่าย — แท่งเต็มความกว้าง ป้ายวันทุกแท่ง · ≤ 7 วันพิมพ์ยอดบนแท่ง (มากกว่านั้นดูยอดตอนชี้) */
function DayBars({ days }) {
  const max = Math.max(...days.map((d) => d.amount), 0);
  const dense = days.length > 7;
  const tick = (i) => !dense || i === 0 || i === days.length - 1 || i % 5 === 0;
  return <ol className={`bs-days${dense ? " is-dense" : ""}`} aria-label="ค่าแอดรายวันที่บิลนี้จ่าย" style={{ "--n": days.length }}>
    {days.map((d, i) => <li key={d.day} data-day={d.day} className={`bs-day${d.whole ? "" : " is-part"}`}
      title={`${dayTh(d.day)} · ${money(d.amount)}${d.whole ? "" : ` จาก ${money(d.daySpend)} (ตัดบัตรกลางวัน)`}`}>
      <span className={`bs-day-amt${dense ? " ads-sr-only" : ""}`}>{money(d.amount)}</span>
      <span className="bs-day-col" aria-hidden="true"><i style={{ height: `${max > 0 ? Math.max(4, (d.amount / max) * 100) : 0}%` }} /></span>
      <span className={`bs-day-lbl${tick(i) ? "" : " ads-sr-only"}`}>{dayTh(d.day)}{!d.whole && <small> บางส่วน</small>}</span>
    </li>)}
  </ol>;
}

/** ยอดบิลนี้ประกอบด้วยอะไร — ส่วนต่างๆ บวกกันได้ยอดบิลพอดี (แถบเดียว + รายการมีป้าย ไม่ใช้สีอย่างเดียว) */
function BillParts({ item, b }) {
  const parts = [
    { key: "spend", label: `ค่าแอด ${b.days.length} วัน`, value: b.covered, tone: "spend" },
    { key: "vat", label: "VAT ที่ Meta เก็บ", value: b.vat, tone: "vat" },
    { key: "round", label: "จับคู่กับค่าแอดรายวันไม่ได้", hint: "อยู่ในเกณฑ์ปัดเศษ/เวลาตัดบัตร (≤ 0.5% หรือค่าแอดของวันที่ตัด) — ไม่ใช่ตัดเกิน", value: b.unallocated, tone: "round" },
    { key: "uncovered", label: item.coverStatus === "pending" ? "รอค่าแอดวันนั้นเข้าระบบ" : "ไม่มีค่าแอดที่ระบบเห็นรองรับ", value: b.uncovered, tone: "warn" },
  ].filter((p) => p.value > 0.004);
  const total = parts.reduce((n, p) => n + p.value, 0);
  return <div className="bs-parts">
    <div className="bs-parts-bar" aria-hidden="true">{parts.map((p) => <i key={p.key} className={p.tone} style={{ flexGrow: p.value }} />)}</div>
    <ul aria-label="ยอดบิลนี้ประกอบด้วย">{parts.map((p) => <li key={p.key} className={p.tone} title={p.hint}>
      <span className="bs-part-key" aria-hidden="true" />
      <span className="bs-part-label">{p.label}{p.hint && <small>{p.hint}</small>}</span>
      <span className="bs-part-pct">{total > 0 ? `${fmtNum((p.value / total) * 100, 1)}%` : ""}</span>
      <b data-amount={p.value.toFixed(2)}>{money(p.value)}</b>
    </li>)}</ul>
  </div>;
}

/* ภาพย่อจาก Meta หมดอายุได้ — เสียแล้วกลับเป็นอักษรแรก ไม่ปล่อยกรอบภาพแตก */
function Thumb({ ad }) {
  const [broken, setBroken] = useState(false);
  return ad.thumb && !broken ? <img src={ad.thumb} alt="" loading="lazy" onError={() => setBroken(true)} />
    : <span className="bs-thumb" aria-hidden="true">{ad.name.slice(0, 1)}</span>;
}

function CampaignBlock({ c }) {
  const top = c.ads.slice(0, 3), rest = c.ads.slice(3);
  const Ad = ({ ad }) => <li>
    <Thumb ad={ad} />
    <span><b title={ad.name}>{ad.name}</b>{ad.adSet && <small>{ad.adSet}</small>}</span>
    <span className="num">{money(ad.amount)}</span>
  </li>;
  return <div className="bs-camp">
    <div className="bs-camp-head"><b>{c.name}</b><span className="num">{money(c.amount)}</span><small className="zinc num">{fmtNum(c.share * 100, 2)}%</small></div>
    <div className="bs-share" aria-hidden="true"><i style={{ width: `${c.share * 100}%` }} /></div>
    <ul className="bs-ads">{top.map((ad) => <Ad key={ad.key} ad={ad} />)}</ul>
    {rest.length > 0 && <details className="bs-more"><summary>อีก {rest.length} โฆษณา · {money(rest.reduce((n, ad) => n + Math.round(ad.amount * 100), 0) / 100)}</summary><ul className="bs-ads">{rest.map((ad) => <Ad key={ad.key} ad={ad} />)}</ul></details>}
  </div>;
}

export function BillSheet({ item, cards, spendKnown, dataFrom, mark, onClose }) {
  const b = useMemo(() => billBreakdown({ item, cards: cards ?? [] }), [item, cards]);
  const name = item.brandName || item.accountName;
  const time = timeTh(item.eventTime);
  const partial = b.days.some((d) => !d.whole);
  const cover = coverText(item);
  const ok = item.kind === "charge";
  let body;
  if (!ok) body = <p className="bs-note">{KIND_NOTE[item.kind] ?? "รายการนี้ไม่ใช่การตัดบัตรที่สำเร็จ"}</p>;
  else if (!item.connected) body = <p className="bs-note">บัญชีนี้ยังไม่ได้เชื่อมเข้าระบบ — ระบบไม่เห็นค่าแอดรายวันของบัญชีนี้ จึงแตกบิลเป็นแคมเปญ/โฆษณาไม่ได้ เชื่อมบัญชีในหน้าตั้งค่าโฆษณาก่อน</p>;
  else if (!spendKnown) body = <p className="bs-note">ค่าแอดยังโหลดไม่เสร็จ (หรือหน้าหลักแสดงข้อมูลจำลอง) — ยังแตกบิลเป็นแคมเปญไม่ได้</p>;
  else if (!b.days.length) body = <p className="bs-note">ข้อมูลค่าแอดย้อนไม่ถึงช่วงที่บิลนี้จ่าย{dataFrom ? ` (ระบบมีค่าแอดตั้งแต่ ${dayTh(dataFrom)})` : ""} — แตกบิลเป็นแคมเปญไม่ได้</p>;
  else body = <>
    <section className="bs-sec" aria-labelledby="bs-pay-title">
      <h3 id="bs-pay-title">บิลนี้จ่ายค่าแอด {b.days.length} วัน{cover ? <span> · {cover}</span> : ""}</h3>
      <BillParts item={item} b={b} />
      <DayBars days={b.days} />
      {partial && <p className="bs-foot">วันที่บิลจ่ายแค่บางส่วน (ตัดบัตรกลางวัน) แบ่งให้โฆษณาตามสัดส่วนค่าแอดของวันนั้น</p>}
    </section>
    <section className="bs-sec" aria-labelledby="bs-camp-title">
      <h3 id="bs-camp-title">แยกตามแคมเปญ · โฆษณา <span>{b.campaigns.length} แคมเปญ</span></h3>
      {/* 5 แคมเปญแรกพอให้เห็นภาพ — ที่เหลือพับไว้ (บิลใหญ่ของ JD1 ครอบคลุม 20 แคมเปญ) */}
      {b.campaigns.slice(0, 5).map((c) => <CampaignBlock key={c.name} c={c} />)}
      {b.campaigns.length > 5 && <details className="bs-more bs-more--camp"><summary>อีก {b.campaigns.length - 5} แคมเปญ · {money(b.campaigns.slice(5).reduce((n, c) => n + Math.round(c.amount * 100), 0) / 100) /* บวกเป็นสตางค์ */}</summary>
        {b.campaigns.slice(5).map((c) => <CampaignBlock key={c.name} c={c} />)}</details>}
    </section>
  </>;

  const head = <div className="bs-head">
    {mark}
    <div className="bs-who">
      <b>{name}</b>
      <span>{item.accountName} <span className="zinc">…{item.accountId.slice(-4)}</span>{!item.connected && <span className="aw-flag aw-flag--rose">นอกระบบ</span>}</span>
    </div>
    <div className="bs-total">
      <b className={`bs-amount${ok ? "" : " is-void"}`}>{money(item.amount)}</b>
      <span className={ok ? "" : "rose"}>{BILL_KIND_TEXT[item.kind] ?? item.kind} · {dayTh(item.date)}{time ? ` ${time} น.` : ""}</span>
    </div>
  </div>;
  const actions = <div className="bs-actions">
    <span className="bs-ref"><small>เลขรายการ</small>{item.transactionId ? <><code title={item.transactionId}>{item.transactionId}</code><CopyRef value={item.transactionId} /></> : <code>—</code>}</span>
    <a className="bs-hub" href={billingHubUrl(item.accountId)} target="_blank" rel="noreferrer">ใบเสร็จตัวจริงใน Billing hub <ExternalLink size={13} aria-hidden="true" /></a>
  </div>;

  return <Sheet className="bs-sheet" title={`${name} · ${money(item.amount)}`} head={head} subhead={actions} onClose={onClose}>
    {body}
  </Sheet>;
}
