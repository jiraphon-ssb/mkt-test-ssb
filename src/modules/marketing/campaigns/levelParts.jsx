/* ชิ้นส่วนหน้าแคมเปญเจาะ 3 ชั้น (สเปก 2026-12-11-campaign-drilldown)
   ภาษาภาพเดียวกับหน้า Optimize แอด (.op) · ไม่มีคำตัดสิน — ตัวเลข เทียบช่วงก่อน และการตั้งค่าที่มีจริง */
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ExternalLink, Image as ImageIcon, Film, Images, PanelRightOpen } from "lucide-react";
import { Dropdown } from "../ui/Dropdown.jsx";
import { mediaView } from "../creatives/creativeMedia.js";
import { creativeFormatOf } from "../creatives/creativeLibrary.js";
import { Pagination } from "../ui/Pagination.jsx";
import { usePagination } from "../ui/usePagination.js";
import { fmtInt, fmtMoney, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { costPerNoun, trendOf } from "../ads/glossary.js";
import { pctWhole } from "./campaignTree.js";

const money = (v) => (v == null ? null : fmtMoney(v));
const int = (v) => (v == null ? null : fmtInt(v));
const pct = (v) => (v == null ? null : fmtPct(v));
const times = (v) => (v == null ? null : `${fmtNum(v, 2)}×`);

/** ▲/▼ % เทียบช่วงก่อน · เปลี่ยน < 5% = ทรงตัว (กติกาเดียวกับทั้งแอป) · ไม่มีช่วงก่อน = ไม่แสดง */
function deltaOf(d, sense = "higher") {
  if (d == null || !Number.isFinite(d)) return null;
  const { good, word } = trendOf(d, sense);
  return { text: `${d >= 0 ? "▲" : "▼"} ${fmtNum(Math.abs(d), 2)}%${word ? ` ${word}` : ""}`, tone: good == null ? "" : good ? "good" : "bad" };
}

/** ‹ n / N › ข้ามไปพี่น้องในชั้นเดียวกัน */
export function Stepper({ word, at, count, onGo }) {
  if (count < 2 || at < 0) return null;
  return <div className="lv-stepper" role="group" aria-label={`เลื่อนดู${word}`}>
    <button type="button" aria-label={`${word}ก่อนหน้า`} disabled={at <= 0} onClick={() => onGo(at - 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
    <span>{at + 1} / {count}</span>
    <button type="button" aria-label={`${word}ถัดไป`} disabled={at >= count - 1} onClick={() => onGo(at + 1)}><ChevronRight size={16} aria-hidden="true" /></button>
  </div>;
}

/* ---------- หัวชั้น: ชื่อใหญ่ + บรรทัดบริบท + ตัวเลข 5 ช่อง ---------- */
export function LevelHeader({ id, name, meta, node, noun, compareLabel, headRef, aside = null }) {
  const kpis = [
    ["ค่าแอด", fmtMoney(node.spend), deltaOf(node.delta?.spend, "neutral")],
    [noun, fmtInt(node.leads), deltaOf(node.delta?.leads, "higher")],
    [costPerNoun(noun), node.cpl == null ? "—" : fmtMoney(node.cpl), deltaOf(node.delta?.cpl, "lower")],
    ["ความถี่", node.frequency == null ? "—" : `${fmtNum(node.frequency, 2)}×`, deltaOf(node.delta?.frequency, "lower")],
    ["CTR ลิงก์", node.linkCtr == null ? "—" : fmtPct(node.linkCtr), null],
  ];
  const compared = kpis.some(([, , d]) => d);
  return <header className="lv-head">
    <div className="lv-title">
      <h2 id={id} ref={headRef} tabIndex={-1}>{name}</h2>
      <p className="lv-meta">{meta}</p>
      {aside}
    </div>
    <dl className="lv-kpis">
      {kpis.map(([label, value, d]) => <div key={label}><dt>{label}</dt><dd><b>{value}</b>{d && <small className={`lv-delta ${d.tone}`}>{d.text}</small>}</dd></div>)}
    </dl>
    {compared && <p className="lv-compare">เทียบ{compareLabel}</p>}
  </header>;
}

/* ---------- แผนที่เงิน: แถบละชุด ช่องละแอด · สีไล่ตามต้นทุนต่อแชทเทียบเฉลี่ยแคมเปญ (ข้อเท็จจริง ไม่ใช่คำตัดสิน) ---------- */
const TONE_WORD = ["ต่ำกว่าเฉลี่ยมาก", "ต่ำกว่าเฉลี่ย", "ใกล้เฉลี่ย", "สูงกว่าเฉลี่ย", "สูงกว่าเฉลี่ยมาก"];
const cellText = (c, noun) => `${c.name} · ค่าแอด ${fmtMoney(c.spend)} · ${noun} ${fmtInt(c.leads)} · ${costPerNoun(noun)} ${c.cpl == null ? `ยังไม่มี${noun}` : `${fmtMoney(c.cpl)} (${TONE_WORD[c.tone]})`}`;

export function MoneyMap({ map, noun, setWord, onSet, onAd }) {
  const [hot, setHot] = useState(null);
  const max = Math.max(...map.map((s) => s.spend), 1);
  const totalSpend = map.reduce((n, s) => n + s.spend, 0);
  const totalLeads = map.flatMap((s) => s.cells).reduce((n, c) => n + c.leads, 0);
  return <section className="lv-map" aria-labelledby="lv-map-h">
    <header className="lv-sec-head">
      <h3 id="lv-map-h">เงินไปที่ไหน</h3>
      <p className="lv-map-key" aria-hidden="true">{costPerNoun(noun)} <span>ต่ำ</span><i className="lv-ramp" /><span>สูง</span><i className="lv-cell-none" /><span>ยังไม่มี{noun}</span></p>
    </header>
    <p className="lv-map-explain">ความกว้าง = ค่าแอด · สี = {costPerNoun(noun)}{totalLeads > 0 && <> เทียบเฉลี่ย <b>{fmtMoney(totalSpend / totalLeads)}</b></>}</p>
    <ol className="lv-map-rows">
      {map.map((set, si) => <li key={set.key} className="lv-map-row" style={{ "--i": si }}>
        {onSet ? <button type="button" className="lv-map-name" onClick={() => onSet(set.key)} aria-label={`ดู${setWord} ${set.name}`}><b>{set.name}</b><small>{fmtMoney(set.spend)} · {pctWhole(set.share)}</small></button>
          : <span className="lv-map-name"><b>{set.name}</b><small>{fmtMoney(set.spend)} · {pctWhole(set.share)}</small></span>}
        <div className="lv-map-track"><div className="lv-map-bar" style={{ width: `${(set.spend / max) * 100}%` }}>
          {set.cells.map((c) => {
            const wide = (c.spend / max) > 0.16;
            return <button key={c.key} type="button" className="lv-cell" data-tone={c.tone ?? "none"} style={{ flexGrow: c.spend }}
              aria-label={cellText(c, noun)} onClick={() => onAd(set.key, c.key)}
              onMouseEnter={() => setHot({ ...c, set: set.name })} onFocus={() => setHot({ ...c, set: set.name })} onMouseLeave={() => setHot(null)} onBlur={() => setHot(null)}>
              {wide && <span>{c.name}<small>{fmtMoney(c.spend)}</small></span>}
            </button>;
          })}
        </div></div>
      </li>)}
    </ol>
    {/* บรรทัดอ่านค่า: ชี้/โฟกัสช่องไหน ขึ้นรายละเอียดตรงนี้ (แทน tooltip ลอย — คีย์บอร์ดก็เห็น) */}
    <p className="lv-map-readout" aria-hidden="true">{hot
      ? <><b>{hot.name}</b><span>{hot.set}</span><span>ค่าแอด <b>{fmtMoney(hot.spend)}</b></span><span>{noun} <b>{fmtInt(hot.leads)}</b></span><span>{costPerNoun(noun)} <b>{hot.cpl == null ? "—" : fmtMoney(hot.cpl)}</b></span></>
      : <span>ชี้ที่ช่องเพื่อดูตัวเลข · กดเพื่อเปิดแอด</span>}</p>
  </section>;
}

/* ---------- ตารางลูก (ชุดโฆษณา / แอด) เรียงได้ด้วยหัวคอลัมน์ ---------- */
const FIELD = { name: "name", ads: "adCount", spend: "spend", leads: "leads", cpl: "cpl", ctr: "linkCtr", freq: "frequency" };
const FIRST = { name: "asc", cpl: "asc" };
const PAGE_SIZES = [20, 50, 100];
/**
 * ตารางชุดโฆษณา / แอด เรียงได้ด้วยหัวคอลัมน์
 * subOf(row) = บรรทัดเล็กใต้ชื่อ (รายการรวมทุกแคมเปญบอกต้นทาง) · onDetail(row) = ปุ่มท้ายแถวเปิดหน้ารายละเอียด
 * paged = แบ่งหน้า (รายการรวมอาจยาวหลายร้อยแถว) · tools = ชิปกรอง/ค้นหาบนหัว · empty = ข้อความเมื่อไม่มีแถว
 */
export function NodeTable({ title, rows, noun, onOpen, showAds = false, showMedia = false, hint = null, id, subOf = null, onDetail = null, detailLabel = "ดูรายละเอียด", paged = false, tools = null, empty = null, as: Tag = "h3" }) {
  const [[key, dir], setSort] = useState(["spend", "desc"]);
  const f = FIELD[key];
  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const x = a[f], y = b[f];
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    const r = typeof x === "string" ? x.localeCompare(y, "th") : x - y;
    return dir === "asc" ? r : -r;
  }), [rows, f, dir]);
  const pager = usePagination(sorted, { storageKey: "ssb.campaigns.levelPageSize", sizes: PAGE_SIZES, defaultSize: 20, resetKey: sorted });
  const shown = paged ? pager.pageItems : sorted;
  const cols = [["name", title], ...(showAds ? [["ads", "แอด"]] : []), ["spend", "ค่าแอด"], ["leads", noun], ["cpl", costPerNoun(noun)], ["ctr", "CTR ลิงก์"], ["freq", "ความถี่"]];
  const sortBy = (k) => setSort(([k0, d]) => (k0 === k ? [k, d === "desc" ? "asc" : "desc"] : [k, FIRST[k] ?? "desc"]));
  return <section className="lv-table" aria-labelledby={id}>
    <header className="lv-sec-head lv-table-head"><div className="lv-table-title"><Tag id={id}>{title} <small>{rows.length}</small></Tag>{hint && <p>{hint}</p>}</div>{tools && <div className="lv-table-tools">{tools}</div>}</header>
    {rows.length > 0 && <div className="lv-mobile-sort"><Dropdown label="เรียงตาม" options={cols} value={key} onChange={sortBy} /><button type="button" className="lv-sort-direction" aria-label={dir === "desc" ? "เปลี่ยนเป็นเรียงน้อยไปมาก" : "เปลี่ยนเป็นเรียงมากไปน้อย"} onClick={() => setSort([key, dir === "desc" ? "asc" : "desc"])}>{dir === "desc" ? <ArrowDown size={16} /> : <ArrowUp size={16} />}</button></div>}
    {rows.length === 0 ? <div className="cp-empty"><b>{empty ?? `ไม่มี${title}ในช่วงนี้`}</b></div>
    : <div className={`lv-grid${showAds ? " has-ads" : ""}${onDetail ? " has-detail" : ""}`} role="table" aria-labelledby={id}>
      <div className="lv-grid-head" role="row">{cols.map(([k, label]) => <span key={k} role="columnheader" aria-sort={key === k ? (dir === "asc" ? "ascending" : "descending") : "none"}>
        <button type="button" className="lv-sort" aria-pressed={key === k} onClick={() => sortBy(k)}>{label}{key === k && (dir === "desc" ? <ArrowDown size={12} aria-hidden="true" /> : <ArrowUp size={12} aria-hidden="true" />)}</button></span>)}
        {onDetail && <span role="columnheader" aria-hidden="true" />}</div>
      {shown.map((r) => <div key={r.key} className="lv-grid-row" role="row" onClick={() => onOpen(r)}>
        <span role="cell" className={`lv-cell-name${showMedia ? " has-media" : ""}`}>{showMedia && <AdThumbnail row={r} />}<div className="lv-name-text"><button type="button" onClick={(e) => { e.stopPropagation(); onOpen(r); }} title={r.name}>{r.name}</button>
          {subOf && <small className="lv-sub" title={subOf(r)}>{subOf(r)}</small>}
          </div></span>
        {showAds && <span role="cell" data-label="แอด">{fmtInt(r.adCount)}</span>}
        <span role="cell" className="lv-spend" data-label="ค่าแอด"><b>{fmtMoney(r.spend)}</b><small title="สัดส่วนค่าแอดของรายการที่แสดง">{pctWhole(r.share)} ของรายการ</small><i className="lv-share" aria-hidden="true"><b style={{ width: `${(r.share ?? 0) * 100}%` }} /></i></span>
        <span role="cell" data-label={noun}>{fmtInt(r.leads)}</span>
        <span role="cell" data-label={costPerNoun(noun)}>{r.cpl == null ? "—" : fmtMoney(r.cpl)}</span>
        <span role="cell" data-label="CTR ลิงก์">{r.linkCtr == null ? "—" : fmtPct(r.linkCtr)}</span>
        <span role="cell" data-label="ความถี่">{r.frequency == null ? "—" : `${fmtNum(r.frequency, 2)}×`}</span>
        {onDetail && <span role="cell" className="lv-detail"><button type="button" aria-label={`${detailLabel} ${r.name}`} title={detailLabel} onClick={(e) => { e.stopPropagation(); onDetail(r); }}><PanelRightOpen size={15} aria-hidden="true" /></button></span>}
      </div>)}
    </div>}
    {paged && rows.length > PAGE_SIZES[0] && <Pagination pager={pager} sizes={PAGE_SIZES} unit={title} label={`แบ่งหน้า${title}`} />}
  </section>;
}

