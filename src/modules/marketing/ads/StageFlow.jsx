import { Fragment } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Minus } from "lucide-react";
import { fmtInt, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { stageRate } from "./stageRates.js";
import "./stageFlow.css";

const stepName = item => item.key === "inquiries" ? "คนทัก" : item.label;

function Transition({ from, to, worstKey, previousLabel }) {
  const { current, previous, points, lowBase, comparisonIssue, matched } = stageRate(from, to);
  const lowest = !matched && current != null && !lowBase && to.key === worstKey;
  const counts = matched && `${fmtInt(matched.leads)} / ${fmtInt(matched.inquiries)}`;
  const direction = points === 0 ? "เท่าเดิม" : points > 0 ? "เพิ่มขึ้น" : "ลดลง";
  const amount = Math.abs(points) < 0.01 ? "<0.01" : fmtNum(Math.abs(points), 2);
  const movement = points == null ? comparisonIssue : points === 0 ? direction : `${amount} จุด`;
  const Icon = points === 0 ? Minus : points > 0 ? ArrowUp : ArrowDown;
  const tone = !points || lowBase ? "" : points > 0 ? "sf-up" : "sf-down";
  // กดลูกค้าใหม่/เก่า: ตัวหารยังเป็นคนทักทุกกลุ่ม ต้องบอกทุกครั้งที่มีตัวเลข
  const base = from.allSegments && current != null ? "จากคนทักทุกกลุ่ม" : null;
  const tag = lowBase ? "ฐานน้อย" : lowest ? "คอขวด" : null;
  const description = [
    `${stepName(from)} → ${stepName(to)}`, base, current != null && fmtPct(current), counts,
    previous != null && `${previousLabel} ${fmtPct(previous)}`,
    points ? `${direction} ${amount} จุดเปอร์เซ็นต์` : movement, tag,
  ].filter(Boolean).join(" · ");

  return <div className={`sf-between${lowest ? " is-leak" : ""}`} role="group" aria-label={description}>
    <div className={`sf-link${matched ? " sf-matched" : ""}`} aria-hidden="true">
      <span className="sf-route">{stepName(from)}<ArrowRight size={14}/>{stepName(to)}</span>
      <span className="sf-rate">{fmtPct(current)}</span>
      <span className="sf-caption">
        {counts && <span className="sf-prior">{counts}</span>}
        {previous != null && <span className="sf-prior">เดิม {fmtPct(previous)}</span>}
        {base && <span className="sf-tag sf-base">{base}</span>}
        {tag && <span className="sf-tag">{tag}</span>}
      </span>
      <span className={`sf-change ${tone}`}>{points != null && <Icon size={14} strokeWidth={2.4}/>}{movement}</span>
    </div>
  </div>;
}

export function StageFlow({ items, cards, worstKey, previousLabel }) {
  if (!items.length) return null;
  return <div className="sf-path" style={{ "--links": items.length - 1 }} data-count={items.length}>
    {items.map((to, index) => <Fragment key={to.key}>
      {index > 0 && <Transition from={items[index - 1]} to={to} worstKey={worstKey} previousLabel={previousLabel}/>}
      {cards[index]}
    </Fragment>)}
  </div>;
}
