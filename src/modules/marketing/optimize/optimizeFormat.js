/* รูปแบบเงิน/วัน + ไอคอนคำตัดสิน — หน้า Optimize แอดกับแผงรายละเอียดใช้ร่วมกัน */
import { ArrowLeftRight, Hourglass, Minus, PauseCircle, TrendingDown, TrendingUp } from "lucide-react";

export const THAI_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const dayOf = (iso) => { const [, m, d] = iso.split("-").map(Number); return `${d} ${THAI_MONTH[m - 1]}`; };
export const baht = (n) => `฿${Number(n).toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : 2 })}`;
export const signedBaht = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${baht(Math.abs(n))}`;

export const ICON = { pause: PauseCircle, decrease: TrendingDown, increase: TrendingUp, move: ArrowLeftRight, keep: Minus, learning: Hourglass, wait: Hourglass };

