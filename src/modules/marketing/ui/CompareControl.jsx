/* ตัวเลือกฐานเทียบ ใช้ทุกหน้า ads — "เดือนนี้" ล็อกเป็นวันเดียวกันเดือนก่อน (ทุกตัวบนหน้าต้องฐานเดียวกัน · effectiveCompare) */
import { Dropdown } from "./Dropdown.jsx";

export function CompareControl({ period, value, onChange, size }) {
  /* เดือนนี้ล็อกเทียบวันเดียวกันเดือนก่อน — ไม่ใช่ตัวเลือก ไม่ต้องมีชิปที่กดไม่ได้บนแถบ (อาร์ต 9 ธ.ค. 69 รื้อหัวหน้า) · บอกที่หัว "เทียบเดือนก่อน" แทน */
  if (period === "mtd") return null;
  return <Dropdown size={size} label="เทียบ" options={[["previous", period === "wtd" ? "สัปดาห์ก่อน" : "ช่วงก่อน"], ["lastMonth", "เดือนก่อน"]]} value={value} onChange={onChange} />;
}
