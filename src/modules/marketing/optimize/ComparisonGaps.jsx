import { Fragment } from "react";
import { CalendarClock, ChevronRight, CircleHelp, Settings2, TriangleAlert } from "lucide-react";
import { UnitText } from "../../../foundation/design/UnitText.jsx";
import { BrandMark } from "../ads/BrandMark.jsx";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { dayText } from "../campaigns/campaignInsights.js";
import { dateSpans } from "./queueGuidance.js";

const sections = [
  ["ending", "จบก่อนข้อมูลครบ", TriangleAlert],
  ["wait", "รอรายงาน", CalendarClock],
  ["check", "ต้องตรวจสอบ", CircleHelp],
];

export function ReadyDate({ forecast }) {
  if (forecast.kind === "ending") {
    return (
      <span className="ox-ready ox-warn">
        <strong>{forecast.bySets ? "ชุดโฆษณาจบ" : "จบ"} {dayText(forecast.end)} · ขาด {forecast.shortfall} วัน</strong>
        <span>ต้องมีข้อมูลถึง {dayText(forecast.neededThrough)}</span>
      </span>
    );
  }
  if (forecast.kind === "wait") {
    return (
      <span className="ox-ready">
        <strong>อีก {forecast.wait} วัน</strong>
        <span>คาดว่าเทียบได้ {dayText(forecast.ready)}</span>
      </span>
    );
  }
  return (
    <span className="ox-ready">
      <strong>ยังประเมินไม่ได้</strong>
      <span><UnitText>{forecast.note}</UnitText></span>
    </span>
  );
}

// Keep the date and pipe-delimited parts of campaign names together on phones.
export function CampaignName({ name }) {
  const parts = name.split(" | ");
  if (parts.length < 2) return <UnitText>{name}</UnitText>;
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      <span className="ox-name-part">{part}{i < parts.length - 1 && " |"}</span>
    </Fragment>
  ));
}

function GapRow({ entry, brands, open, onOpen }) {
  const { node, gap, forecast, job } = entry;
  const absent = [...new Set([...gap.prev.missing, ...gap.now.missing])].sort();
  const missing = dateSpans(absent.filter(day => !gap.start || day >= gap.start));
  const beforeStart = absent.filter(day => gap.start && day < gap.start);
  const label = job ? "ดูผล" : "ดูการตั้งค่า";
  return (
    <li>
      <button type="button" className="ox-gap-row" onClick={() => job ? open(job) : onOpen(node)}>
        <span className="ox-gap-name">
          <span>
            <span aria-hidden><BrandMark brand={brands.get(node.brandId)} size={17} /></span>
            {node.brand}
            <span aria-hidden><PlatformIcon channel={node.platform} size={15} /></span>
            {node.platform}
            {node.accountLabel && <span>{node.accountLabel}</span>}
          </span>
          <strong><CampaignName name={node.name} /></strong>
        </span>
        <span className="ox-gap-days">
          <span><UnitText>{forecast.reason}</UnitText></span>
          <span className="ox-gap-missing">
            {forecast.run != null && <b>{forecast.run}/{forecast.required} วันติดกัน</b>}
            {beforeStart.length > 0 && <span>{dateSpans(beforeStart).join(", ")} ก่อนเริ่ม</span>}
            {missing.length > 0 && <span>ขาด {missing.map((date, i) =>
              <span className="ui-unit" key={date}>{i ? ", " : ""}{date}</span>)}</span>}
          </span>
        </span>
        <ReadyDate forecast={forecast} />
        <span className="ox-gap-action">
          {label}
          {job ? <ChevronRight aria-hidden size={16} /> : <Settings2 aria-hidden size={16} />}
        </span>
      </button>
    </li>
  );
}

export function ComparisonGaps({ report, days, brands, open, onOpen }) {
  const { groups } = report;
  return (
    <section className="ox-gaps" aria-label="แคมเปญที่ยังเทียบไม่ได้">
      {(groups.ending.length > 0 || groups.wait.length > 0) && (
        <p>
          <span>ช่วงละ {days} วัน ใช้รายงาน {2 * days} วันติดกัน</span>
          <span>วันที่คาดไว้ขึ้นกับการซิงก์รายงานครบทุกวัน</span>
        </p>
      )}
      {sections.map(([kind, title, Icon]) => groups[kind].length > 0 && (
        <section key={kind} aria-label={title} className={"ox-gap-group ox-gap-" + kind}>
          <h3><Icon size={17} aria-hidden />{title} <span>{groups[kind].length}</span></h3>
          <ul>
            {groups[kind].map(entry =>
              <GapRow key={entry.node.id} entry={entry} brands={brands} open={open} onOpen={onOpen} />)}
          </ul>
        </section>
      ))}
    </section>
  );
}
