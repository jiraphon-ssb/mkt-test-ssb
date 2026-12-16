import { UnitText } from "../../../foundation/design/UnitText.jsx";
import { Button } from "../../../foundation/design/controls.jsx";
import { useMemo, useRef } from "react";
import { ArrowDown, ArrowDownUp, ArrowRight, ArrowUp, Columns2, Columns3, SlidersHorizontal, X } from "lucide-react";
import { Dropdown } from "../ui/Dropdown.jsx";
import { useMediaQuery } from "../ui/useMediaQuery.js";
import { Pagination } from "../ui/Pagination.jsx";
import { usePagination } from "../ui/usePagination.js";
import { scrollToList } from "../ui/pagination.js";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { drillFilters, nodeWord, statusText } from "./campaignExplorer.js";
import { columnLabels, kindOfTab, ledgerRow, sortRows, spendByCurrency, usageByCurrency } from "./campaignColumns.js";
import { isAsset, metricText, resultName, signedPct } from "./campaignInsights.js";
import { coverageText } from "./comparisonCoverage.js";

const SIZES = [20, 50, 100];
export function CampaignLedger(
  {
    inventory,
    accountFacts = [],
    filtered,
    v,
    filters,
    setFilters,
    onOpen,
    budgetFor,
    campaignMetaFor,
    desk,
    update,
    keys,
    onColumns,
    go,
    showTools,
  },
) {
  const listTop = useRef(null);
  /* มือถือตามแบบ multichannel: การ์ดละรายการ + ตัวเลือกเรียง (แทนตารางเลื่อนข้าง) */
  const phone = useMediaQuery("(max-width: 680px)");
  const kind = kindOfTab(filters.tab);
  const campaign = inventory.roots.find((n) => n.c === filters.fc);
  const group = campaign?.children.find((n) => n.kind === "adset" && n.s === filters.fs);
  const levels = [["", "แคมเปญ", "campaign"], [
    "adset",
    campaign?.pmax ? "กลุ่มชิ้นงาน" : (campaign?.platform ?? filters.channel) === "Meta Ads" ? "ชุดโฆษณา" : "กลุ่มโฆษณา",
    "adset",
  ], ["ad", campaign?.pmax ? "ชิ้นงาน" : "โฆษณา", "ad"]];
  const sort = ["name", ...keys].includes(desk.sort) ? desk.sort : keys.includes("spend") ? "spend" : "name";
  const dir = sort === desk.sort ? desk.dir : sort === "name" ? "asc" : "desc";
  const unsorted = useMemo(() => {
    const budgets = new Map(v.rows.map((row) => [inventory.aliases?.get(row.key) ?? row.key, row.budget]));
    return filtered.filter((n) => n.kind === kind).map((n) =>
      ledgerRow(
        n,
        v.range,
        v.prevRange,
        budgetFor(n.campaign),
        campaignMetaFor(n.campaign),
        n.kind === "campaign" ? budgets.get(n.c) : null,
      )
    );
  }, [inventory.aliases, v.rows, v.range, v.prevRange, filtered, kind, budgetFor, campaignMetaFor]);
  const rows = useMemo(() => sortRows(unsorted, sort, dir), [unsorted, sort, dir]);
  const pager = usePagination(rows, {
    storageKey: "ssb.campaigns.pageSize",
    sizes: SIZES,
    defaultSize: 20,
    resetKey: JSON.stringify([
      rows.map((r) => r.node.id),
      filters.tab,
      filters.fc,
      filters.fs,
      filters.q,
      filters.status,
      v.range,
      v.prevRange,
      sort,
      dir,
    ]),
  });
  const nouns = new Set(rows.map((r) => resultName(r.node)));
  const totals = keys.includes("usage") ? usageByCurrency(rows) : [];
  // ค่าแอดที่ไม่แยกแคมเปญผูกกับคำค้น สถานะ หรือรายการที่เจาะลงไปไม่ได้
  const showAccountSpend = kind === "campaign" && !filters.fc && !filters.fs && !filters.q.trim() && filters.status === "all";
  const spend = spendByCurrency(rows, showAccountSpend ? accountFacts : []);
  const labels = columnLabels(nouns.size === 1 ? [...nouns][0] : "ผลลัพธ์");
  const picked = (desk.picks || []).filter((id) => rows.some((row) => row.node.id === id));
  const toggle = (node) =>
    update({ picks: picked.includes(node.id) ? picked.filter((id) => id !== node.id) : [...picked, node.id] });
  const switchLevel = (tab) => {
    update({ picks: [] });
    setFilters({ tab, ...(!tab ? { fc: "", fs: "" } : tab === "adset" ? { fs: "" } : {}) }, { push: true });
  };
  const drill = (node) => {
    update({ picks: [] });
    setFilters(drillFilters(node), { push: true });
  };
  const sortBy = (key) =>
    update({
      sort: key,
      dir: sort === key ? (dir === "desc" ? "asc" : "desc") : ["name", "cpl", "linkCpc"].includes(key) ? "asc" : "desc",
    });
  const header = (key, label) => (
    <th scope="col" key={key} aria-sort={sort === key ? dir === "asc" ? "ascending" : "descending" : "none"}>
      <button
        type="button"
        onClick={() =>
          sortBy(key)}
      >
        {label}
        {sort === key && (dir === "desc" ? <ArrowDown size={13} /> : <ArrowUp size={13} />)}
      </button>
    </th>
  );
  const nameBlock = (node, incomplete, coverage) => {
    const path = [
      node.brand,
      node.accountLabel,
      node.kind === "campaign" ? node.platform : node.campaign.name,
      node.parent?.kind === "adset" && node.parent.name,
    ].filter(Boolean).join(" · ");
    return (
      <div className="cg-name">
        <input
          type="checkbox"
          aria-label={`เลือก ${node.name} เพื่อเทียบ`}
          disabled={!picked.includes(node.id) && picked.length >= 4}
          checked={picked.includes(node.id)}
          onChange={() => toggle(node)}
        />
        <PlatformIcon channel={node.platform} size={16} />
        <div>
          <button
            type="button"
            aria-label={`ดูการตั้งค่า${nodeWord(node)} ${node.name}`}
            onClick={() => onOpen(node)}
            title={node.name}
          >
            {phone ? <UnitText>{node.name}</UnitText> : node.name}
            <SlidersHorizontal size={12} />
          </button>
          <span className="cg-meta">
            {phone && node.kind !== "campaign" ? (
              <small className="cg-path" title={path}>
                <span>{!filters.brand || filters.brand === "all" ? `${node.brand} · ` : ""}{node.accountLabel && node.accountLabel + " · "}<UnitText>{node.campaign.name}</UnitText></span>
                {node.parent?.kind === "adset" && <span><ArrowRight size={12} aria-hidden="true" /><UnitText>{node.parent.name}</UnitText></span>}
              </small>
            ) : <small title={path}>{path}</small>}
            {node.children.length > 0 && (
              <button
                className="cw-inline"
                aria-label={`ดู${nodeWord(node.children[0])}ใน ${node.name}`}
                onClick={() => drill(node)}
              >
                {node.children.length} {nodeWord(node.children[0])}
                <ArrowRight size={12} />
              </button>
            )}
          </span>
          {node.snapshots[0]?.example && <small>ตัวอย่างการตั้งค่า</small>}
          {incomplete && <small className="cg-incomplete">ข้อมูลผลงานยังไม่ครบ</small>}
          {desk.deltas && coverage?.issue && !isAsset(node) && (
            <small className="cg-incomplete">{coverage.issue} · {coverageText(coverage)}</small>
          )}
          {isAsset(node) && <small>ดูผลที่กลุ่มชิ้นงาน</small>}
        </div>
      </div>
    );
  };
  const cellBody = (k, node, values, delta) => (
    <>
      {k === "status"
        ? (
          <span className={`cx-status${node.status.on ? " is-on" : ""}`}>
            <i />
            {statusText(node)}
          </span>
        )
        : (
          <span className="cw-value" title={typeof values[k] === "string" ? values[k] : undefined}>
            {metricText(k, values[k], node.currency)}
            {k === "leads" && nouns.size > 1 && <small className="cg-unit">{resultName(node)}</small>}
          </span>
        )}
      {k === "daily" && values.fromGroups && <small>รวมงบชุดที่เปิด</small>}
      {desk.deltas && delta[k] != null && <small title={`เทียบ${v.compareLabel}`}>{signedPct(delta[k])}</small>}
    </>
  );
  const sortOptions = [
    ["name", "เรียงตามชื่อ"],
    ...keys.filter((k) => k !== "status").map((k) => [k, "เรียงตาม" + (/^[A-Za-z]/.test(labels[k]) ? " " : "") + labels[k]]),
  ];
  const dirText = sort === "name" ? (dir === "asc" ? "ก → ฮ" : "ฮ → ก") : dir === "desc" ? "มากไปน้อย" : "น้อยไปมาก";
  const levelName = levels.find((l) => l[2] === kind)[1];
  return (
    <section className="cg" aria-label="ตารางผลงานแคมเปญ">
      <div className="cg-bar">
        <div className="cg-levels" role="tablist" aria-label="ระดับรายการ">
          {levels.map(([key, label, type], i) => (
            <button
              key={key}
              type="button"
              id={`cg-tab-${type}`}
              aria-label={label + " " + filtered.filter((n) => n.kind === type).length}
              role="tab"
              aria-selected={filters.tab === key}
              aria-controls="cg-list"
              tabIndex={filters.tab === key ? 0 : -1}
              onClick={() => switchLevel(key)}
              onKeyDown={(e) => {
                const next = e.key === "ArrowRight"
                  ? (i + 1) % 3
                  : e.key === "ArrowLeft"
                  ? (i + 2) % 3
                  : e.key === "Home"
                  ? 0
                  : e.key === "End"
                  ? 2
                  : null;
                if (next != null) {
                  e.preventDefault();
                  e.currentTarget.parentElement.children[next].focus();
                  switchLevel(levels[next][0]);
                }
              }}
            >
              {label}
              <span>{filtered.filter((n) => n.kind === type).length}</span>
            </button>
          ))}
        </div>
        <div className="cg-toolbar" hidden={!showTools && !picked.length}>
          <div className="cw-row">
            {picked.length > 0 && (
              <Button
                variant="primary" className="cw-btn"
                title="เปรียบเทียบ"
                aria-label={picked.length ? "เปรียบเทียบ " + picked.length + " รายการ" : "เปรียบเทียบ"}
                onClick={() => go("compare", { ids: picked, kind })}
              >
                <Columns2 size={15} />
                <span className="cd-compare-label">เปรียบเทียบ</span>
                {picked.length ? " (" + picked.length + ")" : ""}
              </Button>
            )}
            {showTools && (
              <Button
                className="cw-btn"
                aria-label={"คอลัมน์ " + (keys.length + 1)}
                title="ปรับคอลัมน์"
                onClick={() => onColumns(nouns.size === 1 ? [...nouns][0] : "ผลลัพธ์")}
              >
                <Columns3 size={15} />
                <span>คอลัมน์</span>
                <small>{keys.length + 1}</small>
              </Button>
            )}
          </div>
        </div>
      </div>
      {(filters.fc || filters.fs || picked.length > 0) && (
        <div className="cg-context">
          <div>
            {filters.fc && (
              <button
                type="button"
                className="cg-chip"
                aria-label="ล้างตัวกรองแคมเปญ"
                onClick={() => setFilters({ fc: "", fs: "" })}
              >
                {campaign?.name ?? "ไม่พบแคมเปญ"}
                <X size={12} />
              </button>
            )}
            {filters.fs && (
              <button
                type="button"
                className="cg-chip"
                aria-label="ล้างตัวกรองกลุ่ม"
                onClick={() => setFilters({ fs: "" })}
              >
                {group?.name ?? "ไม่พบกลุ่ม"}
                <X size={12} />
              </button>
            )}
            {picked.length > 0 && (
              <>
                <span>เลือก {picked.length} จาก 4 รายการ</span>
                <button className="cw-link" onClick={() => update({ picks: [] })}>ล้างที่เลือก</button>
              </>
            )}
          </div>
          <span className="cw-caption">{rows.length} รายการ</span>
        </div>
      )}
      {totals.length > 0 && (
        <div className="cw-budget-summary">
          {totals.map((t) => (
            <span key={t.currency}>
              ใช้ไป <strong>{metricText("spend", t.spend, t.currency)}</strong> จาก{" "}
              {metricText("daily", t.budget, t.currency)} · {metricText("usage", t.spend / t.budget)}{" "}
              <small>เฉพาะ {t.count} จาก {rows.length} รายการที่มีทั้งยอดและงบ</small>
            </span>
          ))}
        </div>
      )}
      <div id="cg-list" role="tabpanel" aria-labelledby={`cg-tab-${kind}`}>
        <div ref={listTop} />
        {rows.length && phone
          ? (
            <>
              {showTools && (
                <div className="cg-sort">
                  <ArrowDownUp size={15} aria-hidden="true" />
                  <Dropdown
                    options={sortOptions}
                    value={sort}
                    onChange={(key) => update({ sort: key, dir: ["name", "cpl", "linkCpc"].includes(key) ? "asc" : "desc" })}
                  />
                  <button
                    type="button"
                    className="cw-link"
                    onClick={() => update({ sort, dir: dir === "asc" ? "desc" : "asc" })}
                  >
                    {dirText}
                    {dir === "desc" ? <ArrowDown size={14} aria-hidden="true" /> : <ArrowUp size={14} aria-hidden="true" />}
                  </button>
                </div>
              )}
              <ol className="cg-cards" aria-label={"รายการ" + levelName}>
                {pager.pageItems.map(({ node, values, delta, incomplete, coverage }) => (
                  <li key={node.id} className={picked.includes(node.id) ? "is-picked" : ""}>
                    <div className="cg-card-head">
                      {nameBlock(node, incomplete, coverage)}
                      {keys.includes("status") && cellBody("status", node, values, delta)}
                    </div>
                    <dl className="cg-cells">
                      {keys.filter((k) =>
                        k !== "status"
                      ).map((k) => (
                        <div key={k}>
                          <dt>{labels[k]}</dt>
                          <dd>{cellBody(k, node, values, delta)}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ol>
            </>
          )
          : rows.length
          ? (
            <div className="cg-scroll" tabIndex={0} role="region" aria-label="ตารางเลื่อนแนวนอนได้">
              <table className="cg-table">
                <caption className="cg-sr">ผลงานระดับ{levelName}</caption>
                <thead>
                  <tr>
                    {header("name", levelName)}
                    {keys.map((k) => header(k, labels[k]))}
                  </tr>
                </thead>
                <tbody>
                  {pager.pageItems.map(({ node, values, delta, incomplete, coverage }) => {
                    return (
                      <tr key={node.id} className={picked.includes(node.id) ? "is-picked" : ""}>
                        <th scope="row">
                          {nameBlock(node, incomplete, coverage)}
                        </th>
                        {keys.map((k) => (
                          <td key={k} className={k === "status" ? "cg-status" : ""}>
                            {cellBody(k, node, values, delta)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
          : showAccountSpend && accountFacts.length ? (
            <p className="cw-caption">ช่วงนี้มีเฉพาะค่าใช้จ่ายที่ยังไม่แยกแคมเปญ</p>
          ) : (
            <div className="cx-empty">
              <h3>ไม่พบรายการตามตัวกรอง</h3>
              <p>ลองเปลี่ยนคำค้นหรือสถานะ</p>
              <button className="cx-action" onClick={() => setFilters({ q: "", status: "all", fc: "", fs: "" })}>
                ล้างตัวกรองรายการ
              </button>
            </div>
          )}
        {(rows.length > 0 || spend.length > 0) && (
          <p className="cg-foot">
            {rows.length > 0 && <span>{rows.length} รายการ</span>}
            {spend.map(({ currency, spend: listed, unassigned, period }) => (
              <span key={currency} className={unassigned == null ? undefined : "cg-spend-split"}>
                {unassigned == null ? <>{" · "}ใช้ไปรวม <strong>{metricText("spend", listed, currency)}</strong></> : <>
                  {listed != null && <span>ในตาราง <strong>{metricText("spend", listed, currency)}</strong></span>}
                  <span>ไม่แยกแคมเปญ{period && ` (${period})`} <strong>{metricText("spend", unassigned, currency)}</strong></span>
                  {listed != null && <span>ใช้ไปรวม <strong>{metricText("spend", listed + unassigned, currency)}</strong></span>}
                </>}
              </span>
            ))}
          </p>
        )}
        <Pagination
          pager={pager}
          sizes={SIZES}
          unit={levels.find((l) => l[2] === kind)[1]}
          onChange={() => scrollToList(listTop)}
        />
        {keys.includes("usage") && <small className="cw-caption">เทียบงบรายวันล่าสุดได้เมื่อเลือก 1 วัน</small>}
      </div>
    </section>
  );
}
