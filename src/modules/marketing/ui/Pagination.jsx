/* Pagination — แถบเปลี่ยนหน้า: "13–24 จาก 266" · ขนาดหน้า | ‹ เลขหน้า ›
   คีย์บอร์ดใช้ได้ทุกปุ่ม · หน้าปัจจุบัน aria-current="page" · มีหน้าเดียวก็ยังโชว์จำนวน (ไม่โชว์ปุ่ม)
   9 ธ.ค. 69 (อาร์ต "ไม่เอา ui slop"): ถอดกล่องกรอบ/ปุ่มกรอบ/ป้ายก่อนหน้า-ถัดไป/หน้าปัจจุบันสีน้ำเงิน
   คลาส .pg → .pgn เพราะ .pg เป็นของมาตรวัด PaceGauge (สไตล์ .mkt-root .pg เคยไปโดนมาตรวัดได้) */
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Dropdown } from "./Dropdown.jsx";
import { pageNumbers } from "./pagination.js";
import "./pagination.css";

export function Pagination({ pager, sizes, unit = "รายการ", label = "แบ่งหน้า", size = "compact", onChange }) {
  const { page, pages, from, to, total, pageSize, setPage, setPageSize } = pager;
  if (!total) return null;
  const go = (next) => { if (next < 1 || next > pages || next === page) return; setPage(next); onChange?.(next); };
  return <nav className="pgn" data-size={size} aria-label={label}>
    <p className="pgn-count" aria-live="polite"><b>{from.toLocaleString("th-TH")}–{to.toLocaleString("th-TH")}</b> จาก <b>{total.toLocaleString("th-TH")}</b> {unit}</p>
    <Dropdown size={size} appearance="quiet" label="ต่อหน้า" ariaLabel="จำนวนต่อหน้า" align="end" options={sizes.map((n) => [String(n), String(n)])} value={String(pageSize)} onChange={(value) => { setPageSize(Number(value)); onChange?.(1); }} />
    {pages > 1 && <div className="pgn-pages">
      <button type="button" className="pgn-step" onClick={() => go(page - 1)} disabled={page === 1} aria-label="หน้าก่อนหน้า"><ChevronLeft size={16} aria-hidden="true" /></button>
      <ol>{pageNumbers(page, pages).map((n, i) => n === "…"
        ? <li key={`gap-${i}`} className="pgn-gap" aria-hidden="true">…</li>
        : <li key={n}><button type="button" className={n === page ? "is-current" : ""} aria-current={n === page ? "page" : undefined} aria-label={`หน้า ${n}`} onClick={() => go(n)}>{n}</button></li>)}</ol>
      {/* จอแคบโชว์ "หน้า 1 / 3" แทนแถวเลข — เดิมซ่อนเลขกลางแล้วเหลือ "1 3" ดูเหมือนหน้า 2 หาย (ตรวจ 10 ธ.ค. 69) */}
      <span className="pgn-compact">หน้า <b>{page}</b> / {pages}</span>
      <button type="button" className="pgn-step" onClick={() => go(page + 1)} disabled={page === pages} aria-label="หน้าถัดไป"><ChevronRight size={16} aria-hidden="true" /></button>
    </div>}
  </nav>;
}
