import { useMemo, useRef, useState } from "react";
import { Dot } from "../creatives/CreativeViewer.jsx";
import { campaignDeliveryOf } from "../creatives/creativeStatus.js";
import { sortCampaigns } from "../adsCampaigns.js";
import { FATIGUE_LABEL, METRIC_LABEL, costPerNoun, resultNounOf, resultNounOfRows } from "../ads/glossary.js";
import { PlatformIcon, platformMeta } from "../ads/PlatformIcon.jsx";
import { fmtInt, fmtMoney, fmtPct, fmtNum } from "../dash/charts/theme.js";
import { Icon } from "../mktIcon.jsx";
import { ArrowDown, ArrowUp, PanelRightOpen } from "lucide-react";
import { Pagination } from "../ui/Pagination.jsx";
import { scrollToList } from "../ui/pagination.js";
import { usePagination } from "../ui/usePagination.js";

/* หน้าแคมเปญ = สมุดผลงาน (อาร์ต 11 ธ.ค. "เอาสิ่งที่ต้องลงมือทำออก เพราะมีในหน้าที่เราพึ่งทำไปแล้ว")
   คำตัดสิน / กลุ่มสิ่งที่ต้องทำ / ป้ายในแถว อยู่หน้า Optimize แอด — หน้านี้บอกตัวเลขกับการเปลี่ยนจากช่วงก่อนเท่านั้น
   กล่องยอดรวม/แถบแบ่งช่องทางถอด (อาร์ต "อันนี้ไม่เอา") — หน้าเริ่มที่รายการเลย · เรียงด้วยการกดหัวคอลัมน์ */
const PAGE_SIZES = [20, 50, 100];
/* หัวคอลัมน์ที่เรียงได้ → ช่องในแถว · กดครั้งแรก: ชื่อ/ต้นทุน = น้อยก่อน นอกนั้นมากก่อน */
const FIELD = { name: "name", spend: "spend", leads: "leads", cpl: "cpl", roas: "roas", ctr: "linkCtr", freq: "frequency" };
const FIRST_DIR = { name: "asc", cpl: "asc" };

/* 9 ธ.ค. 69 อาร์ต: เอาเส้นเทียบเฉลี่ยแบรนด์ (จุด + %) ออก → ตัวเลขตรงๆ แชท · ต้นทุนต่อแชท · ROAS (%Ads เอาออกตามอาร์ต) */

/* เทียบช่วงก่อน — ลูกศร + % สั้นๆ ใต้ตัวเลข · ไม่มีช่วงเทียบ = ไม่ขึ้น */
function Delta({ d, compareLabel }) {
  if (d == null) return null;
  return <small className="cp-delta" title={`เทียบ${compareLabel ?? "ช่วงก่อน"}`}>{d > 0 ? "▲" : d < 0 ? "▼" : "•"} {fmtNum(Math.abs(d), 2)}%</small>;
}

/* งบเดือน: แถบใช้ไป + ขีดน้ำเงิน = ควรถึงวันนี้ (ภาษาเดียวกับหน้าภาพรวม) */
function BudgetCell({ r }) {
  if (r.budget == null) return <div className="cp-metric cp-bud" data-label="งบเดือน"><span className="cp-no-value">ยังไม่ตั้งงบ</span></div>;
  if (r.monthSpend == null || r.pace?.used == null) return <div className="cp-metric cp-bud" data-label="งบเดือน"><span className="cp-no-value" title={`งบ ${fmtMoney(r.budget)}`}>ไม่มีข้อมูลเดือนนี้</span></div>;
  return <div className="cp-metric cp-bud" data-label="งบเดือน" title={`${fmtMoney(r.monthSpend)} / ${fmtMoney(r.budget)}`}>
    <div className="cp-bud-line"><span className="cp-track" role="img" aria-label={`ใช้ไป ${fmtPct(r.pace.used)} ของงบ ${fmtMoney(r.budget)} · ควรถึง ${fmtPct(r.pace.expected)}`}><i style={{ width: `${Math.min(100, r.pace.used * 100)}%` }} /><s style={{ left: `${Math.min(100, r.pace.expected * 100)}%` }} /></span><b className="mono">{Math.round(r.pace.used * 100)}%</b></div>
  </div>;
}

