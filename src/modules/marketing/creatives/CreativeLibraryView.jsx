import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Image as ImageIcon, Search } from "lucide-react";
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
import { RULE_STATUS_TEXT, creativeRuleSummary, evaluateCreativeRules, filterByRuleOutcome, normalizeCreativeRules, ruleTitle } from "./creativeRules.js";
import { CreativeViewer } from "./CreativeViewer.jsx";
import { CreativeCard } from "./CreativeCard.jsx";
import { campaignStatusIndex, statusSnapshotNote } from "./creativeStatus.js";
import { Pagination } from "../ui/Pagination.jsx";
import { scrollToList } from "../ui/pagination.js";
import { usePagination } from "../ui/usePagination.js";
import "../ads/adsWorkspace.css";
import { FATIGUE_LABEL } from "../ads/glossary.js";
import "./creativeLibrary.css";

const RULE_TEXT = RULE_STATUS_TEXT;

/* ตัวเลือก "ผล" ในเมนูตัวกรอง พร้อมจำนวนชิ้น (และเงินที่ใช้กับชิ้นไม่ผ่าน) — แทนแถบแบ่งช่องผลกฎที่ถอดไป 9 ธ.ค. 69 */
const outcomeOptions = (s) => [
  ["all", `ทั้งหมด · ${fmtInt(s.pass + s.fail + s.pending + s.nodata + s.na)}`],
  ["fail", `ไม่ผ่าน · ${fmtInt(s.fail)}${s.failSpend ? ` · ${fmtMoney(s.failSpend)}` : ""}`],
  ["pass", `ผ่าน · ${fmtInt(s.pass)}`],
  ["pending", `ยังตัดสินไม่ได้ · ${fmtInt(s.pending + s.nodata)}`],
];

const PAGE_SIZES = [12, 24, 48];   // หารลงตัวกับกริด 4 / 3 / 2 คอลัมน์ · หน้าละไม่เกิน 48 ภาพ




/* ตัวกรองเฉพาะหน้า Creative (อยู่ในลิงก์ ไม่ข้ามหน้า) · ช่วงวันและแบรนด์ใช้ร่วมกับ Overview/แคมเปญ */
const CREATIVE_FILTERS = {
  platform: { default: "all" }, state: { default: "all", allowed: ["all", "fatigue", "ready", "waiting"] },
  format: { default: "all", allowed: ["all", ...Object.keys(FORMAT_LABELS)] },
  sort: { default: "spend", allowed: ["spend", "purchases", "cpa", "roas", "cpl", "ctr", "frequency"] }, q: { default: "" },
  /* "auto" = ยังไม่ได้เลือกเอง → มีกฎพร้อมใช้ก็เปิดใช้ทุกกฎทันที (อาร์ตแจ้ง 21 ก.ย. ค่ำ:
     ตั้งกฎไว้แล้วเข้าหน้านี้กลับไม่แสดงอะไรเลย เพราะตั้งต้นเป็น "ไม่ใช้กฎ") · เลือก "ไม่ใช้กฎ" เองยังเคารพ */
  rule: { default: "auto" }, outcome: { default: "all", allowed: ["all", "fail", "pass", "pending"] },
};

