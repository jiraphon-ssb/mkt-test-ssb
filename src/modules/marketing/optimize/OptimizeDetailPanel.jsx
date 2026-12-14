import { Link } from "react-router-dom";
import { dayOf } from "./optimizeFormat.js";
import { useState } from "react";
import { ChevronRight, Copy, Search } from "lucide-react";
import { cash, channels, delta, groups, num, percent } from "./optimizeAnalysis.js";
import { CampaignTrend } from "./CampaignTrend.jsx";
import { Economics, Evidence } from "./OptimizeEvidence.jsx";

function Decision({ r, w }) {
  const item = r.intervention;
  const field = item?.changes.find((c) => c.key !== "name");
  const query = new URLSearchParams({ period: w.period, brand: r.brandId, channel: channels[r.provider] });
  if (w.period === "custom") {
    query.set("from", w.from);
    query.set("to", w.to);
  }
  return (
    <div className={"cw-callout" + (r.group === "check" ? " cw-review-callout" : "")}>
      {r.group === "check" && (
        <span className="cw-signal">
          <Search size={17} aria-hidden="true" />
        </span>
      )}
      <div>
        {field && (
          <small className="ox-observed">
            ตรวจพบ {dayOf(item.day)} · {field.label}
            {item.changes.length > 1 && " และอีก " + (item.changes.length - 1) + " จุด"}{" "}
            <Link
              to={"/mkt/campaigns?" + query}
              state={{
                observation: {
                  account: item.account,
                  campaign: item.campaign,
                  at: item.at,
                },
              }}
            >
              ดูประวัติ
            </Link>
          </small>
        )}
        <strong>{r.title}</strong>
        <small>{r.action}</small>
        {item && !r.blocked && r.group !== "waiting" && (
          <small>เทียบแคมเปญ 7 วันก่อนและหลัง เว้นวันที่ตรวจพบ ผลต่างยังยืนยันสาเหตุไม่ได้</small>
        )}
      </div>
    </div>
  );
}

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
      <Decision r={r} w={w} />
      <CampaignTrend r={r} w={w} />
      <details className="ox-breakdown">
        <summary>เทียบตัวเลขทั้ง 9 รายการ</summary>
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
      </details>
      <details>
        <summary>อ่านเกณฑ์และที่มาของตัวเลข</summary>
        <p>เทียบแคมเปญเดียวกัน บัญชี {r.accountId || "ตัวอย่าง"} · รหัส {r.id} · {r.currency}</p>
        <p>
          ตรวจเมื่อจ่ายแล้วได้ศูนย์ผล หรือเมื่อมีอย่างน้อย 10 ผลทั้งสองช่วงและต้นทุนต่อผลสูงขึ้นตั้งแต่ 20% ถ้าลดตั้งแต่ 20% และจำนวนผลไม่ลดจึงเสนอให้ทดลอง
          ดูการเปลี่ยนแปลงของอัตราคลิก ต้นทุนคลิก และผลต่อ 100 คลิกที่ 15% เพื่อเลือกจุดตรวจ
        </p>
        <p>เกณฑ์นี้ใช้จัดคิว ยังสรุปสาเหตุหรือความมีนัยสำคัญไม่ได้ ผลย้อนหลังอาจปรับตามช่วงนับของแต่ละระบบ</p>
      </details>
    </div>
  );
}

export function DetailPanel({ r, narrow, w, ads, report, loading, rows }) {
  const [step, setStep] = useState(0), [copied, setCopied] = useState("");
  const brief = [
    [...(ads.source === "mock" ? ["ข้อมูลจำลอง"] : []), r.brand, channels[r.provider], r.name].join(" · "),
    w.start + " – " + w.end,
    ...(r.intervention ? ["ตรวจพบการปรับ " + r.intervention.day + " · วัด 7 วันก่อนและหลัง เว้นวันที่ตรวจพบ"] : []),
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
  if (r.noDelivery) {
    return (
      <div className="ox-detail ox-body">
        <div className="ox-identity">
          {narrow && <small>{r.brand} · {channels[r.provider]}</small>}
          <h2>{r.name}</h2>
        </div>
        <Decision r={r} w={w} />
        <p>ยังไม่มีผลรายวันของแคมเปญนี้ในช่วงที่เลือก</p>
      </div>
    );
  }
  return (
    <div className={"ox-detail ox-" + r.group}>
      <div className="ox-identity" aria-live="polite">
        {narrow && <small>{r.brand} · {channels[r.provider]}</small>}
        <div className="cw-row">
          <h2>{r.name}</h2>
          <span className="ox-badge">{groups[r.group]}</span>
        </div>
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
      <div className="cw-tabs">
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
      {copied === "คัดลอกเอง" && <textarea aria-label="สรุป" readOnly onFocus={(e) => e.target.select()} value={brief} />}
      <footer className="cw-row">
        <button onClick={copy} className="cw-link ox-copy">
          <Copy size={15} />
          {copied || "คัดลอกสรุป"}
        </button>
        {step < 2 && (
          <button className="cw-btn primary" onClick={() => setStep(step + 1)}>
            {step ? "ดูจุดคุ้มทุน" : r.provider === "google" ? "ดูคำหลักและเว็บไซต์" : "ดูชิ้นงาน"}
            <ChevronRight size={15} />
          </button>
        )}
      </footer>
    </div>
  );
}
