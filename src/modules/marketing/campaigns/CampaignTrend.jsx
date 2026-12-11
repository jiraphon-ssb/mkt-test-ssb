import { useState } from "react";
import { Dropdown } from "../ui/Dropdown.jsx";
import { dailyMetrics, dayText, metricLabels, metricText, resultName } from "./campaignInsights.js";

// Each interval has its own line. A missing day or the day of detection breaks it.
export function CampaignTrend({ node, periods, initial = "spend" }) {
  const [metric, select] = useState(initial);
  const labels = metricLabels(resultName(node));
  const days = dailyMetrics(node, periods.prevFrom, periods.to);
  const plotted = days.filter((day) => day.day <= periods.prevTo || day.day >= periods.from);
  const options = ["spend", "leads", "cpl", "clicks", "linkClicks", "linkCtr", "linkCpc", "impressions"].filter((k) =>
    plotted.some((d) => d[k] != null)
  );
  const key = options.includes(metric) ? metric : options[0];
  if (!key) return null;
  const ceiling = Math.max(0, ...plotted.map((d) => d[key] ?? 0));
  const coords = days.map((d, i) => ({
    x: 8 + (i * 584 / (days.length - 1)),
    y: d[key] == null ? null : 116 - d[key] * 108 / (ceiling || 1),
    value: dayText(d.day) + " · " + metricText(key, d[key], d.currency),
    day: d.day,
    side: d.day <= periods.prevTo ? "before" : d.day >= periods.from ? "after" : "gap",
  }));
  return (
    <figure className="cw-plot">
      <div className="cw-between">
        <div>
          <strong>แนวโน้มรายวัน</strong>
          <small className="cw-scale">สูงสุด {metricText(key, ceiling, node.currency)}</small>
        </div>
        <Dropdown ariaLabel="ตัวชี้วัดในกราฟ" align="end" options={options.map((k) => [k, labels[k]])} value={key} onChange={select} />
      </div>
      <svg
        role="img"
        aria-label={labels[key] + " รายวัน " + coords.filter((p) => p.side !== "gap").map((p) => p.value).join(", ")}
        viewBox="0 0 600 124"
        preserveAspectRatio="none"
      >
        {[8, 62, 116].map((y) => <line key={y} x1="0" x2="600" y1={y} y2={y} stroke="var(--line)" />)}
        <line x1="300" x2="300" y1="0" y2="124" stroke="var(--ink-soft)" strokeDasharray="3 4" />
        {coords.map((p, i) => {
          const prev = coords[i - 1];
          if (p.side === "gap" || p.y == null) return null;
          return (
            <g key={p.day} className={"cw-" + p.side}>
              {prev?.side === p.side && prev.y != null && (
                <line x1={prev.x} y1={prev.y} x2={p.x} y2={p.y} stroke="currentColor" strokeWidth="2" />
              )}
              <circle cx={p.x} cy={p.y} r="4" fill="currentColor">
                <title>{p.value}</title>
              </circle>
            </g>
          );
        })}
      </svg>
      <figcaption>
        <span className="cw-before">{periods.previous}</span>
        <span className="cw-after">{periods.label}</span>
      </figcaption>
    </figure>
  );
}
