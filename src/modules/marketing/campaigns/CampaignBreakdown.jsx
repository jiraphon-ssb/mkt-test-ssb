import { useState } from "react";
import { ArrowDownWideNarrow, ChevronDown, ChevronRight, Equal, ListTree, Minus, Plus } from "lucide-react";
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
import { nodeWord } from "./campaignExplorer.js";
import { DayTable, Empty, NodeHead, NodeLinks, PairTable, PeriodControl } from "./CampaignAnalysis.jsx";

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
  const amount = (n) => metricText(key, n, root.currency);
  const signed = (n) => changeText(key, n, root.currency);
  const parent = row?.node.parent;
  const others = parent && data.rows.filter((x) => x.node.parent === parent && x !== row);
  const otherDelta = others?.length && others.every((x) => x.delta != null) ? others.reduce((a, x) => a + x.delta, 0) : null;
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
      <span>{title} · {count} {root.pmax ? "กลุ่ม" : "โฆษณา"}</span>
      <strong className={key === "spend" ? "" : id === "down" ? "cw-neg" : "cw-pos"}>
        {amount(Math.abs(value))}
        {count > 0 && <ChevronRight size={14} />}
      </strong>
    </button>
  );
  return (
    <>
      <div className="cw-between cw-toolbar">
        <Dropdown
          className="cw-campaign-pick"
          ariaLabel="แคมเปญที่วิเคราะห์"
          options={inventory.roots.map((n) => [n.id, n.name + " · " + n.brand + " · " + n.platform])}
          value={root.id}
          onChange={(id) => {
            fold([]);
            update({ item: id, mode: "tree", detail: false });
          }}
        />
        <PeriodControl {...{ periods, update }} />
      </div>
      <div className="cw-segment cw-measures">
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
            <button className="cw-term" aria-pressed={mode === "missing"} onClick={() => selectMode("missing")}>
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
      {total.delta == null && <p className="cw-caption">ยอดรวมยังเทียบไม่ได้ มีข้อมูลไม่ครบหรือหน่วยต่างกัน แสดงผลต่างเฉพาะรายการที่เทียบได้</p>}
      {missing.length > 0 && (
        <p className="cw-caption">
          <button className="cw-link" onClick={() => selectMode("missing")}>{missing.length} รายการไม่มีคู่เทียบ</button>{" "}
          · ส่วนต่างที่แยกรายตัวไม่ได้แสดงแยกจากยอดเพิ่มและลด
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
                            <button
                              className="cw-icon"
                              aria-label={(folded.includes(r.node.id) ? "ขยาย " : "ย่อ ") + r.node.name}
                              aria-expanded={!folded.includes(r.node.id)}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggle(r.node.id);
                              }}
                            >
                              {folded.includes(r.node.id) ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                            </button>
                          )}
                          <button className="cw-node-button" aria-pressed={r === row}>
                            {r.node === root ? "ทั้งแคมเปญ" : r.node.name}
                            {!tree && <small>{r.node.parent?.name}</small>}
                            {r.node.status.on === false && <small>{r.node.status.label}</small>}
                          </button>
                        </div>
                      </th>
                      <td>{amount(r.before[key])}</td>
                      <td>{amount(r.now[key])}</td>
                      <td className={key === "spend" ? "" : r.delta > 0 ? "cw-pos" : r.delta < 0 ? "cw-neg" : ""}>
                        {signed(r.delta)}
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
              ? "ยอดที่ระดับบนรวมรายการย่อยแล้ว · รวมยอดก่อนหยุดโฆษณา"
              : "แสดงเฉพาะโฆษณา เรียงจากขนาดผลต่างมากไปน้อย"}
          </p>
        </aside>
        {row && (
          <article>
            <NodeHead node={row.node} onOpen={onOpen} back={() => update({ detail: false })} />
            <div className="cw-callout">
              <strong>{labels[key]} {row.delta == null ? "ยังเทียบไม่ได้" : signed(row.delta)}</strong>
              {otherDelta != null && (
                <small>
                  {others.length === 1 ? others[0].node.name : "รายการอื่นรวมกัน"} {signed(otherDelta)} · รวมทั้ง{nodeWord(parent)}{" "}
                  {signed(pairs.get(parent.id)?.diff[key])}
                </small>
              )}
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
