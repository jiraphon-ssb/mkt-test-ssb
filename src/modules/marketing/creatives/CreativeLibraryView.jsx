import { SearchField } from "../../../foundation/design/controls.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowDownWideNarrow, Check, CircleHelp, Columns2, Image as ImageIcon, Layers, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { useApp } from "../useMkt.jsx";
import { useAdsData } from "../ads/useAdsData.js";
import { AdsSourceNotice } from "../ads/AdsSourceControl.jsx";
import { adsErrorText } from "../ads/adsSyncMessages.js";
import { StatusSnapshotNote } from "./StatusSnapshotNote.jsx";
import { factsNeedFrom, isoDay, rangeLabel } from "../adsScope.js";
import { DataPending, isDataPending } from "../ads/DataPending.jsx";
import { useReportFilters } from "../ui/useReportFilters.js";
import { DateRangePicker } from "../ui/DateRangePicker.jsx";
import { fmtMoney, fmtInt } from "../dash/charts/theme.js";
import { Dropdown } from "../ui/Dropdown.jsx";
import { creativeRowsFor } from "./creativeRowsFor.js";
import { filterCreativeLibrary, FORMAT_LABELS } from "./creativeLibrary.js";
import { creativeRuleSummary, evaluateCreativeRules, filterByRuleOutcome, normalizeCreativeRules, ruleTitle } from "./creativeRules.js";
import { useCreativeRecovery } from "./useCreativeRecovery.js";
import { CreativeViewer } from "./CreativeViewer.jsx";
import { LibraryCard, LibraryDialog } from "./LibraryCreative.jsx";
import { campaignStatusIndex, statusSnapshotNote } from "./creativeStatus.js";
import { Pagination } from "../ui/Pagination.jsx";
import { scrollToList } from "../ui/pagination.js";
import { usePagination } from "../ui/usePagination.js";
import "../ads/adsWorkspace.css";

import "./creativeLibrary.css";

const outcomeOptions = (s) => [
  ["all", `ทั้งหมด · ${fmtInt(s.pass + s.fail + s.pending + s.nodata + s.na)}`],
  ["fail", `ไม่ผ่าน · ${fmtInt(s.fail)}${s.failSpend ? ` · ${fmtMoney(s.failSpend)}` : ""}`],
  ["pass", `ผ่าน · ${fmtInt(s.pass)}`],
  ["pending", `ยังตัดสินไม่ได้ · ${fmtInt(s.pending + s.nodata)}`],
];

const PAGE_SIZES = [12, 24, 48];   // หารลงตัวกับกริด 4 / 3 / 2 คอลัมน์ · หน้าละไม่เกิน 48 ภาพ

/* ตัวกรองเฉพาะหน้า Creative (อยู่ในลิงก์ ไม่ข้ามหน้า) · ช่วงวันและแบรนด์ใช้ร่วมกับ Overview/แคมเปญ */
const CREATIVE_FILTERS = {
  group: { default: "all", allowed: ["all", "tired", "fail", "seen"] },
  cause: { default: "all", allowed: ["all", "fallingCtr", "highFrequency"] },
  unseen: { default: "no", allowed: ["no", "yes"] },
  platform: { default: "all" }, state: { default: "all", allowed: ["all", "fatigue", "ready", "waiting"] },
  format: { default: "all", allowed: ["all", ...Object.keys(FORMAT_LABELS)] },
  sort: { default: "spend", allowed: ["spend", "purchases", "cpa", "roas", "cpl", "ctr", "linkCtr", "ctrDrop", "frequency"] }, q: { default: "" },
  /* "auto" = ยังไม่ได้เลือกเอง → มีกฎพร้อมใช้ก็เปิดใช้ทุกกฎทันที (อาร์ตแจ้ง 21 ก.ย. ค่ำ:
     ตั้งกฎไว้แล้วเข้าหน้านี้กลับไม่แสดงอะไรเลย เพราะตั้งต้นเป็น "ไม่ใช้กฎ") · เลือก "ไม่ใช้กฎ" เองยังเคารพ */
  rule: { default: "auto" }, outcome: { default: "all", allowed: ["all", "fail", "pass", "pending"] },
};