function NumCell({ label, value, delta = null, compareLabel }) {
  return <div className="cp-metric cp-num" data-label={label}><b className="mono">{value}</b><Delta d={delta} compareLabel={compareLabel} /></div>;
}

/* บรรทัดใต้ชื่อ: แบรนด์ · ช่องทาง · สถานะ · ครีเอทีฟล้า (ป้ายคำตัดสินถอด 11 ธ.ค. — อยู่หน้า Optimize) */
function NameCell({ r, extra, onOpen }) {
  const delivery = r.creatives ? campaignDeliveryOf(r) : { key: "unknown" };
  const tired = (r.creatives ?? []).filter((c) => c.fatigue).length;
  return <div className="cp-campaign-name"><PlatformIcon channel={r.platform} size={18} /><div><h3 title={r.name}><button type="button" title={r.name} onClick={(e) => { e.stopPropagation(); onOpen?.(r.key); }}>{r.name}</button></h3>
    <p>{[r.brand, r.platform, extra].filter(Boolean).join(" · ")}
      {delivery.key !== "unknown" && <> · <Dot status={delivery} /></>}
      {tired > 0 && <> · <span className="cp-tired">{FATIGUE_LABEL} {tired}</span></>}
      </p></div></div>;
}


function Cells({ r, compareLabel, hasBudget }) {
  return <>
    <NumCell label="ค่าแอด" value={fmtMoney(r.spend)} delta={r.delta?.spend} compareLabel={compareLabel} />
    <NumCell label={resultNounOf(r)} value={fmtInt(r.leads)} delta={r.delta?.leads} compareLabel={compareLabel} />
    <NumCell label={costPerNoun(resultNounOf(r))} value={r.cpl != null ? fmtMoney(r.cpl) : "—"} delta={r.delta?.cpl} compareLabel={compareLabel} />
    {/* Meta ไม่เห็นยอดขาย (แคมเปญทักแชท) = "—" ไม่ใช่ 0 */}
    <NumCell label={METRIC_LABEL.roasMeta} value={r.roas != null ? `${fmtNum(r.roas, 2)}×` : "—"} />
    <NumCell label="CTR ลิงก์" value={r.linkCtr != null ? fmtPct(r.linkCtr) : "—"} />
    <NumCell label="ความถี่" value={r.frequency != null ? `${fmtNum(r.frequency, 2)}×` : "—"} />
    {hasBudget && <BudgetCell r={r} />}
  </>;
}

