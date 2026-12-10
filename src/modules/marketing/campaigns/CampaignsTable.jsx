import { useEffect, useMemo, useRef, useState } from "react";
import { Dot } from "../creatives/CreativeViewer.jsx";
import { campaignDeliveryOf } from "../creatives/creativeStatus.js";
import { campaignTotals, openKeyFor, sortCampaigns } from "../adsCampaigns.js";
import { FATIGUE_LABEL, METRIC_LABEL, costPerNoun, resultNounOf, resultNounOfRows } from "../ads/glossary.js";
import { PlatformIcon, platformMeta } from "../ads/PlatformIcon.jsx";
import { fmtInt, fmtMoney, fmtPct, fmtNum } from "../dash/charts/theme.js";
import { Icon } from "../mktIcon.jsx";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Dropdown } from "../ui/Dropdown.jsx";
import { Pagination } from "../ui/Pagination.jsx";
import { scrollToList } from "../ui/pagination.js";
import { usePagination } from "../ui/usePagination.js";
import { useDialogFocus } from "../ui/useDialogFocus.js";
import { actionGroupOf, groupByAction } from "./actionGroups.js";

/* รื้อ UI 9 ธ.ค. 69 (mockup docs/mockups/campaigns-2026-12-09 · อาร์ต: "ไม่เอาคำเยอะๆ")
   แถบ "ค่าแอดไปอยู่ไหน" แทนแท็บกลุ่ม 8 อัน · ตารางเรียงตามสิ่งที่ต้องทำมีหัวกลุ่ม · แถวละบรรทัด
   คอลัมน์ "ควรทำต่อ" ถอด (หัวกลุ่มบอกแล้ว เหตุผลอยู่ในแผง) · กราฟรวมถอด (ดูรายแคมเปญในแผง) */
/* noun = คำของผลลัพธ์ตามแถวที่เห็น (แชท · กด LINE ของ ChatGPT Ads — 10 ธ.ค. 69) */
const sortsFor = (noun) => [
  ["action", "", "ตามสิ่งที่ต้องทำ"],
  ["spend", "desc", "ค่าแอดมากสุด"], ["spend", "asc", "ค่าแอดน้อยสุด"],
  ["leads", "desc", `${noun}มากสุด`], ["cpl", "asc", `${costPerNoun(noun)}ต่ำสุด`],
  ["roas", "desc", "ROAS (Meta) สูงสุด"], ["name", "asc", "ชื่อ A–Z"],
];
const PAGE_SIZES = [10, 20, 50];

/* 9 ธ.ค. 69 อาร์ต: เอาเส้นเทียบเฉลี่ยแบรนด์ (จุด + %) ออก → ตัวเลขตรงๆ แชท · ต้นทุนต่อแชท · ROAS (%Ads เอาออกตามอาร์ต) */

function SpendCell({ r, compareLabel }) {
  const d = r.delta?.spend;
  return <div className="cp-metric cp-num" data-label="ค่าแอด"><b className="mono">{fmtMoney(r.spend)}</b>
    {d != null && <small className="cp-delta" title={`เทียบ${compareLabel ?? "ช่วงก่อน"}`}>{d > 0 ? "▲" : d < 0 ? "▼" : "•"} {fmtNum(Math.abs(d), 2)}%</small>}</div>;
}

/* งบเดือน: แถบใช้ไป + ขีดน้ำเงิน = ควรถึงวันนี้ (ภาษาเดียวกับหน้าภาพรวม) */
function BudgetCell({ r }) {
  if (r.budget == null) return <div className="cp-metric cp-bud" data-label="งบเดือน"><span className="cp-no-value">ยังไม่ตั้งงบ</span></div>;
  if (r.monthSpend == null || r.pace?.used == null) return <div className="cp-metric cp-bud" data-label="งบเดือน"><span className="cp-no-value" title={`งบ ${fmtMoney(r.budget)}`}>ไม่มีข้อมูลเดือนนี้</span></div>;
  return <div className="cp-metric cp-bud" data-label="งบเดือน" title={`${fmtMoney(r.monthSpend)} / ${fmtMoney(r.budget)}`}>
    <div className="cp-bud-line"><span className="cp-track" role="img" aria-label={`ใช้ไป ${fmtPct(r.pace.used)} ของงบ ${fmtMoney(r.budget)} · ควรถึง ${fmtPct(r.pace.expected)}`}><i style={{ width: `${Math.min(100, r.pace.used * 100)}%` }} /><s style={{ left: `${Math.min(100, r.pace.expected * 100)}%` }} /></span><b className="mono">{Math.round(r.pace.used * 100)}%</b></div>
  </div>;
}

