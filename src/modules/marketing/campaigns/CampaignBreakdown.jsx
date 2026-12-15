import { UnitText } from "../../../foundation/design/UnitText.jsx";
import { IconButton } from "../../../foundation/design/controls.jsx";
import { useState } from "react";
import { ArrowDownWideNarrow, ChevronDown, ChevronRight, Equal, ListTree, Minus, Plus, TrendingDown, TrendingUp } from "lucide-react";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import {
  ADDITIVE,
  breakdown,
  changeText,
  metricLabels,
  metricText,
  reportingNode,
  resultName,
  signedPct,
} from "./campaignInsights.js";
import { nodeWord, statusText } from "./campaignExplorer.js";
import { coverageText } from "./comparisonCoverage.js";
import { DayTable, Empty, NodeHead, NodeLinks, PairTable } from "./CampaignAnalysis.jsx";

export function CampaignBreakdown({ inventory, pairs, route, update, go, periods, onOpen }) {
  const [folded, fold] = useState([]);
  const selected = inventory.index.get(route.item);
  if (route.item && !selected) {
    return (
      <Empty title="ไม่พบแคมเปญที่เลือก">
        <button className="cw-link" onClick={() => update({ item: "" })}>เลือกจากแคมเปญที่มี</button>
      </Empty>
    );
  }
  const best = () =>
    inventory.roots.reduce((top, n) => {
      const score = (item) => {
        const p = pairs.get(item.id);
        return p?.before.count && p.now.count ? p.now.spend ?? 0 : -1;
      };
      return score(n) > score(top) ? n : top;
    });
  const node = reportingNode(selected ?? best());
  const root = node.campaign;
  const key = ADDITIVE.includes(route.metric) ? route.metric : "leads";
  const labels = metricLabels(resultName(root));
  const data = breakdown(root, pairs, key);
  const { total, down, up, losses, gains, residual, missing } = data;
  if (!total) return <Empty title="ยังไม่มีข้อมูลเปรียบเทียบ" />;
  const mode = ["ranked", "down", "up", "missing"].includes(route.mode) ? route.mode : "tree";
  const tree = mode === "tree";
  const visible = tree ? data.rows.filter((x) => !folded.includes(x.node.parent?.id)) : data[mode] ?? data.ranked;
  const row = visible.find((x) => x.node === node) ?? visible[0];
  const amount = (n) => metricText(key, n, total.now.currency);
  const signed = (n) => changeText(key, n, total.now.currency);
  const parent = row?.node.parent;
  const others = parent && data.rows.filter((x) => x.node.parent === parent && x !== row);
  const otherDelta = others?.length && others.every((x) => x.delta != null) ? others.reduce((a, x) => a + x.delta, 0) : null;
  /* ประโยคสรุปแบบ Mockup: "แชทลดลง 6 ครั้ง" + บรรทัดรองบอกว่าอะไรเปลี่ยนมากสุด / เทียบกับรายการข้างเคียง */
  const unit = root.pmax ? "กลุ่ม" : "โฆษณา";
  const moved = (n) =>
    n == null ? " ยังเทียบไม่ได้" : n === 0 ? "คงเดิม" : (n < 0 ? "ลดลง " : "เพิ่มขึ้น ") + amount(Math.abs(n)) + (key === "spend" ? "" : " ครั้ง");
  const context = () => {
    if (row?.delta == null) return "";
    const kids = row.node === root ? data.ranked : data.ranked.filter((x) => x.node.parent === row.node);
    if (row.node === root || data.rows.some((x) => x.node.parent === row.node)) {
      const top = kids[0];
      if (!top || kids.some((x) => x.delta == null)) return "";
      const ties = kids.filter((x) => Math.abs(x.delta) === Math.abs(top.delta));
      if (!top.delta) return "ทุก" + unit + "ให้ยอดเท่าเดิม";
      if (ties.length > 1) return "มี " + ties.length + " " + unit + "ที่เปลี่ยนมากที่สุดเท่ากัน";
      return top.node.name + " " + moved(top.delta) + " มากที่สุดใน" + nodeWord(row.node) + "นี้";
    }
    if (!parent) return "";
    if (!others?.length) return "เป็น" + nodeWord(row.node) + "เดียวใน" + nodeWord(parent) + "นี้";
    const whole = parent === root ? "ทั้งแคมเปญ" : "รวมทั้ง" + nodeWord(parent);
    return (others.length === 1 ? others[0].node.name : unit + "ที่เหลือรวมกัน") + " " + moved(otherDelta) + " · " + whole + " " +
      moved(pairs.get(parent.id)?.diff[key]);
  };
  const summary = context();
  const toggle = (id) => {
    const expand = folded.includes(id);
    if (!expand && node.parent?.id === id) update({ item: id });
    fold(expand ? folded.filter((f) => f !== id) : [...folded, id]);
  };
  const selectMode = (name) => {
    fold([]);
    update({ mode: mode === name ? "tree" : name, detail: false });
  };
  const term = (id, count, value, title) => (
    <button
      className="cw-term"
      disabled={!count}
      aria-pressed={mode === id}
      onClick={() => selectMode(id)}
    >
      <span>{title} <small className="cw-count">{count} {root.pmax ? "กลุ่ม" : "โฆษณา"}</small></span>
      <strong className={key === "spend" ? "" : id === "down" ? "cw-neg" : "cw-pos"}>
        {amount(Math.abs(value))}
        {count > 0 && <ChevronRight size={14} />}
      </strong>
    </button>
  );
  return (
    <>
      <header className="cw-dx-head">
        <div>
          <p className="cw-dx-source">
            <PlatformIcon channel={root.platform} size={15} />
            {root.platform} · {root.brand}
            {root.pmax && " · Performance Max"}
            {!root.status.on && " · " + statusText(root)}
          </p>
          <h1>
            <Dropdown
              className="cw-dx-pick"
              ariaLabel={root.name + " · เลือกแคมเปญอื่น"}
              display={root.name}
              options={inventory.roots.map((n) => [n.id, n.name + " · " + n.brand + " · " + n.platform])}
              value={root.id}
              onChange={(id) => {
                fold([]);
                update({ item: id, mode: "tree", detail: false });
              }}
            />
          </h1>
        </div>
        <span className="cw-caption">{periods.label} เทียบกับ {periods.previous} · เฉพาะวันเต็ม</span>
      </header>
      <div className="cw-dx-metrics">
        <h2>ที่มาของผลต่าง</h2>
        <div className="cw-segment cw-measures" role="group" aria-label="ตัวชี้วัดที่ต้องการแยกผลต่าง">
        {ADDITIVE.map((k) => (
          <button
            key={k}
            aria-pressed={key === k}
            onClick={() => update({ metric: k, mode: "tree" })}
          >
            {labels[k]}
          </button>
        ))}
        </div>
      </div>
      {total.delta == null ? (
        <p className="cw-caption" role="status">
          ยอดรวมยังเทียบไม่ได้ · {(key === "leads" && total.resultIssue) || total.coverage?.issue || "ข้อมูลตัวชี้วัดไม่ครบหรือหน่วยต่างกัน"}
          {total.coverage && <> · {coverageText(total.coverage)}</>} · แสดงยอดเฉพาะวันที่มีข้อมูล
        </p>
      ) : (
        <div className="cw-equation" aria-label="ผลต่างทั้งแคมเปญ">
          <div className="cw-term">
            <span>{periods.previous}</span>
            <strong>{amount(total.before[key])}</strong>
          </div>
          <Minus size={15} />
          {term("down", down.length, losses, "ลดลง")}
          <Plus size={15} />
          {term("up", up.length, gains, "เพิ่มขึ้น")}
          {residual != null && residual !== 0 && (
            <>
              <Plus size={15} />
              <button className="cw-term cw-residual" aria-pressed={mode === "missing"} onClick={() => selectMode("missing")}>
                <span>เทียบรายตัวไม่ได้</span>
                <strong>{signed(residual)}</strong>
              </button>
            </>
          )}
          <Equal size={16} />
          <div className="cw-term">
            <span>{periods.label}</span>
            <strong>{amount(total.now[key])}</strong>
            <small>{signed(total.delta)} · {signedPct(total.pct[key])}</small>
          </div>
        </div>
      )}
      {total.delta != null && missing.length > 0 && (
        <p className="cw-caption">
          <button className="cw-link" onClick={() => selectMode("missing")}>{missing.length} รายการไม่มีคู่เทียบ</button>{" "}
          · ส่วนต่างที่แยกไม่ได้ไม่รวมในยอดเพิ่มและลด
        </p>
      )}
      <div className={`cw-split cw-break ${route.detail && row ? "is-reading" : ""}`}>
        <aside>
          <div className="cw-tabs">
            <button aria-pressed={tree} onClick={() => selectMode("tree")}>
              <ListTree size={15} />โครงสร้าง
            </button>
            <button aria-pressed={mode === "ranked"} onClick={() => selectMode("ranked")}>
              <ArrowDownWideNarrow size={15} />เรียงตามผลต่าง
            </button>
            {!tree && mode !== "ranked" && <button onClick={() => selectMode("tree")}>แสดงทั้งหมด</button>}
          </div>
          {!visible.length ? <Empty title="ไม่มีรายการในกลุ่มนี้" /> : (
            <div className="cw-scroll">
              <table className="cw-table cw-tree" aria-label="ผลต่างแยกตามรายการ">
                <thead>
                  <tr>
                    <th>{labels[key]}</th>
                    <th>{periods.previous}</th>
                    <th>{periods.label}</th>
                    <th>ผลต่าง</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => (
                    <tr
                      key={r.node.id}
                      className={row === r ? "cw-hit" : ""}
                      onClick={() => update({ item: r.node.id, detail: true })}
                    >
                      <th>
                        <div className={tree && r.node.kind === "ad" ? "cw-indent" : "cw-name"}>
                          {tree && r.node.kind === "adset" && !r.leaf && (
                            <IconButton
                              className="cw-icon"
                              label={(folded.includes(r.node.id) ? "ขยาย " : "ย่อ ") + r.node.name}
                              aria-expanded={!folded.includes(r.node.id)}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggle(r.node.id);
                              }}
                            >
                              {folded.includes(r.node.id) ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                            </IconButton>
                          )}
                          <button className="cw-node-button" aria-pressed={r === row}>
                            <UnitText>{r.node === root ? "ทั้งแคมเปญ" : r.node.name}</UnitText>
                            {!tree && <small>{r.node.parent?.name}</small>}
                            {r.node.status.on === false && <small>{r.node.status.label}</small>}
                          </button>
                        </div>
                      </th>
                      <td>{metricText(key, r.before[key], r.before.currency)}</td>
                      <td>{metricText(key, r.now[key], r.now.currency)}</td>
                      <td className={key === "spend" ? "" : r.delta > 0 ? "cw-pos" : r.delta < 0 ? "cw-neg" : ""}>
                        {changeText(key, r.delta, r.now.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="cw-caption">
            {root.pmax
              ? "Performance Max แสดงผลถึงระดับกลุ่มชิ้นงาน"
              : tree
              ? "ยอดรวมรายการย่อยและยอดก่อนหยุดโฆษณาแล้ว"
              : "เฉพาะโฆษณา · เรียงตามขนาดผลต่าง"}
          </p>
        </aside>
        {row && (
          <article>
            <NodeHead node={row.node} onOpen={onOpen} back={() => update({ detail: false })} />
            <div className="cw-callout">
              <strong>
                {row.delta > 0 ? <TrendingUp size={16} aria-hidden="true" /> : row.delta < 0
                  ? <TrendingDown size={16} aria-hidden="true" />
                  : <Minus size={16} aria-hidden="true" />}
                {labels[key]}{moved(row.delta)}
              </strong>
              {row.coverage?.issue && <small>{row.coverage.issue} · {coverageText(row.coverage)}</small>}
              {row.resultIssue && <small>{row.resultIssue}</small>}
              {summary && <small>{summary}</small>}
            </div>
            <PairTable pair={row} periods={periods} highlight={[key]} />
            <DayTable key={row.node.id} node={row.node} periods={periods} />
            <NodeLinks node={row.node} go={go} page="breakdown" />
          </article>
        )}
      </div>
    </>
  );
}
