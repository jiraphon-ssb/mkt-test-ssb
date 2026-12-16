import { compactLayout } from "../../../foundation/design/compact.js";
import { useMediaQuery } from "../ui/useMediaQuery.js";
import { UnitText } from "../../../foundation/design/UnitText.jsx";
import { Button } from "../../../foundation/design/controls.jsx";
import { changeText, LEVELS, lowVolumeSignal, metricText, SIGNALS, signedPct } from "../campaigns/campaignInsights.js";
import { dayOf } from "./optimizeFormat.js";
import { isIntervention } from "./changeTracking.js";
import { useState } from "react";
import { Check, ChevronRight, Copy, Search } from "lucide-react";
import { cash, channels, delta, groups, num, percent } from "./optimizeAnalysis.js";
import { firstCreative } from "./queueGuidance.js";
import { ComparisonCoverage } from "./ComparisonCoverage.jsx";
import { CampaignName } from "./ComparisonGaps.jsx";
import { CampaignOutcomes } from "./CampaignOutcomes.jsx";
import { CampaignTrend } from "./CampaignTrend.jsx";
import { Economics, Evidence } from "./OptimizeEvidence.jsx";

export function QueueBadge({ row }) {
  return row.done
    ? <span className="ox-badge ox-reviewed"><Check size={13} aria-hidden="true"/>ตรวจแล้ว</span>
    : <span className="ox-badge">{groups[row.group]}</span>;
}

function Decision({ r, go }) {
  const compact = useMediaQuery(compactLayout);
  const item = r.intervention;
  const edits = item?.changes.filter(isIntervention);
  const field = edits?.[0];
  const explainDays = r.gap && r.gap.kind !== "other" && r.group === "limited" &&
    !r.sourceIssue && !r.mixed && !r.previousEventIssue && !r.intervention && !r.stale;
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
            {item.manual ? "ทีมปรับ" : "ตรวจพบ"} {dayOf(item.day)} · {field.label}
            {edits.length > 1 && " และอีก " + (edits.length - 1) + " จุด"}{" "}
            <button
              className="cw-link"
              onClick={() =>
                go("history", {
                  detail: true,
                  days: 7,
                  observation: {
                    account: item.account,
                    campaign: item.campaign,
                    at: item.at,
                  },
                })}
            >
              ดูประวัติ
            </button>
          </small>
        )}
        <strong className="ui-balance">{compact ? <UnitText>{r.title}</UnitText> : r.title}</strong>
        {!explainDays && <small>{r.action}</small>}
        {item && !r.blocked && r.group !== "waiting" && (
          <small>เทียบก่อน–หลัง 7 วัน เว้นวันที่ตรวจพบ · ผลต่างยังยืนยันสาเหตุไม่ได้</small>
        )}
      </div>
    </div>
  );
}

function TeamSignals({ r, onOpen }) {
  if (!r.signals.length) return null;
  return (
    <details className="cd-signals" open>
      <summary>เข้าเกณฑ์ทีม 1 แคมเปญ · {r.signals.length} สัญญาณ</summary>
      {r.signals.map(({ node, hits, before, now, pct, diff }) => (
        <section key={node.id}>
          <button className="cw-link" onClick={() => onOpen(node)}>{LEVELS[node.kind]} · {node.name}</button>
          {hits.map((k) => (
            <div key={k}>
              {SIGNALS[k]} · {metricText(k, before[k], before.currency)} → {metricText(k, now[k], now.currency)}{" "}
              ({changeText(k, diff[k], now.currency)} · {signedPct(pct[k])})
            </div>
          ))}
          {lowVolumeSignal({ hits, now, before }) && (
            <small>ฐานต่ำกว่า 10 ผลในบางช่วง ยังสรุปแนวโน้มไม่ได้</small>
          )}
        </section>
      ))}
    </details>
  );
}

