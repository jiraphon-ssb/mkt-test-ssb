import { useMemo } from "react";
import { metricText, resultName } from "./campaignInsights.js";
import { costPerNoun } from "../ads/glossary.js";
import { fmtInt, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { reportForNode } from "./campaignExplorer.js";
import { coverageText } from "./comparisonCoverage.js";

const int = (n) => n == null ? "—" : fmtInt(n);
const times = (n) => n == null ? "—" : `${fmtNum(n, 2)}×`;
const pct = (n) => n == null ? "—" : fmtPct(n);
const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" });

export function CampaignReport({ node, v, controls, pending, onSelect }) {
  const report = useMemo(() => reportForNode(node, v.range, v.prevRange), [node, v.range, v.prevRange]);
  const children = useMemo(() => node.children.map((n) => ({ node: n, report: reportForNode(n, v.range, v.prevRange) })), [
    node,
    v.range,
    v.prevRange,
  ]);
  const noun = report?.resultLabel || resultName(node);
  const money = (n, currency = report?.currency) => metricText("spend", n, currency);
  const cplLabel = costPerNoun(noun);
  return (
    <>
      <div className="cx-report-controls">{controls}</div>
      {pending ?? (!report
        ? (
          <div className="cx-empty">
            <h3>ไม่มีตัวเลขของรายการนี้ในช่วงที่เลือก</h3>
            <p>ลองเปลี่ยนช่วงวัน · การตั้งค่ายังเปิดดูได้</p>
          </div>
        )
        : (
          <>
            {report.coverage?.issue && (
              <p className="cx-settings-note" role="status">
                {report.coverage.issue} · {coverageText(report.coverage)} · แสดงยอดเฉพาะวันที่มีข้อมูล
              </p>
            )}
            {report.resultIssue && <p className="cx-settings-note" role="status">{report.resultIssue}</p>}
            <dl className="cx-metrics">
              {[["ใช้ไป", money(report.spend), report.delta.spend], [noun, int(report.leads), report.delta.leads], [
                cplLabel,
                money(report.cpl),
                report.delta.cpl,
              ]].map(([label, value, delta]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                  {delta != null && (
                    <small>{delta > 0 ? "▲" : delta < 0 ? "▼" : "•"} {fmtNum(Math.abs(delta), 2)}% เทียบ{v.compareLabel}</small>
                  )}
                </div>
              ))}
            </dl>
            {!report.complete && <p className="cx-settings-note" role="status">ข้อมูลค่าแอดหรือผลลัพธ์บางส่วนยังไม่ครบ</p>}
            {children.length > 0 && (
              <section className="cx-report-section" aria-label="ผลลัพธ์รายการข้างใน">
                <h3>{node.children[0].kind === "adset" ? "แยกตามชุดโฆษณา" : "แยกตามแอด"}</h3>
                <div className="cx-table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>ชื่อ</th>
                        <th>ใช้ไป</th>
                        <th>{noun}</th>
                        <th>{cplLabel}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {children.map(({ node: child, report: r }) => (
                        <tr key={child.id}>
                          <td>
                            <button
                              type="button"
                              className="cx-link"
                              onClick={() => onSelect(child)}
                            >
                              {child.name}
                            </button>
                          </td>
                          <td>{money(r?.spend, r?.currency)}</td>
                          <td>
                            {int(r?.leads)}
                            {r?.eventLabel && r.eventLabel !== noun && <small> {r.eventLabel}</small>}
                          </td>
                          <td>{money(r?.cpl, r?.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            <section className="cx-read-group" aria-label="ตัวเลขอื่น">
              <h3>ตัวเลขอื่น</h3>
              <dl>
                {[
                  ["คลิกทั้งหมด", int(report.clicks)],
                  ["CTR ทั้งหมด", pct(report.ctr)],
                  ["CPC ทั้งหมด", money(report.cpc)],
                  ["CTR ลิงก์", pct(report.linkCtr)],
                  ["ความถี่", times(report.frequency)],
                  ["การแสดงผล", int(report.impressions)],
                  ["เข้าถึง (รวมรายวัน)", int(report.reach)],
                  ["คลิกลิงก์", int(report.linkClicks)],
                  ["CPM", money(report.cpm)],
                  ["CPC ลิงก์", money(report.linkCpc)],
                  ["ยอดขาย (แพลตฟอร์ม)", money(report.revenue)],
                  ["ROAS (แพลตฟอร์ม)", times(report.roas)],
                ].map(([label, value]) => (
                  <div className="cx-field" key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
            <details className="cx-reference">
              <summary>ตัวเลขรายวัน · ใช้ไป {noun} ความถี่ และ CTR</summary>
              <div className="cx-table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>วันที่</th>
                      <th>ใช้ไป</th>
                      <th>{noun}</th>
                      <th>{cplLabel}</th>
                      <th>ความถี่</th>
                      <th>CTR ลิงก์</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.series.days.map((d, i) => (
                      <tr key={d}>
                        <td>{day(d)}</td>
                        <td>{money(report.series.spend[i])}</td>
                        <td>
                          {int(report.series.leads[i])}
                          {report.series.eventLabels[i] && report.series.eventLabels[i] !== noun && (
                            <small> {report.series.eventLabels[i]}</small>
                          )}
                        </td>
                        <td>{money(report.series.cpl[i])}</td>
                        <td>{times(report.series.frequency[i])}</td>
                        <td>{pct(report.series.ctr[i])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        ))}
    </>
  );
}
