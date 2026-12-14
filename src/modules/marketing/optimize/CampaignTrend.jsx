import { useMemo, useState } from "react";
import { addDays, cash, delta, measure, num, percent } from "./optimizeAnalysis.js";
import { dayOf } from "./optimizeFormat.js";

function Series({ points, baseline }) {
  const path = points.map(({ x, y }, i) => y == null ? "" : (points[i - 1]?.y == null ? "M" : "L") + x + " " + y).join(
    " ",
  );
  return (
    <g className={baseline ? "ox-baseline" : "ox-current"}>
      <path d={path} fill="none" vectorEffect="non-scaling-stroke" />
      {points.map(({ x, y }, i) =>
        y != null && (points.length === 7 || (points[i - 1]?.y == null && points[i + 1]?.y == null)) &&
        <circle key={i} cx={x} cy={y} r="0.1" strokeWidth={baseline ? 4.5 : 6} vectorEffect="non-scaling-stroke" />
      )}
    </g>
  );
}

export function CampaignTrend({ r, w }) {
  const [key, setKey] = useState(r.now.cost != null ? "cost" : "spend");
  const [cursor, setCursor] = useState(null);
  const daily = useMemo(() => {
    const grouped = new Map();
    for (const f of r.rows) {
      if (!grouped.has(f.day)) grouped.set(f.day, []);
      grouped.get(f.day).push(f);
    }
    return new Map(Array.from(grouped, ([date, facts]) => [date, measure(facts)]));
  }, [r.rows]);
  const labels = { cost: "ต้นทุนต่อผล", results: r.unit || "ผลลัพธ์", spend: "ค่าแอด" };
  const format = (k, v) => k === "results" ? num(v) : cash(v, r.currency);
  const data = (start) =>
    Array.from({ length: w.days }, (_, i) => {
      const day = addDays(start, i);
      return { day, value: daily.get(day)?.[key] ?? null };
    });
  const now = data(w.start), prev = data(w.before);
  const values = [...now, ...(r.comparable ? prev : [])].map((d) => d.value).filter((v) => v != null);
  const max = Math.max(...values, 0);
  const increment = max ? 10 ** (Math.floor(Math.log10(max)) - 1) * 5 : 1;
  const top = max ? Math.ceil(max / increment) * increment : 1;
  const points = (days) =>
    days.map((d, i) => ({
      x: w.days === 1 ? 300 : 6 + i / (w.days - 1) * 588,
      y: d.value == null ? null : 102 - d.value / top * 94,
    }));
  const currentPoints = points(now), previousPoints = points(prev);
  const focused = cursor != null;
  const position = cursor ?? w.days - 1;
  const showDay = (d) => dayOf(d.day) + " · " + format(key, d.value);
  const target = currentPoints[position];
  const marker = currentPoints[now.findIndex((point) => point.day === r.intervention?.day)];
  const onPointer = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setCursor(
      Math.max(
        0,
        Math.min(w.days - 1, Math.round(((e.clientX - rect.left) / rect.width * 600 - 6) / 588 * (w.days - 1))),
      ),
    );
  };
  const ticks = w.days <= 3
    ? now.map((_, i) => i)
    : w.days === 7
    ? [0, 1, 2, 3, 4, 5, 6]
    : [0, Math.floor((w.days - 1) / 3), Math.round((w.days - 1) * 2 / 3), w.days - 1];
  return (
    <section className="ox-trend" aria-label="แนวโน้มรายวัน">
      <div className="ox-measures">
        {Object.entries(labels).map(([k, label]) => {
          const diff = r.comparable ? delta(r.now[k], r.prev[k]) : null;
          return (
            <button
              key={k}
              aria-pressed={key === k}
              onClick={() => {
                setCursor(null);
                setKey(k);
              }}
            >
              <span>{label}</span>
              <strong>{format(k, r.now[k])}</strong>
              <small>
                {diff != null
                  ? percent(diff)
                  : !r.comparable
                  ? "ยังเทียบไม่ได้"
                  : r.prev[k] != null
                  ? "ก่อน " + format(k, r.prev[k])
                  : "ไม่มีฐานเทียบ"}
              </small>
            </button>
          );
        })}
      </div>
      <div className="ox-legend">
        <span>{focused ? showDay(now[cursor]) : w.days === 1 ? dayOf(w.start) : dayOf(w.start) + " – " + dayOf(w.end)}</span>
        {r.comparable
          ? (
            <span>
              {focused ? showDay(prev[cursor]) : w.days === 1 ? dayOf(w.before) : dayOf(w.before) + " – " + dayOf(w.until)}
            </span>
          )
          : <small>ข้อมูล {r.now.count}/{w.days} วัน · ก่อน {r.prev.count}/{w.previousDays ?? w.days} วัน</small>}
      </div>
      {values.length
        ? (
          <div className="ox-plot">
            <div className="ox-axis">
              <span>{num(top)}</span>
              <span>{num(top / 2)}</span>
              <span>0</span>
            </div>
            <div className="ox-graph">
              <svg viewBox="0 0 600 110" preserveAspectRatio="none" aria-hidden="true">
                {[8, 55, 102].map((y) => (
                  <line key={y} x1="6" x2="594" y1={y} y2={y} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
                ))}
                {r.comparable && <Series points={previousPoints} baseline />}
                {marker && (
                  <line
                    x1={marker.x}
                    x2={marker.x}
                    y1="6"
                    y2="104"
                    stroke="var(--warn)"
                    strokeDasharray="3 4"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                <Series points={currentPoints} />
                {focused && (
                  <g>
                    <line x1={target.x} x2={target.x} y1="0" y2="108" stroke="var(--ink-soft)" strokeDasharray="3 3" />
                    {target.y != null && (
                      <circle
                        cx={target.x}
                        cy={target.y}
                        r="0.1"
                        stroke="var(--ink)"
                        strokeWidth="9"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </g>
                )}
              </svg>
              <input
                type="range"
                aria-label={labels[key] + "รายวัน"}
                min={0}
                max={w.days - 1}
                value={position}
                aria-valuetext={showDay(now[position]) + (r.comparable ? " เทียบ " + showDay(prev[position]) : "")}
                onPointerMove={onPointer}
                onPointerDown={onPointer}
                onPointerLeave={(e) => {
                  if (e.pointerType === "mouse") setCursor(null);
                }}
                onFocus={() => setCursor(position)}
                onBlur={() => setCursor(null)}
                onChange={(e) => setCursor(+e.target.value)}
              />
              <div className="ox-axis-days">
                {ticks.map((i) => <span key={i} style={{ left: currentPoints[i].x / 6 + "%" }}>{dayOf(now[i].day)}</span>)}
              </div>
            </div>
          </div>
        )
        : <p>ยังไม่มี{labels[key]}รายวันที่คำนวณได้</p>}
      {values.length > 0 && now.some((d) => d.value == null) && (
        <small>ช่องว่างคือวันที่ไม่มีข้อมูล{key === "cost" ? " หรือไม่มีผลสำหรับหารต้นทุน" : ""}</small>
      )}
    </section>
  );
}
