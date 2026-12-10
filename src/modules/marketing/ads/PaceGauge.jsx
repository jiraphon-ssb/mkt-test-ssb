/* หน้าปัดจังหวะ — ครึ่งวงกลม เติมจากซ้าย สเกล 0–200% (รื้อ UI 9 ธ.ค. 69 · mockup docs/mockups/redesign-2026-12-09)
   อ่านได้ในครั้งเดียวโดยไม่ต้องหาหมุดก่อน เพราะมี 4 อย่างครบ:
     ① ขีดแผน 100% สีน้ำเงิน (สีเดียวกับ "แผน" ทั้งแอป) + หมุดสามเหลี่ยมบนยอดโค้ง
     ② โซนเกณฑ์วงในบางๆ (แดง/เหลือง/เขียว) — ค่าขอบมาจาก gaugeZones ตัวเดียวกับที่ตัดสินจริง
     ③ ปลายค่าจริงตัดตรง + ขีดเคอร์เซอร์ขาว — ปลายมนล้ำไปครึ่งความหนาเส้น อ่านตำแหน่งคลาด
     ④ สถานะเป็นคำเสมอ (pg-state / aria-label) ไม่สื่อด้วยสีอย่างเดียว
   mini = หน้าปัดเล็กในแถบตัวชี้วัด/funnel: ไม่มีขีดย่อย ป้าย และคำบรรยาย */
import { GAUGE_MAX, gaugeFraction, gaugeZones, paceLabel, paceReason, paceTone } from "./paceEngine.js";
import { fmtNum } from "../dash/charts/theme.js";
import "./paceGauge.css";

const BIG = { W: 240, CX: 120, CY: 126, R: 92, SW: 16, top: -14, H: 162 };
const MINI = { W: 120, CX: 60, CY: 62, R: 46, SW: 10, top: -8, H: 74 };
const f2 = (n) => n.toFixed(2);

/** kind = ชุดคำที่ใช้ · higher (จังหวะรายเดือน) · spend (งบ) · rate_higher (ROAS) · rate_lower (%Ads · CPL · CAC)
    ไม่ใส่ = เดาจาก direction ของ pace ที่ส่งมา · prev = อัตราส่วนของเดือนก่อน ณ วันเดียวกัน (ไม่มี = ไม่วาด) */
