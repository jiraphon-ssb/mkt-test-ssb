import { useId, useMemo, useState } from "react";
import { fmtMoney } from "../dash/charts/theme.js";
import { revenueTrace } from "./revenueTrace.js";

const dateLabel = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" });
const day = point => dateLabel.format(new Date(point.date));
const read = p => [day(p), "ยอดสะสม " + fmtMoney(p.actual), "แผน " + fmtMoney(p.plan)].join(" · ");

export function RevenueTrace({ v, ads, brand, head }) {
  const gradient = useId();
  const [index, setIndex] = useState(null);
  const points = useMemo(() => revenueTrace({
    v, brand, sales: ads.source === "meta_pilot" ? ads.sales ?? [] : null,
    comparison: head.partialTarget ?? { target: head.revTarget, revenue: head.revenue },
  }), [v, ads.source, ads.sales, brand, head.partialTarget, head.revenue, head.revTarget]);
  if (!points.length) return null;
  const last = points.length - 1;
  const cursor = Math.min(index ?? last, last);
  const point = points[cursor];
  const min = Math.min(0, ...points.map(p => p.actual));
  const max = Math.max(points[last].plan, ...points.map(p => p.actual));
  const x = i => 100 * i / last;
  const y = value => 92 - 82 * (value - min) / (max - min);
  const coords = points.map((p, i) => x(i) + "," + y(p.actual)).join(" ");
  const label = head.partialTarget ? "ยอดสะสมเฉพาะแบรนด์ที่มีเป้า" : "ยอดขายสะสม";
  return <figure className="aw-trace" aria-label={label}>
    <figcaption>
      <span className="aw-actual-key">ยอดสะสม{head.partialTarget && ` ${head.partialTarget.count}/${head.partialTarget.total} แบรนด์`}</span>
      <span className="aw-plan-key">แผนรายวัน</span>
      <span>1 – {day(points[last])}</span>
    </figcaption>
    <div className="aw-plot" onPointerLeave={e => { if (e.pointerType === "mouse") setIndex(null); }}
      onPointerMove={e => {
        if (e.pointerType !== "mouse") return;
        const box = e.currentTarget.getBoundingClientRect();
        setIndex(Math.max(0, Math.min(last, Math.round((e.clientX - box.left) / box.width * last))));
      }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".19"/><stop offset="1" stopColor="currentColor" stopOpacity=".01"/>
        </linearGradient></defs>
        <path d="M0,10 H100 M0,51 H100 M0,92 H100" className="aw-plot-grid"/>
        <polygon points={`0,${y(0)} ${coords} 100,${y(0)}`} fill={`url(#${gradient})`}/>
        <line x1="0" y1={y(points[0].plan)} x2="100" y2={y(points[last].plan)} className="aw-plot-plan"/>
        <polyline points={coords} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
      </svg>
      <i className="aw-plot-pin" style={{ left:x(cursor)+"%", top:y(point.actual)+"%" }} aria-hidden="true"/>
      {index != null && <>
        <i className="aw-plot-hair" style={{ left:x(cursor)+"%" }} aria-hidden="true"/>
        <span aria-hidden="true" className="aw-plot-tip" style={{ [cursor > last / 2 ? "right" : "left"]:0 }}>
          <b>{day(point)}</b><span>ยอดสะสม <b>{fmtMoney(point.actual)}</b></span>
          <span>แผน <b>{fmtMoney(point.plan)}</b></span>
        </span>
      </>}
      <input type="range" min="0" max={last} value={cursor} aria-label={label + "เทียบแผนรายวัน"} aria-valuetext={read(point)}
        onFocus={() => setIndex(cursor)} onBlur={() => setIndex(null)}
        onChange={e => setIndex(e.target.valueAsNumber)}
        onKeyDown={e => { if (e.key === "Escape") setIndex(null); }}/>
    </div>
  </figure>;
}