export function CampaignsTable({ search = null, rows, loading = false, loadError = false, onRetry, compareLabel, onOpen, onDetail = null, scopeEmpty, loadErrorText = null }) {
  const [[sortKey, sortDir], setSort] = useState(["spend", "desc"]);
  /* มุมเดียว = แคมเปญ — มุมกลุ่มเป้าหมายถอดออก (อาร์ต 9 ธ.ค. 69 "ลบกลุ่มเป้าหมายออก") */
  const base = rows;
  const noun = useMemo(() => resultNounOfRows(base), [base]);
  const shown = useMemo(() => sortCampaigns(base, FIELD[sortKey], sortDir), [base, sortKey, sortDir]);
  /* แบ่งหน้าเฉพาะรายการ · ตัวกรอง/กลุ่ม/การเรียงเปลี่ยน → หน้า 1 */
  const listTop = useRef(null);
  const pager = usePagination(shown, { storageKey: "ssb.campaigns.pageSize", sizes: PAGE_SIZES, defaultSize: 20, resetKey: shown });
  /* คอลัมน์ตามข้อมูลที่มีจริง: งบขึ้นเมื่อมีแถวที่ตั้งงบ (สเปก 2026-09-26) */
  const hasBudget = shown.some((r) => r.budget != null);
  const unit = "แคมเปญ";
  const columns = [
    /* ความกว้างขั้นต่ำรวมต้องพอดีจอ 1024 (ชุด B ข้อ 4) */
    ["name", unit, "minmax(200px,2fr)"], ["spend", "ค่าแอด", "minmax(104px,.85fr)"], ["leads", noun, "minmax(44px,.4fr)"],
    ["cpl", costPerNoun(noun), "minmax(92px,.75fr)"], ["roas", METRIC_LABEL.roasMeta, "minmax(78px,.6fr)"],
    ["ctr", "CTR ลิงก์", "minmax(60px,.5fr)"], ["freq", "ความถี่", "minmax(56px,.45fr)"],
    ...(hasBudget ? [["budget", "งบเดือน", "minmax(120px,.9fr)"]] : []),
    ["expand", "", "28px"],
  ];
  const emptyText = scopeEmpty ? "ไม่มีข้อมูลแคมเปญในช่วงเวลาหรือช่องทางนี้" : "ไม่พบแคมเปญตามตัวกรองนี้";
  const sortBy = (key) => setSort(([k, d]) => (k === key ? [key, d === "desc" ? "asc" : "desc"] : [key, FIRST_DIR[key] ?? "desc"]));
  const ready = !loading && !loadError;
  return <>
    <section className="cp-workspace cp-view--campaign">
    <div className="cp-list-head">
      <div className="cp-list-title"><div><h2>รายการแคมเปญ</h2>{ready && <span>{shown.length} รายการ</span>}</div><p>เลือกชื่อแคมเปญเพื่อดูชุดโฆษณาและแอด</p></div>
      {search && <div className="cp-list-tools">{search}</div>}
    </div>
    {/* กำลังโหลด (สเปก 2026-09-26): ห้ามบอกว่าไม่มีข้อมูลระหว่างรอ */}
    {loadError ? <div className="cp-empty cp-load-failed" role="alert"><b>โหลดตัวเลขไม่สำเร็จ{loadErrorText ? ` · ${loadErrorText}` : ""}</b><span>ยังแสดงแคมเปญไม่ได้ ไม่ได้แปลว่าช่วงนี้ไม่มีแคมเปญ</span><button type="button" onClick={() => onRetry?.()}>ลองใหม่</button></div>
    : loading ? <div className="cp-empty" role="status"><b>กำลังโหลดแคมเปญ…</b></div> : <>
    <div ref={listTop} />
    {shown.length === 0 ? <div className="cp-empty"><b>{emptyText}</b></div> : <div className="cp-campaign-list cp-list" style={{ "--cp-cols": columns.map(([, , w]) => w).join(" ") }}>
      <div className="cp-list-labels">{columns.map(([key, label]) => (FIELD[key]
        ? <button key={key} type="button" className={`cp-lbl--${key} cp-sort`} aria-pressed={sortKey === key} onClick={() => sortBy(key)}>{label}
          {sortKey === key && (sortDir === "desc" ? <ArrowDown size={12} aria-hidden="true" /> : <ArrowUp size={12} aria-hidden="true" />)}</button>
        : <span key={key} className={`cp-lbl--${key}`} aria-hidden="true">{label}</span>))}</div>
      {pager.pageItems.map((row) => {
        return <article key={row.key} className="cp-campaign" style={{ "--platform": platformMeta(row.platform).color }}>
          {/* กดแถว = ลงไป tab ชุดโฆษณาของแคมเปญนี้ · ปุ่มท้ายแถว = เปิดหน้าแคมเปญเป็น tab (ระบบ tab · 11 ธ.ค.) */}
          <div className="cp-campaign-row" onClick={() => onOpen?.(row.key)}>
            <NameCell r={row} onOpen={onOpen} />
            <Cells r={row} compareLabel={compareLabel} hasBudget={hasBudget} />
            <button type="button" className="cp-expand" aria-label={`${onDetail ? "เปิดหน้าแคมเปญ" : "ดูรายละเอียด"} ${row.name}`} title={onDetail ? "เปิดหน้าแคมเปญ" : undefined} onClick={(e) => { e.stopPropagation(); (onDetail ?? onOpen)?.(row.key); }}>{onDetail ? <PanelRightOpen size={15} aria-hidden="true" /> : <Icon name="chevron" size={14} />}</button>
          </div>
        </article>;
      })}
    </div>}
    {shown.length > 0 && <Pagination pager={pager} sizes={PAGE_SIZES} unit={unit} label={`แบ่งหน้า${unit}`} onChange={() => scrollToList(listTop)} />}
    </>}
    </section>
  </>;
}
