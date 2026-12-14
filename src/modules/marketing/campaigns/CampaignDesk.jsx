import { useMemo, useState } from "react";
import { ArrowLeft, Eye, History, LayoutGrid, ListChecks, ListTree, Search, Wallet, X } from "lucide-react";
import { Dropdown } from "../ui/Dropdown.jsx";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { AdsSourceNotice } from "../ads/AdsSourceControl.jsx";
import { adsErrorText } from "../ads/adsSyncMessages.js";
import { CampaignSettingsDialog } from "./CampaignSettingsDialog.jsx";
import { drillFilters, nodeWord } from "./campaignExplorer.js";
import { CampaignLedger } from "./CampaignLedger.jsx";
import { CampaignViews } from "./CampaignViews.jsx";
import { CampaignReview } from "./CampaignReview.jsx";
import { CampaignCompare } from "./CampaignCompare.jsx";
import { CampaignBreakdown } from "./CampaignBreakdown.jsx";
import { CampaignHistory } from "./CampaignHistory.jsx";
import { ColumnEditor } from "./CampaignControls.jsx";
import { kindOfTab, PRESETS } from "./campaignColumns.js";
import { DEFAULT_TABLE, PAGES, slotFor, useBook, viewColumns } from "./campaignPreferences.js";
import { fullPeriods, isAsset, periodPair, reviewItems, summarize } from "./campaignInsights.js";
import { settingChanges } from "./campaignProfiles.js";
import { adFactRows } from "../adsOverview.js";

