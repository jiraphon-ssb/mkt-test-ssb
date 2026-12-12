import { useState } from "react";
import { ArrowLeft, Columns2, Flag, History, ListTree, SlidersHorizontal } from "lucide-react";
import { Dropdown } from "../ui/Dropdown.jsx";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { nodeWord, statusText } from "./campaignExplorer.js";
import {
  dailyMetrics,
  DAYS,
  dayText,
  isAsset,
  metricLabels,
  METRICS,
  metricText,
  reportingNode,
  resultName,
  signedPct,
} from "./campaignInsights.js";

export function PeriodControl({ periods, update }) {
  return (
    <div className="cw-row cw-period">
      <span>
        {periods.label} เทียบกับ {periods.previous}
        <small>เฉพาะวันเต็ม · ไม่รวมวันนี้</small>
      </span>
      <Dropdown
        ariaLabel="จำนวนวันต่อช่วง"
        value={periods.days}
        options={DAYS.map((n) => [n, n + " วันเต็ม"])}
        align="end"
        onChange={(days) => update({ days, detail: false, done: false, mode: "tree" })}
      />
    </div>
  );
}
/* ทิศที่ดีของแต่ละตัวชี้วัด: 1 = มากดี · -1 = น้อยดี · ไม่มี = ไม่ใส่สี (ใช้ไป การแสดงผล ความถี่) */
const BETTER = { leads: 1, clicks: 1, linkClicks: 1, ctr: 1, linkCtr: 1, roas: 1, cpl: -1, cpc: -1, linkCpc: -1 };
export function PairTable({
  pair,
  periods,
  highlight = [],
  titles = null,
  mark = "ตัวชี้วัดที่เลือก",
  tone = false,
  subtitles = null,
  diffTitle = "ต่าง (%)",
}) {
  if (!pair) return null;
  const { node, before, now, pct } = pair;
  const labels = metricLabels(resultName(node));
  const flag = mark === "เข้าเกณฑ์";
  const toneOf = (key) => !tone || !BETTER[key] || !pct[key] ? "" : pct[key] * BETTER[key] > 0 ? "is-better" : "is-worse";
  return (
    <div className="cw-scroll">
      <table className="cw-table cw-pair" aria-label={`ผลงานของ ${node.name}`}>
        <thead>
          <tr>
            <th>ตัวชี้วัด</th>
            <th>{titles?.[0] ?? periods.previous}{subtitles && <small>{subtitles[0]}</small>}</th>
            <th>{titles?.[1] ?? periods.label}{subtitles && <small>{subtitles[1]}</small>}</th>
            <th>{diffTitle}</th>
          </tr>
        </thead>
        <tbody>
          {METRICS.filter((k) =>
            !["clicks", "ctr", "cpc", "linkClicks", "linkCtr", "linkCpc"].includes(k) || before[k] != null || now[k] != null
          ).map((key) => (
            <tr key={key} className={highlight.includes(key) ? "cw-hit" : ""}>
              <th scope="row">
                {labels[key]}
                {flag && highlight.includes(key) && <Flag className="cw-flag" size={13} aria-hidden="true" />}
                {highlight.includes(key) && <span className="cg-sr"> ({mark})</span>}
              </th>
              <td>{metricText(key, before[key], before.currency)}</td>
              <td>{metricText(key, now[key], now.currency)}</td>
              <td className={toneOf(key)}>{signedPct(pct[key])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function DayTable({ node, periods }) {
  const [open, set] = useState(false);
  const days = open ? dailyMetrics(node, periods.prevFrom, periods.to) : [];
  const useAll = ["Google Ads", "ChatGPT Ads"].includes(node.platform);
  return (
    <details className="cw-days" onToggle={(e) => set(e.currentTarget.open)}>
      <summary>ดูตัวเลขรายวัน</summary>
      {open && (
        <div className="cw-scroll">
          <table className="cw-table">
            <thead>
              <tr>
                <th>วันที่</th>
                <th>ใช้ไป</th>
                <th>{resultName(node)}</th>
                <th>ต่อผลลัพธ์</th>
                <th>{useAll ? "คลิกทั้งหมด" : "คลิกลิงก์"}</th>
                <th>{useAll ? "CPC ทั้งหมด" : "CPC ลิงก์"}</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr className={d.day >= periods.from && d.day <= periods.to ? "cw-hit" : ""} key={d.day}>
                  <th>{dayText(d.day)}{d.day > periods.prevTo && d.day < periods.from && " · เว้นวันเปลี่ยน"}</th>
                  {["spend", "leads", "cpl", useAll ? "clicks" : "linkClicks", useAll ? "cpc" : "linkCpc"].map((k) => (
                    <td key={k}>{metricText(k, d[k], d.currency)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
export function NodeHead({ node, onOpen, back }) {
  return (
    <div className="cw-node">
      {back && (
        <button className="cw-link cw-phone" onClick={back}>
          <ArrowLeft size={14} />กลับรายการ
        </button>
      )}
      <div className="cw-between">
        <span>
          <PlatformIcon channel={node.platform} size={16} />
          {nodeWord(node)} ·{" "}
          <span className={`cx-status${node.status.on ? " is-on" : ""}`}>
            <i />
            {statusText(node)}
          </span>
        </span>
        <button className="cw-link" onClick={() => onOpen(node)}>
          <SlidersHorizontal size={14} />ดูการตั้งค่า
        </button>
      </div>
      <h2>{node.name}</h2>
      <small>
        {[node.brand, node.parent && node.campaign.name, node.parent?.kind === "adset" && node.parent.name].filter(Boolean).join(
          "  /  ",
        )}
      </small>
    </div>
  );
}
export function NodeLinks({ node, go, page }) {
  const peers = node.parent?.children ?? [];
  const pool = node.children.length > 1 && !node.pmax ? node.children : [node, ...peers.filter((n) => n !== node)];
  return (
    <div className="cw-links">
      {page !== "breakdown" && (
        <button className="cw-link" onClick={() => go("breakdown", { item: reportingNode(node).id })}>
          <ListTree size={15} />แยกผลต่างทั้งแคมเปญ
        </button>
      )}
      {page !== "history" && (
        <button className="cw-link" onClick={() => go("history", { item: node.id })}>
          <History size={15} />ประวัติการเปลี่ยนแปลง
        </button>
      )}
      {page !== "compare" && (
        <button
          className="cw-link"
          onClick={() => go("compare", { ids: pool.slice(0, 4).map((n) => n.id), kind: pool[0].kind })}
        >
          <Columns2 size={15} />เปรียบเทียบ{nodeWord(pool[0])}
        </button>
      )}
    </div>
  );
}
export function Empty({ title, children }) {
  return (
    <div className="cx-empty" role="status">
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function AssetHint({ node }) {
  return isAsset(node) ? <p className="cw-caption">Performance Max · ชิ้นงานนี้ไม่มีรายงานแยกจากกลุ่ม</p> : null;
}
