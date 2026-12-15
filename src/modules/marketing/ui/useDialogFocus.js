/* focus ของ dialog/แผงเลื่อน (ชุด B ตรวจรอบละเอียด 26 ก.ย.) — ใช้ร่วมกันทั้งแผงแคมเปญและหน้าต่างครีเอทีฟ
   เปิด: จำตัวที่เปิด + ย้าย focus เข้า · Tab/Shift+Tab วนในกล่อง · Esc ปิด · ปิด: คืน focus ให้ตัวที่เปิด
   มี dialog ซ้อนข้างใน (หน้าต่างครีเอทีฟในแผงแคมเปญ) = ให้ตัวในจัดการ Esc/Tab เอง */
import { useEffect, useRef, useState } from "react";

// A confirmation sheet can be a sibling, not a descendant, of its opener.
const openDialogs = [];
let previousOverflow;
const FOCUSABLE = "button:not([disabled]), summary, a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";
const nestedDialog = (root, from) => {
  const inner = from?.closest?.("[role='dialog']");
  return inner && inner !== root ? inner : root.querySelector("[role='dialog']");
};

// ไม่นับปุ่มใน sidebar ที่ซ่อนบนมือถือ หรือเนื้อหาของ details ที่ยังพับอยู่
const visibleWithin = (element, root) => {
  for (let node = element; node && node !== root; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (node.hidden || node.inert || style.display === "none" || style.visibility === "hidden") return false;
    if (node.tagName === "DETAILS" && !node.open && !node.querySelector("summary")?.contains(element)) return false;
  }
  return true;
};

/** active: dialog เปิดอยู่ · ref: กล่อง dialog · onClose: ปิด (อ่านค่าล่าสุดเสมอ) · initialFocus: ref ของตัวที่ควรได้ focus แรก */
export function useDialogFocus(active, ref, onClose, initialFocus = null) {
  const close = useRef(onClose);
  close.current = onClose;
  // Capture the trigger before React applies inert to the page or autoFocus inside the dialog.
  const [triggerAtMount] = useState(() => active && typeof document !== "undefined" ? document.activeElement : null);
  useEffect(() => {
    if (!active) return undefined;
    const root = ref.current;
    if (!root) return undefined;
    const current = document.activeElement;
    const layer = { root, opener: root.contains(current) || current === document.body ? triggerAtMount : current };
    if (!openDialogs.length) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    openDialogs.push(layer);
    // Respect an autoFocus field or a safe default such as “กลับไปกรอกต่อ”.
    if (!root.contains(current)) (initialFocus?.current ?? root.querySelector(FOCUSABLE) ?? root).focus?.();
    const onKey = (event) => {
      if (openDialogs.at(-1) !== layer || event.defaultPrevented) return;
      if (event.key === "Escape") {
        if (nestedDialog(root, event.target)) return;   // หน้าต่างที่ซ้อนอยู่ปิดตัวเองก่อน
        event.preventDefault();
        close.current?.();
        return;
      }
      if (event.key !== "Tab" || !root.contains(event.target)) return;
      if (nestedDialog(root, event.target)) return;
      const items = [...root.querySelectorAll(FOCUSABLE)].filter((el) => !nestedDialog(root, el) && visibleWithin(el, root));
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const wasTop = openDialogs.at(-1) === layer;
      const index = openDialogs.indexOf(layer);
      const child = openDialogs[index + 1];
      if (child && (!child.opener?.isConnected || root.contains(child.opener))) child.opener = layer.opener;
      if (index >= 0) openDialogs.splice(index, 1);
      if (!openDialogs.length) document.body.style.overflow = previousOverflow;
      if (wasTop) {
        const previous = openDialogs.at(-1);
        const target = layer.opener?.isConnected && !layer.opener.disabled
          ? layer.opener : previous?.root.querySelector(FOCUSABLE);
        target?.focus();
      }
    };
  }, [active, ref, initialFocus, triggerAtMount]);
}