export function CreativeLibraryView() {
  const { data, inBrandScope, brandFilter, currentUser } = useApp();
  const today = isoDay(new Date());
  const [filters, setFilters] = useReportFilters(CREATIVE_FILTERS);
  const ads = useAdsData({ needFrom: factsNeedFrom(filters, today), media: true });   // โหลดเท่าช่วงที่เลือก + ช่วงเทียบ · หน้านี้ใช้ภาพ
  const { period, from, to, brand } = filters;
  const v = useMemo(() => creativeRowsFor({
    data, ads: { source: ads.source, cards: ads.cards, pilot: { summary: ads.pilot?.summary } },
    inBrandScope, brandFilter, selectedBrand: brand, period, from, to, today,
  }), [data, ads.source, ads.cards, ads.pilot?.summary, inBrandScope, brandFilter, brand, period, from, to, today]);
  const fromShown = isoDay(new Date(v.range.start));
  const toShown = v.range.end > v.range.start ? isoDay(new Date(new Date(v.range.end).getTime() - 1)) : fromShown;
  const scope = [ads.source, currentUser?.id, fromShown, toShown].join("|");
  return <Library key={scope} v={v} ads={ads} filters={filters} setFilters={setFilters} today={today}
    fromShown={fromShown} toShown={toShown} owner={currentUser?.id} />;
}

function readHistory(storageKey) {
  try {
    const entries = JSON.parse(localStorage.getItem(storageKey));
    return Array.isArray(entries) ? entries.filter(item => Array.isArray(item) && Array.isArray(item[1])) : [];
  } catch { return []; }
}

const sortOptions = [
  ["spend", "ค่าแอดสูงสุด"], ["purchases", "การซื้อสูงสุด"], ["cpa", "ต้นทุนต่อการซื้อต่ำสุด"],
  ["roas", "ROAS (Meta) สูงสุด"], ["cpl", "ต้นทุนต่อผลลัพธ์ต่ำสุด"], ["ctr", "CTR ทั้งหมด สูงสุด"],
  ["linkCtr", "CTR ลิงก์สูงสุด"], ["ctrDrop", "CTR ลดลงมากสุด"], ["frequency", "ความถี่เฉลี่ยรายวันสูงสุด"],
];

