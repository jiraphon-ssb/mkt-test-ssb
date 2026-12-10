import { Fragment } from "react";

/* ข้อความที่คั่นด้วย " · " — ให้ตัดบรรทัดได้เฉพาะระหว่างท่อน
   Chrome ตัดคำไทยด้วยพจนานุกรมที่ไม่รู้จักคำทับศัพท์ ("ออเดอร์" → "ออเด|อร์") ที่จอแคบ (ตรวจ responsive 10 ธ.ค. 69)
   · ท่อนสั้นห่อ .nobr · ท่อนยาวเกิน 24 ตัวปล่อยตัดตามปกติ กันล้นจอ 320
   · "·" ติดท้ายท่อนก่อนหน้าด้วย NBSP — ไม่ขึ้นต้นบรรทัด */
const MAX_KEEP = 24;

export function Phrases({ text }) {
  if (typeof text !== "string" || !text.includes(" · ")) return text ?? null;
  const parts = text.split(" · ");
  return parts.map((part, i) => {
    const last = i === parts.length - 1;
    const piece = last ? part : `${part} ·`;
    return <Fragment key={i}>{part.length <= MAX_KEEP ? <span className="nobr">{piece}</span> : piece}{last ? null : " "}</Fragment>;
  });
}
