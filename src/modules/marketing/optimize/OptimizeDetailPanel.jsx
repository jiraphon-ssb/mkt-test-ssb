import { useState } from "react";
import { ArrowLeft, ChevronRight, Copy, FlaskConical } from "lucide-react";
import { cash, channels, delta, groups, num, percent } from "./optimizeAnalysis.js";
import { dayOf } from "./optimizeFormat.js";
import { Economics, Evidence } from "./OptimizeEvidence.jsx";
import { StartTest } from "./OptimizeTests.jsx";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";

function Diagnosis({ r, w }) {
  const money = (n) => cash(n, r.currency);
  const lines = [
    ["spend", "ค่าแอด", money],
    ["results", r.unit || "ผลไม่ระบุชนิด", num],
    ["cost", "ต้นทุนต่อผล", money],
    ["impressions", "การแสดงผล", num],
    ["cpm", "ต้นทุนพันครั้ง", money],
    ["clicks", "คลิก", num],
    ["ctr", "อัตราคลิก", (n) => n == null ? "—" : num(n) + "%"],
    ["cpc", "ต้นทุนต่อคลิก", money],
    ["per100", "ผลต่อ 100 คลิก", num],
  ];
  return (
    <div className="ox-body">
      <div className="ox-callout">
        <h3>{r.title}</h3>
        <p>{r.action}</p>
      </div>
      <table aria-label="เปรียบเทียบสองช่วง">
        <thead>
          <tr>
            <th>ตัวชี้วัด</th>
            <th>ล่าสุด · {r.now.count}/{w.days} วัน</th>
            <th>ก่อน · {r.prev.count}/{w.days} วัน</th>
            <th>ต่างกัน</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(([k, label, format]) => (
            <tr key={k} className={k === "cost" ? "ox-focus" : ""}>
              <td>{label}</td>
              <td>{format(r.now[k])}</td>
              <td>{format(r.prev[k])}</td>
              <td>{r.comparable ? percent(delta(r.now[k], r.prev[k])) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {!r.comparable && "เทียบไม่ได้ แสดงยอดเฉพาะวันที่มีข้อมูล · "}“—” หมายถึงข้อมูลไม่พอหรือหารไม่ได้ ผลต่อ 100 คลิกเป็นสัดส่วนรวม
        อาจรวมผลหลังการเห็นโฆษณา
      </p>
      <details>
        <summary>อ่านเกณฑ์และที่มาของตัวเลข</summary>
        <p>เทียบแคมเปญเดียวกัน บัญชี {r.accountId || "ตัวอย่าง"} · รหัส {r.id} · {r.currency}</p>
        <p>
          ตรวจเมื่อจ่ายแล้วได้ศูนย์ผล หรือเมื่อมีอย่างน้อย 10 ผลทั้งสองช่วงและต้นทุนต่อผลสูงขึ้นตั้งแต่ 20% ถ้าลดตั้งแต่ 20%
          และจำนวนผลไม่ลดจึงเสนอให้ทดลอง ดูการเปลี่ยนแปลงของอัตราคลิก ต้นทุนคลิก และผลต่อ 100 คลิกที่ 15% เพื่อเลือกจุดตรวจ
        </p>
        <p>เกณฑ์นี้ใช้จัดคิว ยังสรุปสาเหตุหรือความมีนัยสำคัญไม่ได้ ผลย้อนหลังอาจปรับตามช่วงนับของแต่ละระบบ</p>
      </details>
    </div>
  );
}

export function DetailPanel({ r, w, ads, report, loading, rows, save, exists, onBack, history }) {
  const [step, setStep] = useState(0), [copied, setCopied] = useState("");
  const brief = [
    [...(ads.source === "mock" ? ["ข้อมูลจำลอง"] : []), r.brand, channels[r.provider], r.name].join(" · "),
    w.start + " – " + w.end,
    r.title,
    `ค่าแอด ${cash(r.now.spend, r.currency)} · ${num(r.now.results)} ${r.unit || "ผลไม่ระบุชนิด"} · ${
      cash(r.now.cost, r.currency)
    }/ผล · มีข้อมูล ${r.now.count}/${w.days} วัน`,
    r.change != null ? `เทียบช่วงก่อน ${percent(r.change)}` : "ยังเทียบต้นทุนต่อผลไม่ได้",
    r.action,
    "ผลที่แพลตฟอร์มนับ ยังไม่ยืนยันยอดขาย",
  ].join("\n");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(brief);
      setCopied("คัดลอกแล้ว");
    } catch {
      setCopied("คัดลอกเอง");
    }
  };
  return (
    <article className={"ox-detail ox-" + r.group}>
      {onBack && (
        <button className="ox-back" onClick={onBack}>
          <ArrowLeft size={15} /> กลับรายการ · {dayOf(w.start)} – {dayOf(w.end)}
        </button>
      )}
      <div className="ox-identity">
        <div className="ox-flex">
          <PlatformIcon channel={channels[r.provider]} size={17} />
          {r.brand} · {channels[r.provider]}
          <span className="ox-badge">{groups[r.group]}</span>
        </div>
        <h2>{r.name}</h2>
        <p>
          {r.provider === "openai" && r.event === "conversions"
            ? "รวม Lead กด LINE และกดโทร"
            : r.provider === "google"
            ? "Conversion ตามที่ Google Ads นับ"
            : r.unit === "เริ่มแชท"
            ? "เริ่มสนทนาตามนิยาม Meta"
            : r.unit} · ยังไม่ยืนยันยอดขาย
        </p>
      </div>
      <div className="ox-steps">
        {["วิเคราะห์", "ตรวจเส้นทาง", "คุ้มทุน"].map((label, i) => (
          <button
            key={i}
            aria-pressed={step === i}
            onClick={() => setStep(i)}
          >
            <span>{i + 1}</span>
            {label}
          </button>
        ))}
      </div>
      {step === 0 && <Diagnosis r={r} w={w} />}
      {step === 1 && <Evidence r={r} w={w} report={report} loading={loading} />}
      {step === 2 && <Economics r={r} w={w} sales={ads.sales} failed={ads.pilot?.salesFailed} rows={rows} />}
      {step === 3 && <StartTest r={r} w={w} save={save} />}
      {copied === "คัดลอกเอง" && <textarea aria-label="สรุป" readOnly onFocus={(e) => e.target.select()} value={brief} />}
      <footer>
        <button onClick={copy}>
          <Copy size={15} />
          {copied || "คัดลอกสรุป"}
        </button>
        {step < 2 && (
          <button className="ox-primary" onClick={() => setStep(step + 1)}>
            {step ? "ดูจุดคุ้มทุน" : "ตรวจเส้นทาง"}
            <ChevronRight size={15} />
          </button>
        )}
        {step !== 3 &&
          (exists ? <button onClick={history}>ดูการทดลองวันนี้</button> : r.complete && r.group !== "off" && (
            <button
              className={step === 2 ? "ox-primary" : ""}
              onClick={() => setStep(3)}
            >
              <FlaskConical size={15} />เริ่มทดลอง
            </button>
          ))}
      </footer>
      {step === 0 && <small>ล่าสุด {dayOf(w.start)} – {dayOf(w.end)} · ก่อน {dayOf(w.before)} – {dayOf(w.until)}</small>}
    </article>
  );
}
