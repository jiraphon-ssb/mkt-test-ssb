/* RevenueBasisToggle — กลุ่มปุ่ม "คิดจาก · ยอดใหม่ / ยอดรวม" ชิ้นเดียวใช้ทุกหน้า (Overview · แคมเปญ) ให้หน้าตา/ป้าย/a11y ตรงกัน
   สไตล์: .aw-basis ใน adsSectionTabs.css (สูตรเดียวกับ .aw-presets/.cp-basis) */
/* อาร์ต 9 ธ.ค. 69: "คิดจาก ยอดใหม่/ยอดรวม อันนี้คืออะไร" + อยากแยกยอดเก่า → ป้าย "ยอดขาย" บอกว่าเลือกอะไร · 3 ทาง รวม/ลูกค้าใหม่/ลูกค้าเก่า
   ชื่อเต็มอยู่ใน title ให้ชี้ดูได้ */
const OPTIONS = [["total", "รวม", "ยอดขายทุกออเดอร์"], ["new", "ลูกค้าใหม่", "ยอดจากลูกค้าที่ซื้อครั้งแรก"], ["old", "ลูกค้าเก่า", "ยอดจากลูกค้าเดิมที่กลับมาซื้อ = รวม − ลูกค้าใหม่"]];

export function RevenueBasisToggle({ value = "total", onChange, label = "ยอดขาย" }) {
  const move = (event, index) => {
    const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = (index + delta + OPTIONS.length) % OPTIONS.length;
    event.currentTarget.parentElement.querySelectorAll('[role="radio"]')[next].focus();
    onChange(OPTIONS[next][0]);
  };
  return <div className="aw-basis" role="radiogroup" aria-label="ฐานยอดขาย">
    <span>{label}</span>
    {OPTIONS.map(([key, text, hint], index) => <button type="button" role="radio" key={key} title={hint}
      aria-checked={value === key} tabIndex={value === key ? 0 : -1} className={value === key ? "active" : ""}
      onKeyDown={event => move(event, index)} onClick={() => onChange(key)}>{text}</button>)}
  </div>;
}