function NumCell({ label, value }) {
  return <div className="cp-metric cp-num" data-label={label}><b className="mono">{value}</b></div>;
}

/* บรรทัดใต้ชื่อ: แบรนด์ · ช่องทาง · สถานะ · ROAS ที่ Meta เห็น (≥ 1 เท่านั้น) · ครีเอทีฟล้า · ป้ายคำตัดสิน (ถ้าหัวกลุ่มไม่ได้บอก) */
function NameCell({ r, extra, tag }) {
  const delivery = r.creatives ? campaignDeliveryOf(r) : { key: "unknown" };
  const tired = (r.creatives ?? []).filter((c) => c.fatigue).length;
  return <div className="cp-campaign-name"><PlatformIcon channel={r.platform} size={18} /><div><h3 title={r.name}>{r.name}</h3>
    <p>{[r.brand, r.platform, extra].filter(Boolean).join(" · ")}
      {delivery.key !== "unknown" && <> · <Dot status={delivery} /></>}
      {tired > 0 && <> · <span className="cp-tired">{FATIGUE_LABEL} {tired}</span></>}
      {tag && <> <span className={`cp-tag cp-tag--${actionGroupOf(r)}`} title={r.decision.why}>{tag}</span></>}</p></div></div>;
}

/* ป้ายในแถว: โหมดกลุ่ม = เฉพาะป้ายที่ถูกรวมใน "ปกติ" (ต้นทุนดี · แพงแต่ขายได้ ...) · โหมดเรียงอื่น = ทุกป้ายยกเว้นติดตาม */
const tagOf = (r, grouped) => {
  const tag = r.decision?.tag;
  if (!tag || tag === "watch") return null;
  return grouped && actionGroupOf(r) !== "ok" ? null : r.decision.label;
};

function Cells({ r, compareLabel, hasBudget }) {
  return <>
    <SpendCell r={r} compareLabel={compareLabel} />
    <NumCell label={resultNounOf(r)} value={fmtInt(r.leads)} />
    <NumCell label={costPerNoun(resultNounOf(r))} value={r.cpl != null ? fmtMoney(r.cpl) : "—"} />
    {/* Meta ไม่เห็นยอดขาย (แคมเปญทักแชท) = "—" ไม่ใช่ 0 */}
    <NumCell label={METRIC_LABEL.roasMeta} value={r.roas != null ? `${fmtNum(r.roas, 2)}×` : "—"} />
    <NumCell label="CTR ลิงก์" value={r.linkCtr != null ? fmtPct(r.linkCtr) : "—"} />
    <NumCell label="ความถี่" value={r.frequency != null ? `${fmtNum(r.frequency, 2)}×` : "—"} />
    {hasBudget && <BudgetCell r={r} />}
  </>;
}

/* ค่าแอดไปอยู่ไหน — แท่งเดียวแบ่งตามสิ่งที่ควรทำ · กดแท่งหรือป้าย = กรองตาราง (กดซ้ำ = ทั้งหมด) */
function MoneySplit({ groups, totals, pick, onPick, unit, noun }) {
  const shownGroups = groups.filter((g) => g.count > 0);
  return <section className="cp-money" aria-labelledby="cp-money-h">
    <header><h2 id="cp-money-h">ค่าแอดไปอยู่ไหน</h2>
      <dl className="cp-totals">
        <div><dt>ค่าแอด</dt><dd className="mono">{fmtMoney(totals.spend)}</dd></div>
        <div><dt>{noun}</dt><dd className="mono">{fmtInt(totals.leads)}</dd></div>
        <div><dt>{costPerNoun(noun)}</dt><dd className="mono">{totals.cpl != null ? fmtMoney(totals.cpl) : "—"}</dd></div>
      </dl></header>
    <div className={`cp-split${pick ? " has-pick" : ""}`} role="group" aria-label="ค่าแอดแบ่งตามสิ่งที่ควรทำ">
      {shownGroups.map((g) => <button key={g.key} type="button" className={`cp-g cp-g--${g.key}`} style={{ flexGrow: g.spend }} aria-pressed={pick === g.key} aria-label={`${g.label} ${g.count} ${unit} ค่าแอด ${fmtMoney(g.spend)}`} title={`${g.label} · ${fmtMoney(g.spend)}`} onClick={() => onPick(g.key)} />)}
    </div>
    <div className="cp-keys">{shownGroups.map((g) => <button key={g.key} type="button" className="cp-key" aria-pressed={pick === g.key} onClick={() => onPick(g.key)}>
      <i className={`cp-g cp-g--${g.key}`} aria-hidden="true" /><b>{g.label}<em className="mono">{g.count}</em></b><span className="mono">{fmtMoney(g.spend)}</span>
    </button>)}</div>
  </section>;
}

