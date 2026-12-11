import { useMemo, useRef } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Columns2, Columns3, ListTree, Search, SlidersHorizontal, X } from "lucide-react";
import { Pagination } from "../ui/Pagination.jsx";
import { usePagination } from "../ui/usePagination.js";
import { scrollToList } from "../ui/pagination.js";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { nodeWord } from "./campaignExplorer.js";
import { columnLabels, kindOfTab, ledgerRow, sortRows, usageByCurrency } from "./campaignColumns.js";
import { isAsset, metricText, resultName, signedPct } from "./campaignInsights.js";

const SIZES = [20, 50, 100];
const TAB = { campaign: "", adset: "adset", ad: "ad" };
function matches(node, f) {
  if (f.fc && node.c !== f.fc || f.fs && node.kind !== "campaign" && node.s !== f.fs) return false;
  if (f.status !== "all" && node.status.on !== (f.status === "active")) return false;
  const q = f.q.trim().toLocaleLowerCase();
  if (!q) return true;
  for (let n = node; n; n = n.parent) {
    if ([n.name, n.externalId, n.brand, n.platform].filter(Boolean).join(" ").toLocaleLowerCase().includes(q)) return true;
  }
  return false;
}
export function CampaignLedger(
  { inventory, v, filters, setFilters, onOpen, budgetFor, campaignMetaFor, desk, update, keys, onColumns, go },
) {
  const listTop = useRef(null);
  const kind = kindOfTab(filters.tab);
  const { fc, fs, status, q } = filters;
  const filtered = useMemo(() => [...inventory.index.values()].filter((n) => matches(n, { fc, fs, status, q })), [
    inventory,
    fc,
    fs,
    status,
    q,
  ]);
  const campaign = inventory.roots.find((n) => n.c === filters.fc);
  const group = campaign?.children.find((n) => n.kind === "adset" && n.s === filters.fs);
  const levels = [["", "แคมเปญ", "campaign"], [
    "adset",
    campaign?.pmax ? "กลุ่มชิ้นงาน" : filters.channel === "Meta Ads" ? "ชุดโฆษณา" : "กลุ่มโฆษณา",
    "adset",
  ], ["ad", campaign?.pmax ? "ชิ้นงาน" : "แอด", "ad"]];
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
  const labels = columnLabels(nouns.size === 1 ? [...nouns][0] : "ผลลัพธ์");
  const picked = (desk.picks || []).filter((id) => inventory.index.get(id)?.kind === kind);
  const toggle = (node) => update({ picks: picked.includes(node.id) ? picked.filter((id) => id !== node.id) : [...picked, node.id] });
  const switchLevel = (tab) => {
    update({ picks: [] });
    setFilters({ tab, ...(!tab ? { fc: "", fs: "" } : tab === "adset" ? { fs: "" } : {}) }, { push: true });
  };
  const drill = (node) => {
    update({ picks: [] });
    setFilters({ tab: TAB[node.children[0].kind], fc: node.c, fs: node.kind === "adset" ? node.s : "", q: "" }, { push: true });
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
  return (
    <section className="cg" aria-label="ตารางผลงานแคมเปญ">
      <div className="cg-toolbar">
        <label className="cx-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label="ค้นหาในตาราง"
            placeholder="ค้นหาชื่อหรือ ID"
            value={filters.q}
            onChange={(e) => setFilters({ q: e.target.value })}
          />
          {filters.q && (
            <button type="button" aria-label="ล้างคำค้นในตาราง" onClick={() => setFilters({ q: "" })}>
              <X size={14} />
            </button>
          )}
        </label>
        <div className="cw-row">
          <button
            className="cw-btn"
            title="เปรียบเทียบ"
            aria-label={picked.length ? "เปรียบเทียบ " + picked.length + " รายการ" : "เปรียบเทียบ"}
            onClick={() => go("compare", { ids: picked, kind })}
          >
            <Columns2 size={15} />
            <span>เปรียบเทียบ</span>
            {picked.length ? " (" + picked.length + ")" : ""}
          </button>
          <button
            className="cw-btn"
            aria-label={"คอลัมน์ " + (keys.length + 1)}
            title="ปรับคอลัมน์"
            onClick={() => onColumns(nouns.size === 1 ? [...nouns][0] : "ผลลัพธ์")}
          >
            <Columns3 size={15} />
            <span>คอลัมน์</span>
            <small>{keys.length + 1}</small>
          </button>
        </div>
      </div>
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
      <div className={"cg-context" + (!filters.fc && !filters.fs && !picked.length ? " is-hint" : "")}>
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
            <button type="button" className="cg-chip" aria-label="ล้างตัวกรองกลุ่ม" onClick={() => setFilters({ fs: "" })}>
              {group?.name ?? "ไม่พบกลุ่ม"}
              <X size={12} />
            </button>
          )}
          {picked.length
            ? (
              <>
                <span>เลือก {picked.length} จาก 4 รายการ</span>
                <button className="cw-link" onClick={() => update({ picks: [] })}>ล้างที่เลือก</button>
              </>
            )
            : <span>กดชื่อเพื่อดูการตั้งค่า · เลือก 2–4 รายการเพื่อเปรียบเทียบ{desk.deltas && v.compareLabel && " · % เทียบ" + v.compareLabel}
            </span>}
        </div>
        <span className="cw-caption">{rows.length} รายการ</span>
      </div>
      {totals.length > 0 && (
        <div className="cw-budget-summary">
          {totals.map((t) => (
            <span key={t.currency}>
              ใช้ไป <strong>{metricText("spend", t.spend, t.currency)}</strong> จาก {metricText("daily", t.budget, t.currency)} ·{" "}
              {metricText("usage", t.spend / t.budget)} <small>เฉพาะ {t.count} จาก {rows.length} รายการที่มีทั้งยอดและงบ</small>
            </span>
          ))}
        </div>
      )}
      <div id="cg-list" role="tabpanel" aria-labelledby={`cg-tab-${kind}`}>
        <div ref={listTop} />
        {rows.length
          ? (
            <div className="cg-scroll" tabIndex={0} role="region" aria-label="ตารางเลื่อนแนวนอนได้">
              <table className="cg-table">
                <caption className="cg-sr">ผลงานระดับ{levels.find((l) => l[2] === kind)[1]}</caption>
                <thead>
                  <tr>
                    {header("name", levels.find((l) => l[2] === kind)[1])}
                    {keys.map((k) => header(k, labels[k]))}
                    <th scope="col">ผลต่าง</th>
                  </tr>
                </thead>
                <tbody>
                  {pager.pageItems.map(({ node, values, delta, incomplete }) => {
                    const path = [
                      node.brand,
                      node.kind === "campaign" ? node.platform : node.campaign.name,
                      node.parent?.kind === "adset" && node.parent.name,
                    ].filter(Boolean).join(" · ");
                    return (
                      <tr key={node.id} className={picked.includes(node.id) ? "is-picked" : ""}>
                        <th scope="row">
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
                                {node.name}
                                <SlidersHorizontal size={12} />
                              </button>
                              <small title={path}>{path}</small>
                              {node.snapshots[0]?.example && <small>ตัวอย่างการตั้งค่า</small>}
                              {incomplete && <small className="cg-incomplete">ข้อมูลผลงานยังไม่ครบ</small>}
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
                              {isAsset(node) && <small>ดูผลที่กลุ่มชิ้นงาน</small>}
                            </div>
                          </div>
                        </th>
                        {keys.map((k) => (
                          <td key={k} className={k === "status" ? "cg-status" : ""}>
                            {k === "status"
                              ? (
                                <span className={`cx-status${node.status.on ? " is-on" : ""}`}>
                                  <i />
                                  {node.status.label}
                                </span>
                              )
                              : (
                                <span className="cw-value" title={typeof values[k] === "string" ? values[k] : undefined}>
                                  {metricText(k, values[k], node.currency)}
                                </span>
                              )}
                            {k === "daily" && values.fromGroups && <small>รวมงบชุดที่เปิด</small>}
                            {k === "leads" && nouns.size > 1 && <small>{resultName(node)}</small>}
                            {desk.deltas && delta[k] != null && <small title={`เทียบ${v.compareLabel}`}>{signedPct(delta[k])}</small>}
                          </td>
                        ))}
                        <td>
                          <button
                            type="button"
                            className="cw-icon"
                            title="แยกผลต่าง"
                            aria-label={`แยกผลต่าง ${node.name}`}
                            onClick={() => go("breakdown", { item: node.id })}
                          >
                            <ListTree size={17} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
          : (
            <div className="cx-empty">
              <h3>ไม่พบรายการตามตัวกรอง</h3>
              <p>ลองเปลี่ยนคำค้น สถานะ หรือแคมเปญที่กรองไว้</p>
              <button className="cx-action" onClick={() => setFilters({ q: "", status: "all", fc: "", fs: "" })}>
                ล้างตัวกรองรายการ
              </button>
            </div>
          )}
        <Pagination pager={pager} sizes={SIZES} unit={levels.find((l) => l[2] === kind)[1]} onChange={() => scrollToList(listTop)} />
        {keys.includes("usage") && <small className="cw-caption">สัดส่วนเทียบงบรายวันล่าสุด แสดงเมื่อเลือกช่วง 1 วันเท่านั้น</small>}
      </div>
    </section>
  );
}
