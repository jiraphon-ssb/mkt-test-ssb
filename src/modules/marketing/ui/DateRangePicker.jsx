import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { PERIOD_PRESETS, periodRange, isoDay, monthGrid, rangeLabel, daysInclusive, MONTHS_TH_FULL, WEEKDAYS_TH, thaiYear } from "../adsScope.js";
import "./dateRangePicker.css";

/* DateRangePicker — ปุ่มเดียวเปิด popover: ซ้าย = ช่วงสำเร็จรูป (radio) · ขวา = ปฏิทิน 2 เดือน เลือกช่วงเอง (คลิกวันแรก → วันสุดท้าย)
   props: period · from/to (ISO วัน รวมหัวท้าย ที่แสดงอยู่) · onChange({period, from, to}) กดยืนยันถึงส่ง · max = วันสุดท้ายที่เลือกได้ (วันนี้)
   วันที่ทั้งหมดคิดใน adsScope.js (มีเทส) — คอมโพเนนต์นี้แค่แสดงผล/รับคลิก */
// ช่วงว่าง (เช่นสัปดาห์นี้วันจันทร์ก่อนข้อมูลเข้า) = วันเริ่มวันเดียว ไม่กลับหัว
const toShown = (range) => { const from = isoDay(new Date(range.start)); return { from, to: new Date(range.end) > new Date(range.start) ? isoDay(new Date(new Date(range.end).getTime() - 1)) : from }; };
const monthOf = (iso) => ({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1 });
const addMonths = ({ y, m }, n) => { const d = new Date(Date.UTC(y, m + n, 1)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; };
const compactMode = () => window.innerWidth <= 860;
const watchSize = (fn) => {
  window.addEventListener("resize", fn);
  return () => window.removeEventListener("resize", fn);
};
const monthIndex = ({ y, m }) => y * 12 + m;

// ปุ่มแสดงวันสุดท้ายที่ใช้คำนวณได้ โดยปฏิทินยังเก็บวันสิ้นสุดที่ผู้ใช้เลือกเอง
export function DateRangePicker({ period, from, to, displayTo = to, onChange, max = isoDay(new Date()), presets = PERIOD_PRESETS, size = "compact", className = "", through = null, rollingThrough = through, customLabel = "กำหนดเอง" }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ period, from, to });
  const [pending, setPending] = useState(null);
  const [hover, setHover] = useState(null);
  // Anchor on the last visible month. Rotation keeps an unfinished range intact.
  const compact = useSyncExternalStore(watchSize, compactMode, () => false);
  const Pop = compact ? "dialog" : "div";
  const [view, setView] = useState(() => monthOf(to));
  const [alignEnd, setAlignEnd] = useState(false);
  const root = useRef(null);
  const popup = useRef(null);
  const close = () => {
    setOpen(false);
    root.current?.querySelector(".drp-trigger")?.focus();
  };
  const today = isoDay(new Date());

  useEffect(() => {
    if (!open) return;
    setDraft({ period, from, to }); setPending(null); setHover(null); setView(monthOf(to));
    const onDown = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); close(); } };
    document.addEventListener("pointerdown", onDown); document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open, period, from, to]);

  useLayoutEffect(() => {
    const pop = popup.current;
    if (!open || !pop) return;
    if (compact) {
      if (pop.showModal) pop.showModal();
      else pop.setAttribute("open", "");
      return () => pop.close?.();
    }
    const place = () => {
      const trigger = root.current.getBoundingClientRect();
      const box = pop.getBoundingClientRect();
      const right = trigger.width ? trigger.left + box.width : box.right;
      const align = right > window.innerWidth - 8;
      setAlignEnd(align);
      const left = align ? trigger.right - box.width : trigger.left;
      const target = Math.max(8, Math.min(left, window.innerWidth - box.width - 8));
      pop.style.marginInlineStart = align ? "" : `${target - left}px`;
      pop.style.marginInlineEnd = align ? `${left - target}px` : "";
      const below = window.innerHeight - trigger.bottom - 14;
      const above = trigger.top - 14;
      const up = below < pop.scrollHeight && above > below;
      pop.style.top = up ? "auto" : "";
      pop.style.bottom = up ? "calc(100% + 6px)" : "";
      pop.style.maxHeight = `${Math.max(160, up ? above : below)}px`;
    };
    place();
    return watchSize(place);
  }, [open, compact]);

  const presetLabel = presets.find((p) => p[0] === period)?.[1] ?? customLabel;
  // through = วันสุดท้ายที่มีข้อมูล — ช่วง "ล่าสุด/นี้" ในตัวเลือกต้องตรงกับที่หน้าคิดจริง (ตรวจรอบ 28 ก.ย.)
  const pickPreset = (key) => { const s = toShown(periodRange(key, null, null, new Date(), ["7d", "14d", "30d"].includes(key) ? rollingThrough : through)); setDraft({ period: key, ...s }); setPending(null); setHover(null); setView(monthOf(s.to)); };
  const clickDay = (iso) => {
    if (iso > max) return;
    setHover(null);
    if (!pending) { setPending(iso); setDraft({ period: "custom", from: iso, to: iso }); return; }
    const [a, b] = iso < pending ? [iso, pending] : [pending, iso];
    setDraft({ period: "custom", from: a, to: b }); setPending(null);
  };
  const [pFrom, pTo] = pending && hover ? (hover < pending ? [hover, pending] : [pending, hover]) : [draft.from, draft.to];
  const months = compact ? [view] : [addMonths(view, -1), view];
  const canNext = monthIndex(view) < monthIndex(monthOf(max));
  const apply = () => { onChange(draft); close(); };
  const navigate = (step) => { setHover(null); setView((v) => addMonths(v, step)); };

  return <div ref={root} data-size={size} className={`drp ${open ? "drp--open" : ""} ${className}`}>
    <button type="button" className="drp-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
      <CalendarDays size={14} aria-hidden="true" /><span><b>{presetLabel}</b> · {rangeLabel(from, displayTo)}</span><ChevronDown size={14} aria-hidden="true" />
    </button>
    {open && <Pop ref={popup} className={`drp-pop${!compact && alignEnd ? " drp-pop--end" : ""}`} role="dialog" aria-label="เลือกช่วงเวลา"
      onCancel={close} onPointerDown={(event) => {
        if (!compact || event.target !== popup.current) return;
        const rect = popup.current.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
      }}>
      <div className="drp-presets" role="radiogroup" aria-label="ช่วงสำเร็จรูป">
        <span className="drp-presets-title">ช่วงเวลา</span>
        {presets.map(([key, label]) => <button type="button" key={key} role="radio" aria-checked={draft.period === key} className={`drp-preset ${draft.period === key ? "is-on" : ""}`} onClick={() => pickPreset(key)}><i /><span>{label}</span></button>)}
        <button type="button" role="radio" aria-checked={draft.period === "custom"} className={`drp-preset ${draft.period === "custom" ? "is-on" : ""}`} onClick={() => { setDraft((d) => ({ ...d, period: "custom" })); }}><i /><span>กำหนดเอง</span></button>
      </div>
      <div className="drp-cal">
        <div className="drp-months">
          {months.map((mo, i) => <div className="drp-month" key={i}>
            <header>
              {i === 0 ? <button type="button" className="drp-nav" aria-label="เดือนก่อนหน้า" onClick={() => navigate(-1)}><ChevronLeft size={16} /></button> : <span className="drp-nav-spacer" />}
              <strong aria-live="polite">{MONTHS_TH_FULL[mo.m]} {thaiYear(mo.y)}</strong>
              {i === months.length - 1 ? <button type="button" className="drp-nav" aria-label="เดือนถัดไป" disabled={!canNext} onClick={() => navigate(1)}><ChevronRight size={16} /></button> : <span className="drp-nav-spacer" />}
            </header>
            <div className="drp-grid" role="grid" aria-label={`${MONTHS_TH_FULL[mo.m]} ${thaiYear(mo.y)}`} onMouseLeave={() => setHover(null)}>
              {WEEKDAYS_TH.map((w) => <span key={w} className="drp-wd" role="columnheader">{w}</span>)}
              {monthGrid(mo.y, mo.m).flat().map((iso, idx) => iso == null ? <span key={`e${idx}`} className="drp-empty" /> : (() => {
                const disabled = iso > max;
                const isStart = iso === pFrom, isEnd = iso === pTo, inRange = iso > pFrom && iso < pTo;
                return <button type="button" key={iso} role="gridcell" aria-selected={isStart || isEnd || inRange} aria-label={rangeLabel(iso, iso)} disabled={disabled}
                  className={`drp-day ${isStart ? "is-start" : ""} ${isEnd ? "is-end" : ""} ${inRange ? "in-range" : ""} ${iso === today ? "is-today" : ""} ${pending === iso ? "is-pending" : ""}`}
                  onMouseEnter={() => pending && !disabled && setHover(iso)} onClick={() => clickDay(iso)}>{Number(iso.slice(8, 10))}</button>;
              })())}
            </div>
          </div>)}
        </div>
        <footer className="drp-foot">
          <span className="drp-summary" aria-live="polite">{pending ? `${rangeLabel(pending, pending)} · เลือกวันสุดท้าย` : <>{rangeLabel(draft.from, draft.to)} <small>· {daysInclusive(draft.from, draft.to)} วัน</small></>}</span>
          <div className="drp-actions"><button type="button" className="drp-btn" onClick={close}>ยกเลิก</button><button type="button" className="drp-btn drp-btn--primary" disabled={Boolean(pending) || draft.to > max} onClick={apply}>ใช้ช่วงนี้</button></div>
        </footer>
      </div>
    </Pop>}
  </div>;
}