export function CreativeLibraryView() {
  const { data, inBrandScope, brandFilter } = useApp();
  const today = isoDay(new Date());
  const [filters, setFilters] = useReportFilters(CREATIVE_FILTERS);
  const ads = useAdsData({ needFrom: factsNeedFrom(filters, today), media: true });   // โหลดเท่าช่วงที่เลือก + ช่วงเทียบ · หน้านี้ใช้ภาพ
  const { period, from, to, brand, platform, format, state, sort, q: query, rule: ruleId, outcome } = filters;
  const setFormat = (next) => setFilters({ format: next });
  const setBrand = (next) => setFilters({ brand: next });
  const setPlatform = (next) => setFilters({ platform: next });
  const setState = (next) => setFilters({ state: next });
  const setSort = (next) => setFilters({ sort: next });
  const setQuery = (next) => setFilters({ q: next });
  const setOutcome = (next) => setFilters({ outcome: next });
  const configuredRules = useMemo(() => normalizeCreativeRules(data.settings?.ads_control?.creativeRules), [data.settings]);
  const rules = useMemo(() => configuredRules.filter((rule) => rule.value != null), [configuredRules]);
  // กฎที่เลือกไว้ถูกลบไปแล้ว → กลับเป็นไม่ใช้กฎ
  const activeRule = ruleId === "auto" || ruleId === "all" ? (rules.length ? "all" : "none")
    : rules.some((rule) => rule.id === ruleId) ? ruleId : "none";
  const v = useMemo(() => {
    const { all, cards, brands, range, dataThrough, cutoff } = creativeRowsFor({ data, ads: { source: ads.source, cards: ads.cards, pilot: { summary: { lastSuccessAt: ads.pilot?.summary?.lastSuccessAt } } }, inBrandScope, brandFilter, period, from, to, today });
    const platforms = [...new Set(all.map((row) => row.platform))].sort();
    // แบรนด์ที่จำมาจากหน้าอื่น/ลิงก์ แต่ไม่อยู่ในขอบเขตตอนนี้ = ทุกแบรนด์ (ไม่ให้หน้าว่างโดยไม่รู้สาเหตุ)
    const brandSel = brands.some((item) => item.id === brand) ? brand : "all";
    // ตารางรูปแบบนับจากตัวกรองอื่นทั้งหมด ยกเว้นรูปแบบเอง — เห็นทุกรูปแบบเทียบกันเสมอ
    const filtered = filterCreativeLibrary(all, { brand: brandSel, platform, format, state, sort, query });
    // สรุปผลกฎนับจากชิ้นที่ผ่านตัวกรองอื่นแล้ว (ก่อนกรองผลกฎ) — เห็นภาพรวมผ่าน/ไม่ผ่านของชุดที่กำลังดู
    const ruleSummary = activeRule === "none" ? null : creativeRuleSummary(filtered, rules, activeRule);
    const rows = filterByRuleOutcome(filtered, rules, activeRule, outcome);
    // สถานะเปิด/ปิดเป็นของตอนดึงเช้า — ทุกชิ้นปิดแต่เมื่อวานยังใช้เงิน = ต้องบอก (ทดสอบแบบผู้ใช้จริง 27 ก.ย.)
    const statusNote = ads.source === "meta_pilot" ? statusSnapshotNote(all, cards, today) : null;
    return { rows, all, brands, brandSel, platforms, range, ruleSummary, statusNote, dataThrough, cutoff };
  }, [data, ads.cards, ads.source, ads.pilot?.summary?.lastSuccessAt, inBrandScope, brandFilter, period, from, to, brand, platform, format, state, sort, query, rules, activeRule, outcome, today]);
  const [openIndex, setOpenIndex] = useState(null);
  /* รูปแบบเดียว = ไม่มีอะไรให้เทียบ (รีวิว UX 25 ก.ย.) · กำลังกรองรูปแบบอยู่ = เปิดไว้ให้กดยกเลิกได้ */
  // สถานะแคมเปญจากทุกชิ้นในแคมเปญเดียวกัน — หน้าต่างครีเอทีฟใช้ในส่วน "อยู่ใน N แคมเปญ"
  const statusIndex = useMemo(() => campaignStatusIndex(v.all), [v.all]);
  const listTop = useRef(null);
  /* แบ่งหน้า: ตัวกรอง/การเรียง/ช่วงวัน/แหล่งข้อมูลเปลี่ยน → กลับหน้า 1 · ตัวเลขสรุปด้านบนนับทุกหน้า · ที่เลือกเทียบคงอยู่ข้ามหน้า */
  const pager = usePagination(v.rows, { storageKey: "ssb.creatives.pageSize", sizes: PAGE_SIZES, defaultSize: 12, resetKey: `${period}|${from}|${to}|${brand}|${platform}|${state}|${sort}|${query}|${activeRule}|${outcome}|${ads.source}` });
  const fromShown = isoDay(new Date(v.range.start));
  const pending = isDataPending({ real: ads.source === "meta_pilot", range: v.range, dataThrough: v.dataThrough, hasData: v.all.length > 0 });
  const toShown = v.range.end > v.range.start ? isoDay(new Date(new Date(v.range.end).getTime() - 1)) : fromShown;   // ช่วงว่าง = วันเริ่ม
  // กฎที่เปิดเองอัตโนมัติ (rule=auto) ไม่นับ — ไม่งั้นแผงตัวกรองกางเองทุกครั้งที่มีกฎ (เห็นจริงบนมือถือ 25 ก.ย.)
  const loading = ads.source === "meta_pilot" && ["idle", "loading"].includes(ads.pilot?.status);
  const loadError = ads.source === "meta_pilot" && ads.pilot?.status === "error";   // ชุด A ข้อ 5 — ห้ามบอก "ไม่พบชิ้นงาน"
  /* เมนูตัวกรองรองลอยทับการ์ด → กดนอกเมนูหรือ Esc = ปิด (details ไม่ปิดเอง) */
  const moreRef = useRef(null);
  useEffect(() => {
    const close = (e) => { const el = moreRef.current; if (el?.open && (e.type === "keydown" ? e.key === "Escape" : !el.contains(e.target))) el.open = false; };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, []);
  /* ลิงก์ตั้ง/แก้กฎ — เดิมอยู่แถวล่างของแถบสรุป ถอดแถบแล้วย้ายมาท้ายเมนูตัวกรอง (9 ธ.ค. 69) */
  const rulesLink = (text) => <Link className="cl-more-link" to="/mkt/ads?panel=settings&tab=rules">{text}</Link>;
  const ruleFooter = <p className="cl-more-foot">{v.ruleSummary ? rulesLink("แก้กฎ")
    : configuredRules.length ? <><span>กฎ {configuredRules.length - rules.length} ข้อยังไม่ใส่ค่าเกณฑ์</span>{rulesLink("แก้กฎ")}</>
    : <><span>ยังไม่มีกฎคัดชิ้นงาน</span>{rulesLink("ตั้งกฎคัดครีเอทีฟ")}</>}</p>;
  const moreActive = [platform !== "all", format !== "all", state !== "all", ruleId !== "auto" && activeRule !== "none", outcome !== "all"].filter(Boolean).length;
  return <main className="aw cl">
    {/* หัวแบบเดียวกับหน้าค่าแอด/แคมเปญ (9 ธ.ค. 69): ชื่อซ้าย ตัวกรองขวา วันที่ท้ายสุด · บรรทัดอธิบายใต้ชื่อเอาออก
        ปุ่ม รูป/ตาราง ถอด — เหลือการ์ดอย่างเดียว (อาร์ต 9 ธ.ค. 69 "หน้านี้ไม่เอาแบบตารางละ") · แถบสรุปเหนือการ์ดถอด ค้นหาเป็นตัวแรกของแถวนี้
        ตัวกรองรองเป็นเมนูลอย ไม่กางเอง (กางในแถวหัวจะดันวันที่ตกบรรทัด) — ใช้อยู่กี่ตัวขึ้นบนปุ่ม */}
    <section className="aw-toolbar aw-toolbar--bare" aria-label="ตัวกรองครีเอทีฟ">
      <header className="aw-header"><div className="aw-title"><h1>คลัง Creative</h1></div>
        <div className="aw-controls">
          <label className="cl-search ads-search"><Search size={14} aria-hidden="true" /><input type="search" aria-label="ค้นหาครีเอทีฟ" placeholder="ค้นหาชิ้นงานหรือแคมเปญ" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          <Dropdown label="แบรนด์" options={[["all", "ทุกแบรนด์"], ...v.brands.map((item) => [item.id, item.name])]} value={v.brandSel} onChange={setBrand} /><Dropdown label="เรียง" options={[["spend", "ค่าแอดสูงสุด"], ["purchases", "การซื้อสูงสุด"], ["cpa", "ต้นทุนต่อการซื้อต่ำสุด"], ["roas", "ROAS (Meta) สูงสุด"], ["cpl", "ต้นทุนต่อแชทต่ำสุด"], ["ctr", "CTR ทั้งหมด สูงสุด"], ["frequency", "ความถี่เฉลี่ยรายวันสูงสุด"]]} value={sort} onChange={setSort} />
          <details ref={moreRef} className="cl-more"><summary>ตัวกรอง{moreActive ? ` · ${moreActive}` : ""}</summary><div className="cl-more-body"><Dropdown label="ช่องทาง" options={[["all", "ทุกช่องทาง"], ...v.platforms.map((item) => [item, item])]} value={platform} onChange={setPlatform} /><Dropdown label="รูปแบบ" options={[["all", "ทุกรูปแบบ"], ...Object.entries(FORMAT_LABELS)]} value={format} onChange={setFormat} /><Dropdown label="สภาพชิ้นงาน" options={[["all", "ทั้งหมด"], ["fatigue", FATIGUE_LABEL], ["ready", "มีสื่อแล้ว"], ["waiting", "รอสื่อ"]]} value={state} onChange={setState} /><Dropdown label="กฎ" options={[["none", "ไม่ใช้กฎ"], ...(rules.length > 1 ? [["all", "ทุกกฎ"]] : []), ...rules.map((rule) => [rule.id, ruleTitle(rule)])]} value={activeRule} onChange={(next) => setFilters(next === "none" ? { rule: next, outcome: "all" } : { rule: next })} />{v.ruleSummary && <Dropdown label="ผล" options={outcomeOptions(v.ruleSummary)} value={outcome} onChange={setOutcome} />}{ruleFooter}</div></details>
          <DateRangePicker period={period} from={fromShown} to={toShown} max={today} through={v.cutoff} onChange={({ period: nextPeriod, from: nextFrom, to: nextTo }) => setFilters({ period: nextPeriod, from: nextFrom, to: nextTo })} />
        </div></header>
      <AdsSourceNotice ads={ads} todayOnly={period === "today"} /><StatusSnapshotNote note={v.statusNote} />
    </section>
    {/* โหลดพัง/กำลังโหลด (อาร์ตเคาะ 26 ก.ย.): ระหว่างโหลดห้ามบอก "ไม่พบชิ้นงาน" หรือ ฿0.00 · ภาพพังบอกตรงๆ พร้อมลองใหม่ */}
    {(ads.pilot?.creativesFailed || ads.pilot?.mediaFailed) && <div className="cl-alert" role="alert"><span><b>โหลดภาพครีเอทีฟไม่สำเร็จ</b> · ตัวเลขยังถูกต้อง แต่ชิ้นงานยังไม่มีภาพ{ads.pilot?.creativesFailed ? "และอาจแยกเป็นหลายชิ้น" : ""}</span><button type="button" onClick={ads.reload}>ลองใหม่</button></div>}
    {loadError ? <div className="cl-alert" role="alert"><span><b>โหลดตัวเลขไม่สำเร็จ{(r => r ? ` · ${r}` : "")(adsErrorText(ads.pilot?.error, null))}</b> — ยังแสดงชิ้นงานไม่ได้ ไม่ได้แปลว่าช่วงนี้ไม่มีครีเอทีฟ</span><button type="button" onClick={() => ads.reload?.()}>ลองใหม่</button></div>
    : loading ? <section className="cl-loading" role="status" aria-label="กำลังโหลด"><span>กำลังโหลดชิ้นงาน…</span><div className="cl-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="cl-skeleton" aria-hidden="true" />)}</div></section> : <>
    <div ref={listTop} className="cl-list-top" />
    {v.rows.length ? <>
      <section className="cl-grid">{pager.pageItems.map((row, i) => <CreativeCard key={row.key} row={row} onOpen={() => setOpenIndex(pager.start + i)} ruleResult={evaluateCreativeRules(row, rules, activeRule)} ruleText={RULE_TEXT} />)}</section>
      <Pagination pager={pager} sizes={PAGE_SIZES} unit="ชิ้นงาน" label="แบ่งหน้า Creative" onChange={() => scrollToList(listTop)} /></>
      : pending
        ? <DataPending label={rangeLabel(fromShown, toShown)} through={v.dataThrough} />
        : <section className="cl-empty"><ImageIcon size={28} /><strong>ไม่พบชิ้นงานในช่วงนี้</strong><span>ลองเปลี่ยนช่วงเวลาหรือล้างตัวกรอง</span></section>}
    </>}
    {/* หน้าต่างเลื่อน ‹ › ได้ครบทุกชิ้น ไม่หยุดที่ขอบหน้าที่แบ่งไว้ (ชุด B ข้อ 17) */}
    {openIndex != null && <CreativeViewer rows={v.rows} index={openIndex} onIndex={setOpenIndex} onClose={() => setOpenIndex(null)} canPreview={ads.canPreview} campaignStatus={statusIndex} ruleOf={activeRule === "none" ? null : (row) => evaluateCreativeRules(row, rules, activeRule)} />}
  </main>;
}