function CheckNext({ r, onOpen, changeScope }) {
  if (r.gap) return <ComparisonCoverage row={r} changeScope={changeScope} />;
  const ad = firstCreative(r);
  if (!ad) return null;
  return <div className="ox-check-next">
    <span>เริ่มตรวจชิ้นงานที่เข้าเกณฑ์ · {num(ad.before.leads)} → {num(ad.now.leads)} {r.unit}</span>
    <button className="cw-link" onClick={() => onOpen(ad.node)}>{ad.node.name}</button>
  </div>;
}

function Diagnosis({ r, w, go, onOpen, changeScope }) {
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
      <Decision r={r} go={go} />
      <CheckNext {...{ r, onOpen, changeScope }} />
      <CampaignTrend r={r} w={w} />
      <TeamSignals r={r} onOpen={onOpen} />
      {r.node && (
        <div className="cw-links cd-links">
          <button className="cw-link" onClick={() => go("breakdown", { item: r.node.id, metric: "leads" })}>
            แยกผลต่างทั้งแคมเปญ
          </button>
          <button className="cw-link" onClick={() => onOpen(r.node)}>ดูการตั้งค่า</button>
          {!r.intervention && (
            <button className="cw-link" onClick={() => go("history", { item: r.node.id })}>ประวัติแคมเปญ</button>
          )}
        </div>
      )}
      <details className="ox-breakdown">
        <summary>เทียบตัวเลขทั้ง 9 รายการ</summary>
        <table aria-label="เปรียบเทียบสองช่วง">
          <thead>
            <tr>
              <th>ตัวชี้วัด</th>
              <th>ล่าสุด · {r.now.count}/{w.days} วัน</th>
              <th>ก่อน · {r.prev.count}/{w.previousDays ?? w.days} วัน</th>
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
          {!r.comparable && "เทียบไม่ได้ แสดงยอดเฉพาะวันที่มีข้อมูล · "}— ข้อมูลไม่พอหรือหารไม่ได้ · ผลต่อ 100 คลิกอาจรวมผลหลังเห็นโฆษณา
        </p>
      </details>
      <details>
        <summary>เกณฑ์และที่มาของตัวเลข</summary>
        <p>{r.brand} · {channels[r.provider]} · {r.currency}</p>
        <p>
          ตรวจเมื่อจ่ายแล้วได้ศูนย์ผล หรือเมื่อมีอย่างน้อย 10 ผลทั้งสองช่วงและต้นทุนต่อผลสูงขึ้นตั้งแต่ 20% ถ้าลดตั้งแต่ 20% และจำนวนผลไม่ลดจึงเสนอให้ทดลอง
          ดูการเปลี่ยนแปลงของอัตราคลิก ต้นทุนคลิก และผลต่อ 100 คลิกที่ 15% เพื่อเลือกจุดตรวจ
        </p>
        <p>เกณฑ์จัดคิวไม่ยืนยันสาเหตุหรือนัยสำคัญ ผลย้อนหลังอาจเปลี่ยนตามช่วงนับ</p>
      </details>
    </div>
  );
}