export function PaceGauge({ pace, kind = null, title = "จังหวะทำยอด", caption = "ของที่ควรได้ถึงวันนี้", width = 200, mini = false, label: sideLabel = null, showValue = true, showState = true, prev = null }) {
  const G = mini ? MINI : BIG;
  const { CX, CY, R, SW } = G;
  const pt = (f, r) => {
    const a = Math.PI * (1 - Math.min(1, Math.max(0, f)));
    return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
  };
  const arc = (f1, f2_, r) => {
    const [x1, y1] = pt(f1, r), [x2, y2] = pt(f2_, r);
    return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  };
  // ฟังก์ชันคืน element ธรรมดา ไม่ใช่ component ที่ประกาศใน render (แบบนั้น React เห็นเป็นชนิดใหม่ทุกรอบ แล้ว remount ทุกเส้น)
  const radial = (f, r1, r2, className, w, key) => {
    const [x1, y1] = pt(f, r1), [x2, y2] = pt(f, r2);
    return <line key={key} className={className} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={w} />;
  };

  const state = pace?.state ?? "unknown";
  const tone = paceTone(state);
  const direction = kind ?? pace?.direction ?? "higher";
  const label = paceLabel(state, direction, pace?.value);
  const reason = paceReason(pace?.reason);
  const { fraction, over } = gaugeFraction(pace?.value);
  const text = pace?.value == null ? "—" : `${fmtNum(pace.value * 100, 2)}%`;
  const prevOk = prev != null && Number.isFinite(prev);

  const outer = R + SW / 2, inner = R - SW / 2;
  const zr = inner - (mini ? 4 : 6), zw = mini ? 2.5 : 3.5, gap = mini ? 0.008 : 0.004;
  const ticks = mini
    ? [0, 0.5, 1.5, 2].map((p) => ({ p, major: true }))
    : Array.from({ length: 21 }, (_, i) => i / 10).filter((p) => Math.abs(p - 1) > 1e-9)
      .map((p) => ({ p, major: Math.abs((p * 10) % 5) < 1e-9 }));
  const pinY = CY - outer - (mini ? 8 : 13);
  const pinW = mini ? 4.5 : 6;
  const len = fraction ? (Math.PI * R * fraction).toFixed(1) : 0;
  const pinLabel = direction === "rate_lower" ? "เพดาน" : direction.startsWith("rate") ? "เป้า" : "100%";

  let ghost = null;
  if (prevOk) {
    const f = Math.min(1, Math.max(0, prev / GAUGE_MAX)), a = Math.PI * (1 - f), r = zr - 9;
    const [x, y] = pt(f, r), ux = Math.cos(a), uy = -Math.sin(a), px = -uy, py = ux;
    const tip = [x + ux * 5, y + uy * 5], b1 = [x - ux * 3 + px * 4.5, y - uy * 3 + py * 4.5], b2 = [x - ux * 3 - px * 4.5, y - uy * 3 - py * 4.5];
    ghost = <path className="pg-ghost" d={`M${tip}L${b1}L${b2}Z`}><title>{`เดือนก่อน ณ วันเดียวกัน ${f2(prev * 100)}%`}</title></path>;
  }

  return <div className={`pg ${tone} ${mini ? "pg--mini" : ""}`}>
    <svg viewBox={`0 ${G.top} ${G.W} ${G.H}`} width={width} role="img"
      aria-label={`${title} ${text}${caption ? ` ${caption}` : ""} — ${label}${reason ? ` (${reason})` : ""}${prevOk ? ` · เดือนก่อน ${f2(prev * 100)}%` : ""}`}>
      <path className="pg-track" d={arc(0, 1, R)} strokeWidth={SW} fill="none" />
      {gaugeZones(direction).map(([a, b, z]) => (
        <path key={z} className={`pg-zone pg-zone--${z}`} data-zone={z} d={arc(a / GAUGE_MAX + gap, b / GAUGE_MAX - gap, zr)} strokeWidth={zw} fill="none" />
      ))}
      {ticks.map(({ p, major }) => radial(p / GAUGE_MAX, outer + (mini ? 2 : 3), outer + (mini ? 6 : major ? 10 : 6),
        `pg-tick ${major ? "major" : "minor"}`, major ? (mini ? 1.25 : 1.5) : 1, p))}
      {!mini && <>
        {[[0.25, "50%"], [0.75, "150%"]].map(([f, t]) => { const [x, y] = pt(f, outer + 22); return <text key={t} className="pg-end" x={x} y={y + 4} textAnchor="middle">{t}</text>; })}
        <text className="pg-end" x={CX - R} y={CY + 20} textAnchor="middle">0%</text>
        <text className="pg-end" x={CX + R} y={CY + 20} textAnchor="middle">200%</text>
      </>}
      {fraction != null && fraction > 0 && (
        <path className="pg-val" style={{ "--len": len }} d={arc(0, fraction, R)} strokeWidth={SW} fill="none" strokeLinecap="butt" />
      )}
      {radial(0.5, inner - 2, outer + (mini ? 7 : 12), "pg-plan", mini ? 2 : 2.5)}
      <path className="pg-pin" d={`M${CX - pinW} ${pinY - (mini ? 5 : 7)}h${pinW * 2}l-${pinW} ${mini ? 6 : 8}z`} />
      {/* หมุดเป็นขีดสเกล ไม่ใช่คำสถานะ — "ตามแผน" บนหัวคู่กับ "ช้ากว่าแผน" ใต้ตัวเลขอ่านขัดกัน (ชุด C ข้อ 13) */}
      {!mini && <text className="pg-pin-label" x={CX} y={pinY - 11} textAnchor="middle">{pinLabel}</text>}
      {ghost}
      <g className="pg-val-grp">
        {fraction != null && radial(fraction, inner - 3, outer + 3, "pg-cursor", mini ? 2 : 2.5)}
        {over && (() => { const [x, y] = pt(1, R); return <text className="pg-over" x={x + SW} y={y + 4}>»</text>; })()}
        {showValue && <text className="pg-value" x={CX} y={CY - (mini ? 4 : 16)} textAnchor="middle">{text}</text>}
        {!mini && caption && <text className="pg-caption" x={CX} y={CY + 2} textAnchor="middle">{caption}</text>}
      </g>
    </svg>
    {showState && <div className="pg-state">{sideLabel ? <><span className="pg-side">{sideLabel}</span> {label}</> : label}</div>}
    {reason && <div className="pg-reason">{reason}</div>}
  </div>;
}