/** ภาพย่อใช้สื่อเดิมของแอด · ไม่มีภาพหรือโหลดไม่ได้ = ไอคอนรูปแบบ */
function AdThumbnail({ row }) {
  const src = mediaView(row.asset).items[0]?.src;
  const [failed, setFailed] = useState(null);
  const format = creativeFormatOf(row);
  const Icon = format === "video" ? Film : format === "carousel" ? Images : ImageIcon;
  return <div className="lv-thumbnail" aria-hidden="true">
    {src && failed !== src ? <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} /> : <Icon size={20} />}
  </div>;
}

/* ---------- การตั้งค่า: ชื่อ : ค่า · ไม่มีค่า = บอกว่ายังไม่ได้ดึง ไม่เดา ---------- */
export function SettingsList({ id, title, items, missing = "ยังไม่ได้ดึงจาก Meta", note = null }) {
  return <section className="lv-settings" aria-labelledby={id}>
    <header className="lv-sec-head"><h3 id={id}>{title}</h3>{note && <p>{note}</p>}</header>
    <dl className="lv-kv">{items.map(([k, v]) => <div key={k} className={v == null ? "is-missing" : undefined}>
      <dt>{k}</dt><dd>{v == null ? <span>{missing}</span> : typeof v === "object" && v.href
        ? <a href={v.href} target="_blank" rel="noreferrer">{v.text}<ExternalLink size={12} aria-hidden="true" /></a> : v}</dd>
    </div>)}</dl>
  </section>;
}

