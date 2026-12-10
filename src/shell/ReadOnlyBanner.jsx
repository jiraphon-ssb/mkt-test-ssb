import { AlertTriangle } from "lucide-react";
import { apiClient } from "../foundation/data/apiClient.js";

/* แถบอ่านอย่างเดียว (10 ธ.ค. 69) — เปิดแอปตอนต่อฐานไม่ติด → จอแสดงข้อมูลตัวอย่าง และ supabaseStore ไม่ยอมบันทึก
   (บันทึกได้ = ข้อมูลตัวอย่างทับข้อมูลจริงทั้งก้อน) · ต้องบอกก่อนผู้ใช้ลงมือแก้ · ปิดไม่ได้ — ทางออกเดียวคือต่อใหม่ */
export default function ReadOnlyBanner({ onRetry = () => window.location.reload() }) {
  if (!apiClient.marketing.readOnly()) return null;
  return <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-amber-300/25 bg-amber-300/10 px-5 py-2.5 text-[13px] leading-relaxed text-amber-100">
    <AlertTriangle size={16} aria-hidden="true" className="shrink-0 text-amber-200" />
    <p className="m-0 min-w-0 flex-1"><b className="font-semibold text-amber-50">ต่อฐานข้อมูลไม่สำเร็จ</b> — ตอนนี้เป็นข้อมูลตัวอย่าง สิ่งที่แก้จะไม่ถูกบันทึก</p>
    <button type="button" onClick={onRetry}
      className="rounded-md border border-amber-200/40 px-3 py-1 text-[13px] font-medium text-amber-50 hover:bg-amber-200/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200">ลองเชื่อมต่อใหม่</button>
  </div>;
}
