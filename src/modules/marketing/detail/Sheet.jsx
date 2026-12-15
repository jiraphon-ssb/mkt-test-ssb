/* ============================================================
 Sheet — แผงกรอกข้อมูลที่เตือนก่อนปิดเมื่อมีงานค้าง
 ยึดภาษาดีไซน์จากฟอร์ม Brief v2 เป็นมาตรฐาน:
  · หัว sticky: eyebrow (รหัส/หมวด) + title + ปุ่มปิด
  · body: Field (label + ดอกจันบังคับ + hint)
  · footer: ปุ่มหลักและปุ่มรอง + ข้อความช่วยใต้ปุ่ม
 ปิดได้ด้วย: คลิกฉากหลัง · ปุ่ม ✕ · Esc
 ============================================================ */
import { Button, IconButton } from "../../../foundation/design/controls.jsx";
import { useRef, useState } from "react";
import { useDialogFocus } from "../ui/useDialogFocus.js";
import { InfoButton } from "../mktInfoButton.jsx";

/**
 * @param {object} p
 * @param {boolean} [p.dirty]         มีข้อมูลที่ยังไม่บันทึกอยู่ในฟอร์มนี้
 * @param {string}  [p.dirtyMessage]  ข้อความในกล่องยืนยันตอนจะปิดทั้งที่ยังไม่บันทึก
 */
export function Sheet({
  eyebrow, title, head, subhead, wide, compact, className, onClose, children, footer,
  dirty = false, dirtyMessage,
}) {
  const boxRef = useRef(null);
  /* ทางออกทางเดียวของทุก popup — ✕ · คลิกฉากหลัง · Esc วิ่งผ่านตัวนี้หมด
     ถ้ายังไม่บันทึกจะถามก่อนเสมอ ไม่ว่าปิดด้วยวิธีไหน (เดิมแต่ละ popup ต่างคนต่างทำ
     บางใบไม่ถามเลย กรอกไปครึ่งทางแล้วกดพลาด = หายหมด) */
  const [askClose, setAskClose] = useState(false);
  const requestClose = () => {
    if (dirty) setAskClose(true);
    else onClose();
  };
  useDialogFocus(true, boxRef, requestClose);

  return (<><div className="overlay" onClick={requestClose}>
   <div ref={boxRef} className={`sheet ${wide ? "wide" : ""} ${compact ? "compact" : ""} ${className ?? ""}`} role="dialog" aria-modal="true" aria-label={title ?? eyebrow ?? "dialog"} onClick={(e) => e.stopPropagation()}>
    {/* ไม่มีหัวเรื่อง = ไม่ต้องมีแถบหัว (กันพื้นที่ว่างเปล่า) — ปุ่มปิดลอยมุมขวา */}
    {head || title || eyebrow || subhead ? (<div className="sheet-head">
      <div className="sheet-head-row">
       {head ?? (<div style={{ flex: 1, minWidth: 0 }}>
         {eyebrow && <div className="sheet-eyebrow mono">{eyebrow}</div>}
         {title && <h2>{title}</h2>}
        </div>)}
       <IconButton onClick={requestClose} label="ปิด (Esc)" title="ปิด · Esc">✕</IconButton>
      </div>
      {subhead}
     </div>) : (<IconButton className="x-float" onClick={requestClose} label="ปิด (Esc)" title="ปิด · Esc">✕</IconButton>)}

    <div className="sheet-body">{children}</div>

    {footer && <div className="sheet-foot">{footer}</div>}
   </div>
  </div>

  {/* กล่องยืนยันของ popup ใบนี้เอง — ไม่ผูกกับ context ใด จะได้ใช้ได้ทุกที่ที่ใช้ Sheet */}
  {askClose && (<Sheet
    compact
    title="ปิดโดยไม่บันทึก?"
    onClose={() => setAskClose(false)}
    footer={<div className="confirm-foot">
      <Button variant="danger-outline" onClick={() => { setAskClose(false); onClose(); }}>ปิดโดยไม่บันทึก</Button>
      <Button variant="primary" autoFocus onClick={() => setAskClose(false)}>กลับไปกรอกต่อ</Button>
     </div>}
   >
   <div className="confirm-msg">
    {dirtyMessage ?? "ยังมีข้อมูลที่กรอกไว้แต่ยังไม่ได้บันทึก — ปิดแล้วข้อมูลนี้จะหายไป"}
   </div>
  </Sheet>)}
  </>);
}
/* ---------- Field: label convention ของ Brief v2 ---------- */
export function Field({ label, required, hint, info, children, }) {
  return (<div className="field-row">
   <div className="form-label">
    {label} {required && <span className="req">*</span>}
    {/* คำอธิบายยาวเก็บในปุ่ม i — hint ใช้เฉพาะประโยคที่เปลี่ยนพฤติกรรมตอนกรอก */}
    {info && <InfoButton label={typeof label === "string" ? label : "คำอธิบาย"} text={info}/>}
   </div>
   {children}
   {hint && <div className="field-hint">{hint}</div>}
  </div>);
}
/* ---------- ปุ่มท้าย popup: หลัก + รอง + ข้อความช่วย ---------- */
export function SheetActions({ primaryLabel, onPrimary, primaryDisabled, secondaryLabel, onSecondary, danger, help, }) {
  return (<>
   <div className="sheet-actions">
    {secondaryLabel && (<Button onClick={onSecondary}>{secondaryLabel}</Button>)}
    <Button variant={danger ? "danger" : "primary"} disabled={primaryDisabled} onClick={onPrimary}>
     {primaryLabel}
    </Button>
   </div>
   {help && <div className="gate-msg">{help}</div>}
  </>);
}
export function ConfirmDialog({ options, onResolve, }) {
  /* กล่องยืนยันมาตรฐาน — งานทำลาย: ปุ่ม "ทำต่อ" ปลอดภัย(dark)เด่นอยู่ขวา
     ปุ่มทำลายเป็นรอง(ghost ตัวหนังสือแดง)อยู่ซ้าย · ไม่ใช่ปุ่มแดงยักษ์เต็มความกว้าง */
  const cancel = options.cancelLabel ?? "ยกเลิก";
  const confirm = options.confirmLabel ?? "ยืนยัน";
  return (<Sheet compact title={options.title} onClose={() => onResolve(false)}
    footer={<div className="confirm-foot">
     {options.danger ? (<>
       <Button variant="danger-outline" onClick={() => onResolve(true)}>{confirm}</Button>
       <Button variant="primary" autoFocus onClick={() => onResolve(false)}>{cancel}</Button>
      </>) : (<>
       <Button onClick={() => onResolve(false)}>{cancel}</Button>
       <Button variant="primary" autoFocus onClick={() => onResolve(true)}>{confirm}</Button>
      </>)}
    </div>}>
   {options.message && (<div className="confirm-msg">{options.message}</div>)}
  </Sheet>);
}