export function DetailPanel({ r, narrow, w, ads, report, loading, rows, go, onOpen, route, update, changeScope, team }) {
  const [copied, setCopied] = useState("");
  const step = ["1", "2"].includes(route.stage) ? Number(route.stage) : 0;
  const setStep = (value) => update({ stage: String(value), item: r.node?.id ?? r.key, detail: true });
  const brief = [
    [...(ads.source === "mock" ? ["ข้อมูลจำลอง"] : []), r.brand, channels[r.provider], r.node?.accountLabel, r.name].filter(Boolean).join(" · "),
    w.start + " – " + w.end,
    ...(r.intervention ? ["ตรวจพบการปรับ " + r.intervention.day + " · วัด 7 วันก่อนและหลัง เว้นวันที่ตรวจพบ"] : []),
    r.title,
    `ค่าแอด ${cash(r.now.spend, r.currency)} · ${num(r.now.results)} ${r.unit || "ผลไม่ระบุชนิด"} · ${
      cash(r.now.cost, r.currency)
    }/ผล · มีข้อมูล ${r.now.count}/${w.days} วัน`,
    r.change != null ? `เทียบช่วงก่อน ${percent(r.change)}` : "ยังเทียบต้นทุนต่อผลไม่ได้",
    ...(r.gap ? ["ช่วงก่อน " + r.gap.prev.count + "/" + r.gap.prev.days + " วัน", ...r.gap.reasons.filter(reason => reason !== r.title)] : []),
    r.action,
    "ผลที่แพลตฟอร์มนับ แยกจากยอดขายที่ทีมยืนยัน",
  ].join("\n");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(brief);
      setCopied("คัดลอกแล้ว");
    } catch {
      setCopied("คัดลอกเอง");
    }
  };
  if (r.noDelivery || r.mixed) {
    return (
      <div className="ox-detail ox-body">
        <div className="ox-identity">
          {narrow && <small>{r.brand} · {channels[r.provider]}</small>}
          {r.node?.accountLabel && <small>{r.node.accountLabel}</small>}
          <h2><CampaignName name={r.name} /></h2>
        </div>
        <Decision r={r} go={go} />
        <CheckNext {...{ r, onOpen, changeScope }} />
        {r.noDelivery && <p>ไม่มีผลรายวันในช่วงนี้</p>}
        {r.mixed && r.now.spend != null && <p>ค่าแอดช่วงล่าสุด {cash(r.now.spend, r.currency)} · แยกดูชนิดผลตามวัน</p>}
        {r.mixed && r.node && (
          <button className="cw-link" onClick={() => go("breakdown", { item: r.node.id, metric: "leads" })}>
            แยกผลต่างทั้งแคมเปญ
          </button>
        )}
        {r.mixed && <CampaignOutcomes {...{ r, w, team }} />}
        {r.node && <button className="cw-link" onClick={() => onOpen(r.node)}>ดูการตั้งค่า</button>}
      </div>
    );
  }
  return (
    <div className={"ox-detail ox-" + r.group}>
      <div className="ox-identity" aria-live="polite">
        {narrow && <small>{r.brand} · {channels[r.provider]}</small>}
        {r.node?.accountLabel && <small>{r.node.accountLabel}</small>}
        <div className="cw-row">
          <h2><CampaignName name={r.name} /></h2>
          <QueueBadge row={r}/>
        </div>
        <p>
          {r.provider === "openai" && r.event === "conversions"
            ? "รวม Lead กด LINE และกดโทร"
            : r.provider === "google"
            ? "Conversion ตามที่ Google Ads นับ"
            : r.unit === "เริ่มแชท"
            ? "เริ่มสนทนาตามนิยาม Meta"
            : r.unit || "ยังไม่ยืนยันชนิดผลลัพธ์"}<span className="ui-separator"> · </span><span className="ui-line">แยกจากยอดขาย</span>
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
      {step === 0 && <Diagnosis {...{ r, w, go, onOpen, changeScope }} />}
      {step === 1 && <Evidence r={r} w={w} report={report} loading={loading} />}
      {step === 2 && <Economics r={r} w={w} team={team} sales={ads.sales} failed={ads.pilot?.salesFailed} rows={rows} />}
      {copied === "คัดลอกเอง" && <textarea aria-label="สรุป" readOnly onFocus={(e) => e.target.select()} value={brief} />}
      <footer className="cw-row">
        <button onClick={copy} className="cw-link ox-copy">
          <Copy size={15} />
          {copied || "คัดลอกสรุป"}
        </button>
        {step < 2 && (
          <Button variant="primary" className="cw-btn" onClick={() => setStep(step + 1)}>
            {step ? "ดูจุดคุ้มทุน" : r.provider === "google" ? "ดูคำหลักและเว็บไซต์" : "ดูชิ้นงาน"}
            <ChevronRight size={15} />
          </Button>
        )}
      </footer>
    </div>
  );
}
