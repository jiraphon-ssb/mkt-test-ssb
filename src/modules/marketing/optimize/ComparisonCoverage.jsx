import { useState } from "react";
import { Check, ChevronDown, ChevronUp, TriangleAlert } from "lucide-react";
import { Button } from "../../../foundation/design/controls.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import { spanText } from "../campaigns/campaignInsights.js";
import { adjacentPair, dateSpans } from "./queueGuidance.js";
import { ReadyDate } from "./ComparisonGaps.jsx";

const labels = { prev: "ขาดเฉพาะช่วงก่อน", now: "ขาดเฉพาะช่วงล่าสุด", both: "ขาดทั้งสองช่วง", other: "ต้องตรวจข้อมูล" };

export function ComparisonSummary({ list, active, toggle, report }) {
  const counts = { prev: 0, now: 0, both: 0, other: 0 };
  for (const r of list) if (r.gap) counts[r.gap.kind]++;
  const ready = report?.ready ?? list.filter(r => r.comparable).length;
  const missing = report?.missing ?? list.length - ready;
  const ending = report?.groups.ending.length ?? 0;
  return (
    <div className="ox-coverage-summary">
      <strong>เทียบเต็มช่วง {ready}/{report?.total ?? list.length} แคมเปญ{report?.activeOnly ? "ที่เปิดอยู่" : ""}</strong>
      {(missing > 0 || active) && (
        <button className="cw-link ox-gap-toggle" aria-expanded={active} onClick={toggle}>
          {active ? "กลับไปดูทั้งหมด" : "ดู " + missing + " ที่ยังเทียบไม่ได้"}
          {active ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
        </button>
      )}
      {ending > 0 && !active && <button className="ox-limit" onClick={toggle}>
        <TriangleAlert size={15} aria-hidden />จบก่อนข้อมูลครบ {ending}
      </button>}
      {active && !report && <div>{Object.entries(counts).filter(([, n]) => n > 0).map(([key, n]) => (
        <span key={key}>{labels[key]} <b>{n}</b></span>
      ))}</div>}
    </div>
  );
}

function PendingCampaigns({ plan }) {
  const { waiting, blocked, unknown } = plan;
  const issues = [
    ...waiting,
    ...blocked.map(node => ({ node, reason: "ต้องตรวจข้อมูลต้นทาง" })),
    ...unknown.map(node => ({ node, reason: "ยังไม่ทราบสถานะเปิดปิด" })),
  ];
  if (!issues.length) return null;
  return (
    <details className="ox-pending">
      <summary>
        {waiting.length > 0 && <span>รอข้อมูล {waiting.length}</span>}
        {blocked.length > 0 && <span>ต้องตรวจข้อมูล {blocked.length}</span>}
        {unknown.length > 0 && <span>ไม่นับกลุ่มที่ไม่ทราบสถานะ {unknown.length}</span>}
      </summary>
      <ul>
        {issues.map(({ node, reason }) => (
          <li key={node.id}>
            <span>{[node.brand, node.platform, node.accountLabel, node.name].filter(Boolean).join(" · ")}</span>
            <strong>{reason}</strong>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ActiveWindow({ plan, applied, onApply, showPending, end }) {
  const { total, count, blocked, options, selected } = plan;
  if (!total) return <p className="cw-caption">ยังยืนยันสถานะเปิดปิดไม่ได้ จึงยังเลือกช่วงร่วมไม่ได้</p>;
  return (
    <section className="ox-common" aria-label="ช่วงเปรียบเทียบแคมเปญที่เปิดอยู่">
      {!applied && <strong className="ox-open-count">เปิดอยู่ {total} แคมเปญ</strong>}
      <div className="ox-presets" role="group" aria-label="เลือกช่วงเทียบ">
        {options.map(option => {
          const { key, label, pair } = option;
          const pressed = applied && key === selected;
          const reason = key !== "coverage" ? "เกินช่วงข้อมูลย้อนหลัง" : blocked.length
            ? "ตรวจข้อมูลต้นทางก่อนเลือกช่วงร่วม" : !count ? "รอข้อมูลอย่างน้อย 2 วัน" : "ยังไม่มีช่วงที่ข้อมูลครบตรงกัน";
          return (
            <Button key={key} className="ox-preset" aria-pressed={pressed} disabled={!pair}
              title={pair ? spanText(pair.from, pair.to) + " เทียบ " + spanText(pair.before, pair.until) : reason}
              onClick={() => { if (!pressed) onApply(option); }}>
              <span className="ox-preset-heading">
                <span>{label}</span>
                {pair && <span className="ox-length">ช่วงละ {pair.days} วัน</span>}
              </span>
              {pair && <span className="ox-preset-count">
                {pressed && <Check size={16} aria-hidden="true" />}
                <strong>{option.count}</strong> แคมเปญ
              </span>}
              <span className={"ox-window-dates" + (pair?.to === end ? " ox-preset-dates" : "")}>
                {pair ? <>
                  <span>{spanText(pair.from, pair.to)}</span>
                  <span>เทียบ {spanText(pair.before, pair.until)}</span>
                </> : reason}
              </span>
            </Button>
          );
        })}
      </div>
      {showPending && <PendingCampaigns plan={plan} />}
    </section>
  );
}

export function QueueCoverage({ gap }) {
  const { now, prev } = gap;
  return (
    <small className="ox-queue-coverage">
      {gap.kind === "other" ? "มีรายงานครบวัน · ยังเทียบผลไม่ได้" : <>
        <span className={now.missing.length ? "ox-warn" : ""}>ล่าสุด {now.count}/{now.days} วัน</span>
        <span className={prev.missing.length ? "ox-warn" : ""}>ก่อน {prev.count}/{prev.days} วัน</span>
      </>}
    </small>
  );
}

function RecordedDays({ label, period }) {
  const { count, days, start, end, missing } = period;
  return (
    <div>
      <div className="ox-recorded">
        <span>{label} · {spanText(start, end)}</span>
        <b className={missing.length ? "ox-warn" : "ox-good"}>{count}/{days} วัน</b>
      </div>
      {missing.length > 0 && <div className="ox-missing">ขาด {dateSpans(missing).map((span, i) => (
        <span key={span}>{i > 0 && ", "}{span}</span>
      ))}</div>}
    </div>
  );
}

function WindowPicker({ pair, apply }) {
  const [days, setDays] = useState(pair.days);
  const chosen = adjacentPair(pair.to, days);
  return (
    <div className="ox-window">
      <div>
        <strong>ช่วงที่มีข้อมูลครบ</strong>
        <div className="ox-window-dates">
          <span>{spanText(chosen.from, chosen.to)}</span>
          <span>เทียบ {spanText(chosen.before, chosen.until)}</span>
        </div>
      </div>
      <div className="ox-window-controls">
        {pair.days > 1 && <Dropdown
          ariaLabel="จำนวนวันต่อช่วง"
          value={days}
          onChange={setDays}
          options={Array.from({ length: pair.days }, (_, i) => [pair.days - i, "ช่วงละ " + (pair.days - i) + " วัน"])}
        />}
        <Button variant="primary" className="cw-btn" onClick={() => apply(chosen)}>
          {pair.days > 1 ? "เทียบช่วงนี้" : "เทียบช่วงละ 1 วัน"}
        </Button>
      </div>
    </div>
  );
}

export function ComparisonCoverage({ row, changeScope }) {
  const gap = row.gap;
  if (!gap) return null;
  const { now, prev, reasons, pair } = gap;
  return (
    <section className="ox-coverage" aria-label="ความครบของข้อมูลเปรียบเทียบ">
      <div className="ox-periods">
        <RecordedDays label="ล่าสุด" period={now} />
        <RecordedDays label="ช่วงก่อน" period={prev} />
      </div>
      {reasons.filter(reason => reason !== row.title).map(reason => <p key={reason}>{reason}</p>)}
      {gap.kind !== "other" && <small>วันที่ขาดไม่นับเป็นศูนย์</small>}
      {gap.forecast && <ReadyDate forecast={gap.forecast} />}
      {pair && changeScope && <WindowPicker
        key={[pair.to, pair.days].join("/")}
        pair={pair}
        apply={({ from, to }) => changeScope({ period: "custom", compare: "previous", from, to, span: "" }, row.node.id)}
      />}
    </section>
  );
}