const HOME = { page: "table", days: 3 };
const channels = ["Meta Ads", "Google Ads", "ChatGPT Ads"];
export function CampaignDesk(props) {
  const {
    storeKey,
    inventory,
    setIncludeHistory,
    v,
    filters,
    setFilters,
    ads,
    budgetFor,
    campaignMetaFor,
    reportControls,
    pendingReport,
    todayLocal,
    selected,
    detailOpen,
    onSelect,
    onClose,
    closedDetail,
  } = props;
  const { book, patch, failed } = useBook(storeKey);
  const [tableState, changeTable] = useState(DEFAULT_TABLE);
  const [active, setActive] = useState("");
  const [editor, edit] = useState(null);
  const [stack, navigate] = useState(() => props.observation
    ? [HOME, { page: "history", days: 7, detail: true, observation: props.observation }]
    : [HOME]);
  /* ช่องให้หน้าควรตรวจวางปุ่มบนหัว (เกณฑ์ · จำนวนวัน) และตัวกรองข้างช่องทาง ตามแบบ campaigns-review */
  const [headSlot, setHeadSlot] = useState(null);
  const [filterSlot, setFilterSlot] = useState(null);
  const route = stack.at(-1);
  const screen = route.page, table = screen === "table";
  const update = (fields) => navigate((old) => [...old.slice(0, -1), { ...old.at(-1), ...fields }]);
  const go = (page, options = {}) => {
    if (detailOpen) onClose();
    if (page === "history") setIncludeHistory(true);
    navigate((old) => [...old.slice(-8), { page, days: route.days || 3, ...options }]);
  };
  const back = () => navigate((old) => old.length > 1 ? old.slice(0, -1) : [HOME]);
  const kind = kindOfTab(filters.tab);
  const slot = slotFor(filters.channel, kind);
  const desk = { ...tableState, deltas: book.deltas[slot] ?? false };
  const quickBudget = table && route.budget && filters.period === "today" && kind === "campaign";
  const keys = quickBudget ? PRESETS.budget : viewColumns(book, filters.channel, kind, filters.columns);
  const changeScope = (fields) => {
    setFilters({ ...fields, fc: "", fs: "", ...closedDetail });
    changeTable({ ...desk, picks: [] });
    setActive("");
    if (!table) navigate([HOME, { page: screen, days: route.days, kind: route.kind }]);
    else if (route.budget) navigate([HOME]);
  };
  const periods = useMemo(() => fullPeriods(todayLocal, v.dataThrough, route.days), [todayLocal, v.dataThrough, route.days]);
  const pairs = useMemo(
    () => new Map([...inventory.index.values()].filter((n) => !isAsset(n)).map((n) => [n.id, periodPair(n, periods)])),
    [inventory, periods],
  );
  const events = useMemo(() => ["history", "review"].includes(screen) ? settingChanges(inventory, ads.metaBudgets) : [], [
    screen,
    inventory,
    ads.metaBudgets,
  ]);
  const stamp = [periods.from, periods.to, book.rules.cpl, book.rules.leads, book.rules.linkCpc, book.rules.min].join(":");
  const seen = book.seen[stamp] ?? {};
  const setSeen = (value) => {
    const recent = Object.entries(book.seen).filter(([k]) => k !== stamp).slice(-27);
    patch({ seen: { ...Object.fromEntries(recent), [stamp]: value } });
  };
  const reviewCount = reviewItems([...pairs.values()], book.rules, seen).filter((x) => !x.done).length;
  const comparePeriod = route.analysis ? periods : v;
  const reports = useMemo(
    () =>
      new Map(
        (route.ids ?? []).map((id) => inventory.index.get(id)).filter(Boolean).map(
          (n) => [n.id, summarize(adFactRows(n.cards, comparePeriod.range))],
        ),
      ),
    [inventory, route.ids, comparePeriod.range],
  );
  const saveColumns = (selection, deltas) => {
    if (quickBudget) update({ budget: false });
    patch({ columns: { ...book.columns, [slot]: selection }, deltas: { ...book.deltas, [slot]: deltas } });
  };
  const load = ({ view, id }) => {
    const { route: r, table: tab, filters: f } = view;
    if (r.page === "history") setIncludeHistory(true);
    const loadSlot = slotFor(f.channel, kindOfTab(f.tab));
    patch({
      columns: { ...book.columns, [loadSlot]: view.keys },
      deltas: { ...book.deltas, [loadSlot]: tab.deltas },
      rules: r.page === "review" ? view.rules : book.rules,
    });
    setFilters({ ...f, ...closedDetail }, { push: true });
    navigate(r.page === "table" ? [HOME] : [HOME, r]);
    changeTable(tab);
    setActive(id);
  };
  const changePage = (page, options = {}) =>
    go(page, { ...options, analysis: ["review", "breakdown"].includes(screen) || !!route.analysis });
  const shared = { inventory, route, update, go: changePage, periods, onOpen: onSelect, pairs };
  const scopedPeriod = ["review", "breakdown"].includes(screen) || (screen === "compare" && route.analysis);
  /* แยกผลต่างตามแบบ: ชื่อแคมเปญเป็นหัวหน้าเอง · ไม่มีชิปช่องทาง/แบรนด์ (เลือกแคมเปญจากหัวแทน) */
  const ownHead = screen === "breakdown";
  /* แยกผลต่างกับเปรียบเทียบตามแบบ: ไม่มีชิปช่องทาง/แบรนด์/ประวัติบนหัว (เลือกรายการจากในหน้าเอง) */
  const bare = ownHead || screen === "compare";
  const firstPick = screen === "compare" && inventory.index.get(route.ids?.[0]);
  const reviewing = screen === "review";
  const other = v.channelList.filter((c) => !channels.includes(c));
  const current = { route, filters, keys, table: desk, rules: book.rules };
  const loading = v.loading || v.loadError;
  const { snapshot } = props;
  const home = () => {
    if (route.previous) {
      setFilters({ ...route.previous.filters, ...closedDetail });
      changeTable(route.previous.desk);
      setActive(route.previous.active);
    } else setActive("");
    navigate([HOME]);
  };
  const todayBudget = () => {
    if (quickBudget) {
      home();
      return;
    }
    navigate([{ ...HOME, budget: true, previous: { filters, desk, active } }]);
    setActive("");
    changeTable(DEFAULT_TABLE);
    setFilters({ period: "today", tab: "", fc: "", fs: "", status: "active", q: "", ...closedDetail });
  };
  return (
    <main className="aw cx">
      <div inert={detailOpen || editor ? true : undefined} aria-hidden={detailOpen || editor ? true : undefined}>
        <CampaignViews
          {...{ book, patch, current, active, setActive, onLoad: load }}
          note={
            <span className="cw-note">
              <Eye size={14} aria-hidden="true" />อ่านอย่างเดียว{ads.source === "mock" && " · ข้อมูลตัวอย่าง"}
            </span>
          }
        >
          <button aria-pressed={screen === "review"} onClick={() => screen !== "review" && go("review")}>
            <ListChecks size={15} aria-hidden="true" />ควรตรวจ <b>{reviewCount}</b>
          </button>
          <button
            aria-pressed={screen === "breakdown"}
            onClick={() => screen !== "breakdown" && go("breakdown", { item: inventory.roots.find((n) => n.c === filters.fc)?.id })}
          >
            <ListTree size={15} aria-hidden="true" />แยกผลต่าง
          </button>
          <button className="cw-budget" aria-pressed={!!quickBudget} onClick={todayBudget}>
            <Wallet size={15} aria-hidden="true" />งบวันนี้
          </button>
        </CampaignViews>
        <header className="cx-topbar">
          <div>
            {!table && (
              <button className="cw-link" onClick={back}>
                <ArrowLeft size={15} />กลับ{stack.length < 2 || stack.at(-2)?.page === "table" ? "ตาราง" : PAGES[stack.at(-2).page]}
              </button>
            )}
            {!ownHead && <h1>{PAGES[screen]}{firstPick ? nodeWord(firstPick) : ""}</h1>}
            {reviewing && <p className="cx-sub">{periods.label} เทียบกับ {periods.previous} · ไม่รวมวันนี้</p>}
            {!bare && !reviewing && v.brands.length > 1 && (
              <Dropdown
                ariaLabel="กรองแบรนด์"
                value={v.selectedBrand}
                options={[["all", "ทุกแบรนด์"], ...v.brands.map((b) => [b.id, b.name])]}
                onChange={(brand) => changeScope({ brand })}
              />
            )}
          </div>
          <div className="cx-period">
            {reviewing && <div className="cg-slot" ref={setHeadSlot} />}
            {!bare && !reviewing && screen !== "history" && (
              <button className="cw-btn" aria-pressed={screen === "history"} onClick={() => screen !== "history" && go("history")}>
                <History size={15} aria-hidden="true" />ประวัติ
              </button>
            )}
            {(table || screen === "compare" && !scopedPeriod) && reportControls}
          </div>
        </header>
        <AdsSourceNotice ads={ads} todayOnly={filters.period === "today" && !scopedPeriod} />
        {snapshot.failed && (
          <p className="cw-caption" role="alert">
            โหลดการตั้งค่าล่าสุดไม่ได้ ยังดูรายงานได้ <button className="cw-link" onClick={snapshot.retry}>ลองอีกครั้ง</button>
          </p>
        )}
        {snapshot.pending && <p className="cw-caption" role="status">กำลังโหลดการตั้งค่าทั้งสามระดับ…</p>}
        {failed && <p role="alert">เบราว์เซอร์ไม่อนุญาตให้บันทึก ใช้งานต่อได้จนกว่าจะปิดหน้า</p>}
        {!bare && (
        <div className="cg-page-controls">
          <div className="cw-platforms" role="group" aria-label="ช่องทางโฆษณา">
            {["all", ...channels].map((ch) => (
              <button
                key={ch}
                aria-label={ch === "all" ? "ทุกช่องทาง" : ch}
                aria-pressed={filters.channel === ch}
                onClick={() => changeScope({ channel: ch })}
              >
                {ch === "all" ? <LayoutGrid size={15} /> : <PlatformIcon channel={ch} size={16} />}
                {/* มือถือใช้ชื่อสั้นตามแบบ: ทั้งหมด · Meta · Google · ChatGPT */}
                <span className="cw-ch-long">{ch === "all" ? "ทุกช่องทาง" : ch}</span>
                <span className="cw-ch-short">{ch === "all" ? "ทั้งหมด" : ch.replace(/ Ads$/, "")}</span>
              </button>
            ))}
            {!!other.length && (
              <Dropdown
                ariaLabel="ช่องทางอื่น"
                options={other.map((p) => [p, p])}
                value={filters.channel}
                placeholder="อื่น ๆ"
                onChange={(channel) => changeScope({ channel })}
              />
            )}
          </div>
          {reviewing && (
            <div className="cg-page-filters">
              {v.brands.length > 1 && (
                <Dropdown
                  ariaLabel="กรองแบรนด์"
                  value={v.selectedBrand}
                  options={[["all", "ทุกแบรนด์"], ...v.brands.map((b) => [b.id, b.name])]}
                  onChange={(brand) => changeScope({ brand })}
                />
              )}
              <div className="cg-slot" ref={setFilterSlot} />
            </div>
          )}
          {table && (
            <label className="cx-search cg-search">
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
          )}
        </div>
        )}
        {table && pendingReport}
        {v.loadError
          ? (
            <div className="cx-empty" role="alert">
              <h2>โหลดข้อมูลแคมเปญไม่สำเร็จ</h2>
              <p>{adsErrorText(ads.pilot?.error, null)}</p>
              <button className="cx-action" onClick={ads.reload}>ลองใหม่</button>
            </div>
          )
          : v.loading || (snapshot.pending && !inventory.roots.length)
          ? <div className="cx-empty" role="status">กำลังโหลดแคมเปญ…</div>
          : !inventory.roots.length
          ? (
            <div className="cx-empty">
              <h2>ยังไม่มีรายการ{filters.channel !== "all" ? "จาก " + filters.channel : ""}ในข้อมูลที่โหลดไว้</h2>
              <p>ลองเปลี่ยนแบรนด์หรือช่องทางโฆษณา</p>
              <button className="cw-btn" onClick={() => changeScope({ channel: "all", brand: "all" })}>ดูทุกช่องทาง</button>
            </div>
          )
          : (
            <>
              <div hidden={!table}>
                <CampaignLedger
                  {...{ inventory, v, filters, setFilters, onOpen: onSelect, budgetFor, campaignMetaFor, desk, keys, go: changePage }}
                  update={(fields) => changeTable({ ...desk, ...fields })}
                  onColumns={edit}
                  statusControl={
                    <Dropdown
                      ariaLabel="สถานะ"
                      options={[["all", "ทุกสถานะ"], ["active", "ใช้งาน"], ["paused", "ไม่ได้ใช้งาน"]]}
                      value={filters.status}
                      onChange={(status) => setFilters({ status })}
                    />
                  }
                />
              </div>
              {screen === "review" && (
                <CampaignReview
                  {...shared}
                  {...{
                    seen,
                    setSeen,
                    events,
                    slots: { head: headSlot, filters: filterSlot },
                    rules: book.rules,
                    saveRules: (rules) => patch({ rules }),
                  }}
                />
              )}
              {screen === "compare" && (
                <>
                  {scopedPeriod && <p className="cw-caption">ผลงาน {periods.label} · เฉพาะวันเต็ม</p>}
                  <CampaignCompare {...shared} {...{ reports, budgetFor, campaignMetaFor }} />
                </>
              )}
              {screen === "breakdown" && <CampaignBreakdown {...shared} />}
              {screen === "history" && <CampaignHistory {...shared} events={events} through={periods.to} />}
            </>
          )}
      </div>
      {editor && (
        <ColumnEditor
          channel={filters.channel}
          kind={kind}
          keys={keys}
          noun={editor}
          showDeltas={desk.deltas}
          onSave={(list, deltas) => {
            saveColumns(list, deltas);
            edit(null);
          }}
          onClose={() => edit(null)}
        />
      )}
      {detailOpen && !loading && (
        <CampaignSettingsDialog
          {...{ inventory, selected, filters, budgetFor, campaignMetaFor, onSelect, onClose }}
          v={scopedPeriod ? { ...v, range: periods.range, prevRange: periods.prevRange, compareLabel: "ช่วงก่อนหน้า" } : v}
          reportControls={scopedPeriod ? <span>{periods.label} เทียบกับ {periods.previous}</span> : reportControls}
          pendingReport={scopedPeriod ? null : pendingReport}
          mediaFailed={ads.pilot?.mediaFailed}
          onView={(view) => setFilters({ view })}
          go={changePage}
          onDrill={(node) => {
            update({ picks: [] });
            setFilters({ ...closedDetail, ...drillFilters(node) }, { push: true });
          }}
        />
      )}
    </main>
  );
}
