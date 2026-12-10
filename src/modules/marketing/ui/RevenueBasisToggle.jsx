/* RevenueBasisToggle — กลุ่มปุ่ม "คิดจาก · ยอดใหม่ / ยอดรวม" ชิ้นเดียวใช้ทุกหน้า (Overview · แคมเปญ) ให้หน้าตา/ป้าย/a11y ตรงกัน
   สไตล์: .aw-basis ใน adsSectionTabs.css (สูตรเดียวกับ .aw-presets/.cp-basis) */
/* อาร์ต 9 ธ.ค. 69: "คิดจาก ยอดใหม่/ยอดรวม อันนี้คืออะไร" + อยากแยกยอดเก่า → ป้าย "ยอดขาย" บอกว่าเลือกอะไร · 3 ทาง รวม/ลูกค้าใหม่/ลูกค้าเก่า
   ชื่อเต็มอยู่ใน title ให้ชี้ดูได้ */
const OPTIONS = [["total", "รวม", "ยอดขายทุกออเดอร์"], ["new", "ลูกค้าใหม่", "ยอดจากลูกค้าที่ซื้อครั้งแรก"], ["old", "ลูกค้าเก่า", "ยอดจากลูกค้าเดิมที่กลับมาซื้อ = รวม − ลูกค้าใหม่"]];

export function RevenueBasisToggle({ value, onChange, label = "ยอดขาย" }) {
  return <div className="aw-basis" role="radiogroup" aria-label="ฐานยอดขาย">
    <span>{label}</span>
    {OPTIONS.map(([key, text, hint]) => <button type="button" role="radio" key={key} title={hint} aria-checked={value === key} className={value === key ? "active" : ""} onClick={() => onChange(key)}>{text}</button>)}
  </div>;
}