/* โครงแถบค่าแอดระหว่างโหลด — จองที่เท่าของจริง ตารางจะไม่ถูกดันลงตอนข้อมูลมา (ตรวจการโหลด 10 ธ.ค. 69: CLS 0.26)
   ชื่อ/ป้ายจริง แต่ไม่มีตัวเลขและไม่มีปุ่ม · ซ่อนจาก screen reader (สถานะ "กำลังโหลดแคมเปญ" บอกแล้ว) */
function MoneySplitSkeleton() {
  return <section className="cp-money cp-money--skel" aria-hidden="true">
    <header><h2>ค่าแอดไปอยู่ไหน</h2>
      <dl className="cp-totals">
        {["ค่าแอด", METRIC_LABEL.chats, METRIC_LABEL.costPerChat].map((label) => <div key={label}><dt>{label}</dt><dd><i className="cp-skel" /></dd></div>)}
      </dl></header>
    <div className="cp-split"><i className="cp-skel" /></div>
    <div className="cp-keys">{[0, 1, 2].map((i) => <div key={i} className="cp-key"><i className="cp-skel" /><b><i className="cp-skel" /></b><span><i className="cp-skel" /></span></div>)}</div>
  </section>;
}

export function CampaignsTable({ search = null, rows, loading = false, loadError = false, onRetry, compareLabel, renderDetail, scopeEmpty, initialOpenName = "", onOpenHandled, loadErrorText = null }) {
  const [pick, setPick] = useState(null);   // กลุ่มที่เลือกจากแถบค่าแอด · null = ทั้งหมด
  const [sortValue, setSortValue] = useState("action:");
  /* มุมเดียว = แคมเปญ — มุมกลุ่มเป้าหมายถอดออก (อาร์ต 9 ธ.ค. 69 "ลบกลุ่มเป้าหมายออก") */
  const base = rows;
  const [openKey, setOpenKey] = useState(() => openKeyFor(rows, initialOpenName));
  /* เปิดตามลิงก์ ?open= — ข้อมูลอาจมาช้ากว่าหน้า (โหลดจริง) จึงรอเจอแถวก่อน
     จำชื่อที่เปิดแล้ว ไม่ใช่แค่ "เคยเปิด" → ลิงก์ใหม่จากหน้าต่างครีเอทีฟเปิดได้ทุกครั้ง (ชุด B ข้อ 17) */
  const handledOpen = useRef(openKeyFor(rows, initialOpenName) ? initialOpenName : "");
  useEffect(() => {
    if (!initialOpenName) { handledOpen.current = ""; return; }   // ลิงก์ถูกล้างแล้ว — ชื่อเดิมกลับมาอีกครั้งต้องเปิดได้
    if (handledOpen.current === initialOpenName) return;
    const key = openKeyFor(rows, initialOpenName);
    if (key) { handledOpen.current = initialOpenName; setPick(null); setOpenKey(key); }
  }, [rows, initialOpenName]);
  const [sortKey, sortDir] = sortValue.split(":");
  const grouped = sortKey === "action";
  const groups = useMemo(() => groupByAction(base), [base]);
  const totals = useMemo(() => campaignTotals(base), [base]);
  const noun = useMemo(() => resultNounOfRows(base), [base]);
  const groupAt = useMemo(() => Object.fromEntries(groups.map((g) => [g.key, g])), [groups]);
  /* โหมดกลุ่ม: เรียงในกลุ่มตามค่าแอด แล้วต่อกันตามลำดับกลุ่ม · โหมดอื่น: เรียงทั้งรายการ */
  const shown = useMemo(() => {
    const kept = pick ? base.filter((r) => actionGroupOf(r) === pick) : base;
    return grouped ? groupByAction(sortCampaigns(kept, "spend", "desc")).flatMap((g) => g.rows) : sortCampaigns(kept, sortKey, sortDir);
  }, [base, pick, grouped, sortKey, sortDir]);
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
  const emptyText = scopeEmpty ? "ไม่มีข้อมูลแคมเปญในช่วงเวลาหรือช่องทางนี้" : rows.length === 0 ? "ไม่พบแคมเปญตามตัวกรองนี้" : `ไม่มี${unit}ในกลุ่มนี้`;
  const selected = rows.find((row) => row.key === openKey) ?? null;
  /* แผงเป็น dialog จริง (ชุด B ข้อ 16): focus เข้าแผง · Tab วน · Esc ปิด · ปิดแล้วคืน focus */
  const drawerRef = useRef(null), drawerClose = useRef(null);
  /* ปิดแผงที่เปิดจากลิงก์ = ล้าง open ออกจากลิงก์ด้วย — ไม่งั้นรีโหลดแล้วแผงเด้งเอง และลิงก์เดิมครั้งถัดไปเงียบ (ทดสอบละเอียด 27 ก.ย.) */
  const closeDrawer = () => { setOpenKey(null); if (initialOpenName) onOpenHandled?.(); };
  useDialogFocus(Boolean(selected), drawerRef, closeDrawer, drawerClose);
  useEffect(() => {
    if (!selected) return undefined;
    const scrollY = window.scrollY;
    const root = document.documentElement;
    const previousRootOverflow = root.style.overflow;
    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const previousPosition = document.body.style.position;
    const previousTop = document.body.style.top;
    const previousWidth = document.body.style.width;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    root.style.overflow = "hidden";
    /* body hidden+fixed เฉพาะจอสัมผัส (iOS เลื่อนทะลุ) — จอเมาส์ล็อก html อย่างเดียว:
       body overflow hidden ทำให้ body กลายเป็นกล่อง scroll เอง ของ sticky ยึดกับมันแล้วหลุดขึ้นบนหลังพื้นหลังมืด (9 ธ.ค. 69) */
    if (window.matchMedia?.("(pointer: coarse)")?.matches) {
      document.body.style.overflow = "hidden";
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
    }
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;
    return () => {
      root.style.overflow = previousRootOverflow;
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
      document.body.style.position = previousPosition;
      document.body.style.top = previousTop;
      document.body.style.width = previousWidth;
      window.scrollTo(0, scrollY);
    };
  }, [selected]);
  const onPick = (key) => setPick((p) => (p === key ? null : key));
  /* หัวกลุ่มขึ้นเมื่อกลุ่มเปลี่ยน และที่ต้นหน้าทุกหน้า (แบ่งหน้าแล้วยังรู้ว่าอยู่กลุ่มไหน) */
  const groupHead = (r, i) => {
    if (!grouped) return null;
    const key = actionGroupOf(r);
    if (i > 0 && actionGroupOf(pager.pageItems[i - 1]) === key) return null;
    const g = groupAt[key];
    return <div key={`h-${key}`} className="cp-group-head"><i className={`cp-g cp-g--${key}`} aria-hidden="true" /><b>{g.label}</b><span className="mono">{g.count} · {fmtMoney(g.spend)}</span></div>;
  };
  const ready = !loading && !loadError;
  return <>
    {ready && base.length > 0 && <MoneySplit groups={groups} totals={totals} pick={pick} onPick={onPick} unit={unit} noun={noun} />}
    {loading && !loadError && <MoneySplitSkeleton />}
    <section className="cp-workspace cp-view--campaign">
    <div className="cp-list-head">
      <div><h2>รายการแคมเปญ</h2>{ready && <span>{pick ? `${groupAt[pick].label} · ` : ""}{shown.length} รายการ</span>}</div>
      <div className="cp-list-tools">{search}<Dropdown label="เรียง" align="end" options={sortsFor(noun).map(([key, dir, label]) => [`${key}:${dir}`, label])} value={sortValue} onChange={setSortValue} /></div>
    </div>
    {/* กำลังโหลด (สเปก 2026-09-26): ห้ามบอกว่าไม่มีข้อมูลระหว่างรอ */}
    {loadError ? <div className="cp-empty cp-load-failed" role="alert"><b>โหลดตัวเลขไม่สำเร็จ{loadErrorText ? ` · ${loadErrorText}` : ""}</b><span>ยังแสดงแคมเปญไม่ได้ ไม่ได้แปลว่าช่วงนี้ไม่มีแคมเปญ</span><button type="button" onClick={() => onRetry?.()}>ลองใหม่</button></div>
    : loading ? <div className="cp-empty" role="status"><b>กำลังโหลดแคมเปญ…</b><span>ดึงตัวเลขจริงจาก Meta และระบบขาย</span></div> : <>
    <div ref={listTop} />
    {shown.length === 0 ? <div className="cp-empty"><b>{emptyText}</b><span>ลองเปลี่ยนช่วงเวลา แบรนด์ ช่องทาง หรือกลุ่มในแถบค่าแอด</span></div> : <div className="cp-campaign-list cp-list" style={{ "--cp-cols": columns.map(([, , w]) => w).join(" ") }}>
      <div className="cp-list-labels" aria-hidden="true">{columns.map(([key, label]) => <span key={key} className={`cp-lbl--${key}`}>{label}</span>)}</div>
      {pager.pageItems.flatMap((row, i) => {
        const open = openKey === row.key;
        return [groupHead(row, i), <article key={row.key} className={`cp-campaign ${open ? "open" : ""}`} style={{ "--platform": platformMeta(row.platform).color }}>
          {/* กดที่ไหนในแถวก็เปิดแผงได้ (ชุด B ข้อ 4) · ปุ่มท้ายแถวไว้ให้คีย์บอร์ด */}
          <div className="cp-campaign-row" onClick={() => setOpenKey((key) => key === row.key ? null : row.key)}>
            <NameCell r={row} tag={tagOf(row, grouped)} />
            <Cells r={row} compareLabel={compareLabel} hasBudget={hasBudget} />
            <button type="button" className="cp-expand" aria-haspopup="dialog" aria-label={`ดูรายละเอียด ${row.name}`} onClick={(e) => { e.stopPropagation(); setOpenKey((key) => key === row.key ? null : row.key); }}><Icon name="chevron" size={14} /></button>
          </div>
        </article>];
      })}
    </div>}
    {shown.length > 0 && <Pagination pager={pager} sizes={PAGE_SIZES} unit={unit} label={`แบ่งหน้า${unit}`} onChange={() => scrollToList(listTop)} />}
    </>}
    {selected && <><button type="button" className="cp-drawer-backdrop" tabIndex={-1} aria-hidden="true" onClick={closeDrawer} /><aside ref={drawerRef} className="cp-drawer" role="dialog" aria-modal="true" aria-label={`รายละเอียด ${selected.name}`}>{(() => {
      /* หัวแผงรื้อ 26 ก.ย.: สถานะแคมเปญ + ‹ n/N › ตามลำดับที่เห็นในตาราง (ภาษาเดียวกับหน้าต่างครีเอทีฟ) */
      const list = shown.some((r) => r.key === selected.key) ? shown : rows;
      const at = list.findIndex((r) => r.key === selected.key);
      const delivery = campaignDeliveryOf(selected);
      return <header className="cd-head">
        <div className="cd-head-text"><span>{[selected.brand, selected.platform, selected.objective].filter(Boolean).join(" · ")}</span><h2>{selected.name}</h2>
          {/* ไม่รู้สถานะ = ไม่ขึ้นป้าย (ป้าย "ไม่ทราบสถานะ" ตัวใหญ่ไม่บอกอะไร — อาร์ต 26 ก.ย.) */}
          {delivery.key !== "unknown" && <span className={`cv-pill cv-pill--${delivery.tone}`}><i aria-hidden="true" />แคมเปญ{delivery.label}</span>}</div>
        <div className="cv-nav">
          <div className="cv-stepper">
            <button type="button" aria-label="แคมเปญก่อนหน้า" disabled={at <= 0} onClick={() => setOpenKey(list[at - 1].key)}><ChevronLeft size={16} /></button>
            <span>{at + 1} / {list.length}</span>
            <button type="button" aria-label="แคมเปญถัดไป" disabled={at >= list.length - 1} onClick={() => setOpenKey(list[at + 1].key)}><ChevronRight size={16} /></button>
          </div>
          <button ref={drawerClose} type="button" className="cv-close" aria-label="ปิดรายละเอียด" onClick={closeDrawer}><X size={16} /></button>
        </div>
      </header>;
    })()}<div className="cp-drawer-content">{renderDetail(selected)}</div></aside></>}
    </section>
  </>;
}