/** การตั้งค่าชุดโฆษณาที่ยังไม่ได้ดึง — ช่องเส้นประ "รอข้อมูล" ทุกช่อง แบ่งกลุ่มตาม Meta */
export function PendingSettings({ groups }) {
  return <div className="lv-pending">{groups.map((g) => <section key={g.title} className="lv-pending-group" aria-label={g.title}>
    <h4>{g.title}</h4>
    <dl>{g.fields.map((f) => <div key={f}><dt>{f}</dt><dd>รอข้อมูล</dd></div>)}</dl>
  </section>)}</div>;
}

/* ---------- ตัวเลขอื่น (พับไว้) · ROAS ของ Meta อยู่ที่นี่เท่านั้น ---------- */
export function MoreNumbers({ node }) {
  const groups = [
    ["การใช้เงิน", [["CPM", money(node.cpm)], ["CPC", money(node.cpc)], ["CPC ลิงก์", money(node.linkCpc)]]],
    ["การเข้าถึง", [["การแสดงผล", int(node.impressions)], ["เข้าถึง (รวมรายวัน)", int(node.reach)], ["คลิกลิงก์", int(node.linkClicks)], ["CTR ทั้งหมด", pct(node.ctr)]]],
    ["ยอดขาย (Meta)", [["รายได้ที่ Meta เห็น", money(node.revenue)], ["ROAS (Meta)", node.roas == null ? "—" : times(node.roas)]]],
  ];
  return <details className="od-more lv-more"><summary>ตัวเลขอื่น</summary>
    <div className="lv-more-grid">{groups.map(([title, items]) => <section key={title} aria-label={title}>
      <h4>{title}</h4>
      <dl className="lv-kv">{items.filter(([, v]) => v != null).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>)}</div>
  </details>;
}