function Library({ v, ads, filters, setFilters, today, fromShown, toShown, owner }) {
  const { data, toast } = useApp();
  const { period, platform, format, state, sort, q: query, rule: ruleId, outcome, cause, unseen } = filters;
  const historyKey = owner && `ssb.creatives.checked.${ads.source}.${owner}`;
  const dateKey = fromShown + "/" + toShown;
  const [checked, setChecked] = useState(() => new Set(historyKey ? readHistory(historyKey).find(([d]) => d === dateKey)?.[1] : []));
  const [viewer, setViewer] = useState(null);
  const [selection, setSelection] = useState(null);
  const moreRef = useRef(null);
  const [popup, setPopup] = useState(null);
  useEffect(() => {
    if (!selection || popup || viewer) return;
    const cancel = (e) => {
      if (e.key === "Escape" && !e.defaultPrevented && !moreRef.current?.open && !e.target.closest?.("input,details,.dd")) setSelection(null);
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [selection, popup, viewer]);
  const listTop = useRef(null);
  const pending = isDataPending({ real: ads.source === "meta_pilot", range: v.range, dataThrough: v.dataThrough, hasData: v.all.length > 0 });
  const configuredRules = useMemo(() => normalizeCreativeRules(data.settings?.ads_control?.creativeRules), [data.settings]);
  const rules = useMemo(() => configuredRules.filter((rule) => rule.value != null), [configuredRules]);
  // กฎที่เลือกไว้ถูกลบไปแล้ว → กลับเป็นไม่ใช้กฎ
  const activeRule = ruleId === "auto" || ruleId === "all" ? (rules.length ? "all" : "none")
    : rules.some((rule) => rule.id === ruleId) ? ruleId : "none";

  const loading = ads.source === "meta_pilot" && ["idle", "loading"].includes(ads.pilot?.status);
  const loadError = ads.source === "meta_pilot" && ads.pilot?.status === "error";   // ชุด A ข้อ 5 — ห้ามบอก "ไม่พบชิ้นงาน"
  /* เมนูตัวกรองรองลอยทับการ์ด → กดนอกเมนูหรือ Esc = ปิด (details ไม่ปิดเอง) */
  useEffect(() => {
    const close = (e) => { const el = moreRef.current; if (el?.open && (e.type === "keydown" ? e.key === "Escape" : !el.contains(e.target))) el.open = false; };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, []);

  const statusIndex = useMemo(() => campaignStatusIndex(v.all), [v.all]);
  const statusNote = useMemo(() => ads.source === "meta_pilot" ? statusSnapshotNote(v.all, v.cards, today) : null, [ads.source, v, today]);
  const platforms = [...new Set(v.all.map(row => row.platform))].sort();
  const displayed = useCreativeRecovery(v.all, ads.source === "meta_pilot" && ads.canPreview && ads.pilot?.mediaStatus === "ready");
  const byKey = useMemo(() => new Map(displayed.map(row => [row.key, row])), [displayed]);
  const ruleOf = (row) => evaluateCreativeRules(row, rules, activeRule);
  // Support old links with state=fatigue. Tabs are applied after shared filters.
  const group = state === "fatigue" ? "tired" : filters.group === "fail" && activeRule === "none" ? "all" : filters.group;
  const base = useMemo(() => filterCreativeLibrary(displayed, {
    brand: v.brandSel, platform, format, state: state === "fatigue" ? "all" : state, sort, query,
  }).filter(row => (cause === "all" || row[cause]) && (unseen !== "yes" || !checked.has(row.key))),
  [v, displayed, platform, format, state, sort, query, cause, unseen, checked]);
  const ruleSummary = useMemo(() => activeRule === "none" ? null : creativeRuleSummary(base, rules, activeRule), [base, rules, activeRule]);
  const groups = useMemo(() => {
    const all = filterByRuleOutcome(base, rules, activeRule, outcome);
    return {
      all, tired: all.filter(row => row.fatigue), seen: all.filter(row => checked.has(row.key)),
      fail: activeRule === "none" ? [] : filterByRuleOutcome(base, rules, activeRule, "fail"),
    };
  }, [base, rules, activeRule, outcome, checked]);
  const rows = groups[group];
  const queue = groups.tired.filter(row => !checked.has(row.key));
  const pager = usePagination(rows, { storageKey: "ssb.creatives.pageSize", sizes: PAGE_SIZES, defaultSize: 12, resetKey: JSON.stringify(filters) });
  const ready = !loading && !loadError && !pending;
  const resolve = (keys) => (keys ?? []).map(key => byKey.get(key)).filter(Boolean);
  const selected = resolve(selection);
  const viewing = resolve(viewer?.keys);
  const index = viewing.findIndex(row => row.key === viewer?.key);
  const current = viewing[index];
  const next = viewer?.review && current && [...viewing.slice(index + 1), ...viewing.slice(0, index)].find(row => !checked.has(row.key));
  const open = (items, item, review = false) => setViewer({ keys: items.map(row => row.key), key: item.key, review });
  const toggle = (row) => {
    const keys = selected.map(item => item.key);
    if (keys.includes(row.key)) setSelection(keys.filter(k => k !== row.key));
    else if (keys.length < 4) setSelection([...keys, row.key]);
    else toast("เลือกได้สูงสุด 4 ชิ้น");
  };

  function mark() {
    const updated = new Set(checked);
    const undo = updated.has(current.key);
    if (undo) updated.delete(current.key);
    else updated.add(current.key);
    setChecked(updated);
    let saved = false;
    if (historyKey) {
      try {
        const past = readHistory(historyKey).filter(([d]) => d !== dateKey);
        localStorage.setItem(historyKey, JSON.stringify([[dateKey, [...updated]], ...past.slice(0, 29)]));
        saved = true;
      } catch { /* storage disabled, retain this visit */ }
    }
    if (!saved) toast("จำสถานะตรวจแล้วได้เฉพาะตอนที่เปิดหน้านี้");
    if (!undo && next) setViewer({ ...viewer, key: next.key });
    else {
      if (saved && viewer.review && !undo) toast("ตรวจชิ้นที่เริ่มล้าครบแล้ว");
      setViewer(null);
    }
  }

  const chips = [
    ["platform", platform !== "all" && platform], ["format", FORMAT_LABELS[format]],
    ["state", { waiting: "รอสื่อ", ready: "มีสื่อแล้ว" }[state]],
    ["cause", { fallingCtr: "CTR ลดลงเกินเกณฑ์", highFrequency: "ความถี่สูง" }[cause]],
    ["unseen", unseen === "yes" && "ยังไม่ได้ตรวจ"],
    ["rule", ruleId !== "auto" && (activeRule === "none" ? "ไม่ใช้กฎ" : activeRule === "all" ? "ทุกกฎ" : ruleTitle(rules.find(r => r.id === activeRule)))],
    ["outcome", ruleSummary && { fail: "ไม่ผ่านกฎ", pass: "ผ่านกฎ", pending: "ยังตัดสินไม่ได้" }[outcome]],
  ].filter(([, label]) => label);
  const reset = { platform: "all", format: "all", cause: "all", state: "all", unseen: "no", rule: "auto", outcome: "all" };
  const tabs = [["all", "ทั้งหมด"], ["tired", "เริ่มล้า"], ["fail", "ไม่ผ่านกฎ"], ["seen", "ตรวจแล้ว"]];
  const dateText = rangeLabel(fromShown, toShown);
  const close = () => setViewer(null);
  const reviewed = current && checked.has(current.key);
  return <main className="aw cl">
    <section className="aw-toolbar aw-toolbar--bare" aria-label="ตัวกรองครีเอทีฟ">
      <header className="aw-header">
        <div className="aw-title">
          <picture><img src="/brand/ssb-logo-on-dark.png" alt="SSB" /></picture>
          <h1>คลัง Creative</h1>
          {ads.source === "mock" && <small>ข้อมูลจำลอง</small>}
          <button type="button" className="cl-hint" aria-label="วิธีอ่านหน้า Creative" onClick={() => setPopup("help")}><CircleHelp size={20} /></button>
        </div>
        <div className="aw-controls">
          <Dropdown ariaLabel="แบรนด์" options={[["all", "ทุกแบรนด์"], ...v.brands.map(item => [item.id, item.name])]}
            display={<><Layers size={16} />{v.brands.find(b => b.id === v.brandSel)?.name ?? "ทุกแบรนด์"}</>}
            value={v.brandSel} onChange={brand => setFilters({ brand })} />
          <DateRangePicker period={period} from={fromShown} to={toShown} max={today} through={v.cutoff}
            onChange={({ period, from, to }) => setFilters({ period, from, to })} />
        </div>
      </header>
      <div className="cl-switch">
        <nav aria-label="กลุ่มชิ้นงาน">{tabs.map(([id, name]) => <button key={id} type="button" data-group={id}
          aria-pressed={group === id} disabled={id === "fail" && !ruleSummary}
          title={id === "fail" && !ruleSummary ? "เลือกกฎในตัวกรองก่อน" : undefined}
          onClick={() => setFilters({ group: id, outcome: id === "fail" ? "all" : outcome, state: state === "fatigue" ? "all" : state, unseen: id === "seen" ? "no" : unseen })}>
          {name}<span>{ready && (id !== "fail" || ruleSummary) ? fmtInt(groups[id].length) : "—"}</span>
        </button>)}</nav>
        <button type="button" className="cl-btn cl-primary" disabled={!ready || !queue.length} onClick={() => open(queue, queue[0], true)}>
          {ready && !queue.length ? (groups.tired.length ? "ตรวจครบแล้ว" : "ไม่มีชิ้นที่เริ่มล้า") : <>ตรวจชิ้นที่เริ่มล้า <ArrowRight size={17} /></>}
        </button>
      </div>
      <div className="cl-tools">
        <SearchField className="cl-search ads-search" label="ค้นหาครีเอทีฟ" placeholder="ค้นหาชิ้นงานหรือแคมเปญ"
          value={query} onChange={q => setFilters({ q })} />
        <details ref={moreRef} className="cl-more">
          <summary><SlidersHorizontal size={16} />ตัวกรอง{chips.length ? ` · ${chips.length}` : ""}</summary>
          <div className="cl-more-body">
            <Dropdown label="ช่องทาง" options={[["all", "ทุกช่องทาง"], ...platforms.map(item => [item, item])]} value={platform} onChange={platform => setFilters({ platform })} />
            <Dropdown label="รูปแบบ" options={[["all", "ทุกรูปแบบ"], ...Object.entries(FORMAT_LABELS)]} value={format} onChange={format => setFilters({ format })} />
            <Dropdown label="สภาพชิ้นงาน" options={[["all", "ทั้งหมด"], ["ready", "มีสื่อแล้ว"], ["waiting", "รอสื่อ"]]} value={state === "fatigue" ? "all" : state}
              onChange={state => setFilters({ state, group })} />
            <Dropdown label="สาเหตุ" options={[["all", "ทั้งหมด"], ["fallingCtr", "CTR ลดลงเกินเกณฑ์"], ["highFrequency", "ความถี่สูง"]]} value={cause} onChange={cause => setFilters({ cause })} />
            <Dropdown label="การตรวจ" options={[["no", "ทั้งหมด"], ["yes", "ยังไม่ได้ตรวจ"]]} value={unseen} onChange={unseen => setFilters({ unseen, group: group === "seen" ? "all" : group })} />
            <Dropdown label="กฎ" options={[["none", "ไม่ใช้กฎ"], ...(rules.length ? [["all", "ทุกกฎ"]] : []), ...rules.map(r => [r.id, ruleTitle(r)])]} value={activeRule}
              onChange={rule => setFilters({ rule, outcome: "all", group: group === "fail" ? "all" : group })} />
            {ruleSummary && <Dropdown label="ผล" options={outcomeOptions(ruleSummary)} value={outcome} onChange={outcome => setFilters({ outcome, group: group === "fail" ? "all" : group })} />}
            <p className="cl-more-foot">
              {!rules.length && <span>{configuredRules.length ? `กฎ ${configuredRules.length} ข้อยังไม่ใส่ค่าเกณฑ์` : "ยังไม่มีกฎคัดชิ้นงาน"}</span>}
              <Link className="cl-more-link" to="/mkt/ads?panel=settings&tab=rules">{configuredRules.length ? "แก้กฎ" : "ตั้งกฎคัดครีเอทีฟ"}</Link>
            </p>
            <div className="cl-menu-buttons">
              <button type="button" className="cl-btn" onClick={() => setFilters(reset)}>ล้างตัวกรอง</button>
              <button type="button" className="cl-btn cl-primary" onClick={() => { moreRef.current.open = false; }}>ดูผล</button>
            </div>
          </div>
        </details>
        <Dropdown ariaLabel="เรียง" options={sortOptions} value={sort} align="end"
          display={<><ArrowDownWideNarrow size={17} />{sortOptions.find(([k]) => k === sort)?.[1]}</>} onChange={sort => setFilters({ sort })} />
        <button type="button" className="cl-btn" aria-pressed={!!selection} onClick={() => setSelection(selection ? null : [])}>
          <Columns2 size={17} />{selection ? "เลิกเลือก" : "เปรียบเทียบ"}
        </button>
      </div>
      {chips.length > 0 && <div className="cl-chips">{chips.map(([key, label]) =>
        <button className="cl-btn" type="button" key={key} onClick={() => setFilters({ [key]: reset[key] })}>{label}<X size={13} /></button>)}</div>}
      <AdsSourceNotice ads={ads} todayOnly={period === "today"} /><StatusSnapshotNote note={statusNote} />
    </section>
    {/* โหลดพัง/กำลังโหลด (อาร์ตเคาะ 26 ก.ย.): ระหว่างโหลดห้ามบอก "ไม่พบชิ้นงาน" หรือ ฿0.00 · ภาพพังบอกตรงๆ พร้อมลองใหม่ */}
    {(ads.pilot?.creativesFailed || ads.pilot?.mediaFailed) && <div className="cl-alert" role="alert"><span><b>โหลดภาพครีเอทีฟไม่สำเร็จ</b>{ads.pilot?.creativesFailed && " · ชิ้นงานอาจแยกเป็นหลายชิ้น"}</span><button type="button" onClick={ads.reload}>ลองใหม่</button></div>}
    {loadError ? <div className="cl-alert" role="alert"><span><b>โหลดตัวเลขไม่สำเร็จ{(r => r ? ` · ${r}` : "")(adsErrorText(ads.pilot?.error, null))}</b></span><button type="button" onClick={() => ads.reload?.()}>ลองใหม่</button></div>
    : loading ? <section className="cl-loading" role="status" aria-label="กำลังโหลด"><span>กำลังโหลดชิ้นงาน…</span><div className="cl-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="cl-skeleton" aria-hidden="true" />)}</div></section> : <>
    <div ref={listTop} className="cl-list-top" />
    {rows.length ? <>

      <section className="cl-grid" aria-label="ชิ้นงานโฆษณา">{pager.pageItems.map(row =>
        <LibraryCard key={row.key} row={row} brand={v.brands.find(b => b.id === row.brandId)}
          reviewed={checked.has(row.key)} rule={ruleOf(row)} picking={!!selection} selected={selection?.includes(row.key) ?? false}
          onToggle={() => toggle(row)} onOpen={() => open(rows, row)} />)}
      </section>
      <Pagination pager={pager} sizes={PAGE_SIZES} unit="ชิ้นงาน" label="แบ่งหน้า Creative" onChange={() => scrollToList(listTop)} /></>
      : pending ? <DataPending label={dateText} through={v.dataThrough} />
      : <section className="cl-empty"><ImageIcon size={28} /><strong>{group === "seen" ? "ยังไม่มีชิ้นที่ตรวจแล้ว" : "ไม่พบชิ้นงานในช่วงนี้"}</strong>
        <span>เปลี่ยนช่วงวันหรือล้างตัวกรอง</span>
        <button type="button" className="cl-btn" onClick={() => setFilters({ ...reset, group: "all", q: "", brand: "all" })}>กลับไปดูทั้งหมด</button></section>}
    </>}
    {selection && <div className="cl-tray">
      <span>{selected.length ? `เลือกแล้ว ${selected.length} / 4` : "เลือก 2–4 ชิ้น"}</span>
      <button className="cl-btn cl-primary" type="button" disabled={selected.length < 2 || !ready} onClick={() => setPopup("compare")}>เปรียบเทียบ</button>
      <button className="cl-hint" type="button" aria-label="เลิกเลือก" onClick={() => setSelection(null)}><X size={19} /></button>
    </div>}
    {(popup === "help" || (popup === "compare" && selected.length > 1)) &&
      <LibraryDialog rows={popup === "compare" ? selected : null} ruleOf={ruleOf} period={dateText} onClose={() => setPopup(null)} />}
    {current && <CreativeViewer rows={viewing} index={index} onIndex={i => setViewer({ ...viewer, key: viewing[i].key })}
      onClose={close} canPreview={ads.canPreview} campaignStatus={statusIndex} ruleOf={ruleOf}
      library={{
        brand: v.brands.find(b => b.id === current.brandId),
        footer: <footer className="cl-foot">
          <button type="button" className="cl-btn" onClick={close}>กลับไปที่คลัง</button>
          <span>{viewer.review && `ตรวจชิ้นที่เริ่มล้า · ตรวจแล้ว ${viewing.filter(r => checked.has(r.key)).length}/${viewing.length} · `}{dateText}</span>
          <button type="button" className={`cl-btn${reviewed ? "" : " cl-primary"}`} onClick={mark}>
            {reviewed ? <><RotateCcw size={16} /> ยกเลิกตรวจแล้ว</> : <><Check size={16} /> {next ? "ตรวจแล้ว ไปชิ้นถัดไป" : "ตรวจแล้ว"}</>}
          </button>
        </footer>,
      }} />}
  </main>;
}
