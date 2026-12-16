import { Button, IconButton, SearchField } from "../../../foundation/design/controls.jsx";
import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, History, LayoutGrid, ListChecks, SlidersHorizontal } from "lucide-react";
import { Dropdown } from "../ui/Dropdown.jsx";
import { useMediaQuery } from "../ui/useMediaQuery.js";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { BrandMark } from "../ads/BrandMark.jsx";
import { AdsSourceNotice } from "../ads/AdsSourceControl.jsx";
import { adsErrorText } from "../ads/adsSyncMessages.js";
import { periodRange, shiftDay } from "../adsScope.js";
import { CampaignSettingsDialog } from "./CampaignSettingsDialog.jsx";
import { drillFilters, matchesFilters, nodeWord } from "./campaignExplorer.js";
import { CampaignLedger } from "./CampaignLedger.jsx";
import { CampaignViews } from "./CampaignViews.jsx";
import { ReviewRules } from "./CampaignReview.jsx";
import { CampaignCompare } from "./CampaignCompare.jsx";
import { CampaignBreakdown } from "./CampaignBreakdown.jsx";
import { CampaignHistory } from "./CampaignHistory.jsx";
import { ColumnEditor } from "./CampaignControls.jsx";
import { kindOfTab, PRESETS } from "./campaignColumns.js";
import { DEFAULT_TABLE, PAGES, slotFor, useBook, viewColumns } from "./campaignPreferences.js";
import { panelFields, useCampaignNavigation } from "./campaignNavigation.js";
import { isAsset, periodPair, spanText, summarize } from "./campaignInsights.js";
import { settingChanges } from "./campaignProfiles.js";
import { adFactRows } from "../adsOverview.js";
import { useOptimizeTeam } from "../optimize/useOptimizeTeam.js";
import { teamEvents } from "../optimize/changeTracking.js";
import { optimizeDefaults } from "../optimize/activeComparison.js";
import { DEFAULT_RULES } from "./campaignInsights.js";
import { OptimizeView } from "../optimize/OptimizeView.jsx";
import "./campaignWorkspace.css";

const channels = ["Meta Ads", "Google Ads", "ChatGPT Ads"];
const statusOptions = [["all", "ทุกสถานะ"], ["active", "ใช้งาน"], ["paused", "ไม่ได้ใช้งาน"]];
const channelOptions = [["all", "ทุกช่องทาง"], ...channels.map((c) => [c, c])];

function ChannelFilter({ channel, list, change }) {
  const other = list.filter((c) => !channels.includes(c));
  return (
    <div className="cw-platforms" role="group" aria-label="ช่องทางโฆษณา">
      {channelOptions.map(([ch, label]) => (
        <button
          key={ch}
          aria-label={label}
          aria-pressed={channel === ch}
          onClick={() => change({ channel: ch })}
        >
          {ch === "all" ? <LayoutGrid size={15} /> : <PlatformIcon channel={ch} size={16} />}
          <span className="cw-ch-long">{label}</span>
          <span className="cw-ch-short">{ch === "all" ? "ทั้งหมด" : ch.replace(/ Ads$/, "")}</span>
        </button>
      ))}
      {!!other.length && (
        <Dropdown
          ariaLabel="ช่องทางอื่น"
          options={other.map((p) => [p, p])}
          value={channel}
          placeholder="อื่น ๆ"
          onChange={(channel) => change({ channel })}
        />
      )}
    </div>
  );
}

export function CampaignDesk(props) {
  const {
    storeKey,
    inventory,
    sources,
    snapshot,
    examples,
    v,
    filters,
    setFilters,
    ads,
    budgetFor,
    campaignMetaFor,
    renderReportControls,
    pendingReport,
    todayLocal,
    selected,
    detailOpen,
    closedDetail,
    w,
  } = props;
  const { book, patch, failed } = useBook(storeKey);
  const [tableState, changeTable] = useState(DEFAULT_TABLE);
  const [active, setActive] = useState("");
  const [editor, edit] = useState(null);
  const [rulesHost, editRules] = useState(null);
  const deskRoot = useRef(null);
  const [showFilters, toggleFilters] = useState(false);
  const phone = useMediaQuery("(max-width: 680px)");
  const narrow = useMediaQuery("(max-width: 950px)");
  const { route, update, changePage, back, parent, onSelect, onClose } =
    useCampaignNavigation(filters, setFilters, closedDetail);
  const screen = route.page, table = screen === "table", optimizing = screen === "optimize";
  const main = table || optimizing;
  const reading = optimizing && narrow && route.detail && !!route.item && !v.loadError;
  const kind = kindOfTab(filters.tab);
  const slot = slotFor(filters.channel, kind);
  const desk = { ...tableState, deltas: book.deltas[slot] ?? false };
  const quickBudget = table && route.budget && filters.period === "today" && kind === "campaign";
  const keys = quickBudget ? PRESETS.budget : viewColumns(book, filters.channel, kind, filters.columns);
  const { fc, fs, q, status } = filters;
  const filtered = useMemo(() => [...inventory.index.values()].filter((n) => matchesFilters(n, { fc, fs, q, status })), [
    inventory,
    fc,
    fs,
    q,
    status,
  ]);
  const scoped = useMemo(() => filtered.filter((n) => n.kind === kind), [filtered, kind]);
  const campaign = inventory.roots.find((n) => n.c === fc);
  const subgroup = campaign?.children.find((n) => n.kind === "adset" && n.s === fs);
  const changeScope = (fields, focusItem = "", { push = !!focusItem, bucket } = {}) => {
    const accountChange = "channel" in fields || "brand" in fields;
    setFilters({
      ...fields,
      ...(accountChange ? { fc: "", fs: "" } : {}),
      ...closedDetail,
      ...panelFields({ page: screen, sort: route.sort, bucket, ...(optimizing && !focusItem ? { mode:route.mode } : {}),
        ...(quickBudget ? { budget: true } : {}),
        ...(focusItem ? { item:focusItem, detail:true } : {}) }),
    }, { push });
    changeTable({ ...desk, picks: [] });
    setActive("");
  };
  // The same calendar drives the table, review rules, drill-down and recommendations.
  const periods = useMemo(() => ({
    from: w.start,
    to: w.end,
    days: w.days,
    prevFrom: w.before,
    prevTo: w.until,
    label: spanText(w.start, w.end),
    previous: spanText(w.before, w.until),
    range: periodRange("custom", w.start, w.end),
    prevRange: periodRange("custom", w.before, w.until),
  }), [w]);
  const pairs = useMemo(() => {
    if ((!optimizing && screen !== "breakdown") || !w.days || w.invalid) return new Map();
    return new Map([...inventory.index.values()].filter((n) => !isAsset(n)).map((n) => [n.id, periodPair(n, periods)]));
  }, [inventory, periods, optimizing, screen, w]);
  const team = useOptimizeTeam(ads.source === "meta_pilot", w, optimizing || screen === "history");
  const manual = useMemo(() => teamEvents(inventory, team?.actions), [inventory, team?.actions]);
  const events = useMemo(() => screen === "history" ? [...manual, ...settingChanges(inventory, ads.metaBudgets)]
    .sort((a,b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at)) : [], [
    manual,
    screen,
    inventory,
    ads.metaBudgets,
  ]);
  const stampFor = (rules) => [
    periods.from,
    periods.to,
    periods.prevFrom,
    periods.prevTo,
    rules.cpl,
    rules.leads,
    rules.linkCpc,
    rules.min,
  ].join(":");
  const rulesNow = team ? team.rules ?? DEFAULT_RULES : book.rules;
  const stamp = stampFor(rulesNow);
  const seen = team ? {} : book.seen[stamp] ?? {};
  const setSeen = (value) => {
    const recent = Object.entries(book.seen).filter(([k]) => k !== stamp).slice(-27);
    patch({ seen: { ...Object.fromEntries(recent), [stamp]: value } });
  };
  const analysis = optimizing || screen === "breakdown" || (screen === "compare" && route.analysis);
  const reportControls = renderReportControls(analysis);
  const reportRange = analysis ? periods.range : v.range;
  const reports = new Map(
    (route.ids ?? []).map((id) => inventory.index.get(id)).filter(Boolean)
      .map((n) => [n.id, summarize(adFactRows(n.cards, reportRange))]),
  );
  const load = ({ view, id }) => {
    const { route: r, table: tab, filters: f } = view;
    const loadSlot = slotFor(f.channel, kindOfTab(f.tab));
    patch({
      columns: { ...book.columns, [loadSlot]: view.keys },
      deltas: { ...book.deltas, [loadSlot]: tab.deltas },
      rules: r.page === "optimize" ? view.rules : book.rules,
    });
    setFilters({ ...f, ...closedDetail, ...panelFields(r) }, { push: true });
    changeTable(tab);
    setActive(id);
  };
  const go = (page, options = {}) =>
    changePage(page, { ...options, ...(page === "compare" && analysis ? { analysis: true } : {}) });
  const shared = { inventory, route, update, go, periods, onOpen: onSelect, pairs };
  const firstPick = screen === "compare" && inventory.index.get(route.ids?.[0]);
  const current = { route, filters, keys, table: desk, rules: book.rules };
  const loading = v.loading || v.loadError;
  const previous = useRef(null);
  const lastAnalysis = useRef(null);
  const tableCalendar = useRef(null);
  const scopeKey = (state, periodStamp) => JSON.stringify([filters.brand, filters.channel, kind, fc, fs, q, state, periodStamp]);
  const switchMode = (next) => {
    if (next === screen) return;
    const { period, compare, from, to, optRange } = filters;
    const calendar = { period, compare, from, to, status, optRange };
    if (optimizing) {
      const restore = optRange && tableCalendar.current;
      const key = restore ? scopeKey(restore.calendar.status, restore.stamp) : scopeKey(status, stamp);
      lastAnalysis.current = { key, route, calendar };
      changePage(next, {}, restore ? restore.calendar : {});
      return;
    }
    tableCalendar.current = { stamp, calendar };
    const saved = lastAnalysis.current?.key === scopeKey(status, stamp) ? lastAnalysis.current : null;
    // Keep a custom table range and a return to an existing analysis intact.
    const initial = period === "mtd" && (loading || snapshot.pending || scoped.some(n => n.status.on === true))
      ? optimizeDefaults(filters, todayLocal) : {};
    changePage(next, saved?.route, saved?.calendar ?? initial);
  };
  const todayBudget = () => {
    if (quickBudget) {
      const saved = previous.current;
      previous.current = null;
      if (saved) {
        setFilters({ ...saved.filters, ...closedDetail, ...panelFields(saved.route) });
        changeTable(saved.desk);
        setActive(saved.active);
      } else back();
      return;
    }
    previous.current = { filters, route, desk, active };
    changePage("table", { budget: true }, { period: "today", tab: "", fc: "", fs: "", status: "active", q: "" });
    setActive("");
    changeTable(DEFAULT_TABLE);
  };
  const brand = v.brands.find((b) => b.id === v.selectedBrand);
  const compactTools = optimizing ? narrow || phone : phone;
  const showTools = !compactTools || showFilters;
  const hasQueue = !loading && !(snapshot.pending && !inventory.roots.length) && !w.invalid;
  const rulesOpen = optimizing && !!rulesHost;
  const selectedReason = (rules) => rules[route.reason] ? route.reason : "";
  // ใช้คิวเดียวกับหน้า Optimize สำหรับตัวอย่างเกณฑ์ แต่เปิดกล่องนอกส่วนที่เป็น inert
  const renderRules = (preview) => createPortal(
    <ReviewRules
      team={team}
      rules={rulesNow}
      preview={preview && ((draft) => preview({
        rules: draft,
        seen: team ? {} : book.seen[stampFor(draft)] ?? {},
        route: { ...route, reason: selectedReason(draft) },
      }))}
      close={() => editRules(null)}
      onSave={async (rules, version) => {
        if (team) {
          if (!await team.refresh("rules", { rules, version })) return;
        } else patch({ rules });
        editRules(null);
        update({ item: "", detail: false, reason: selectedReason(rules) });
      }}
    />,
    rulesHost,
  );
  const activeFilters = [
    optimizing && (route.level || route.reason) && "เกณฑ์ทีม",
    filters.channel !== "all" && filters.channel,
    status !== "all" &&
    statusOptions.find(([k]) => k === status)?.[1],
    q,
  ].filter(Boolean);
  const targetedHistory = screen === "history" && (route.observation !== undefined || !!route.event);
  const accountFacts = useMemo(() => adFactRows(inventory.accountCards ?? [], v.range), [inventory.accountCards, v.range]);
  const noScope = !inventory.roots.length && !(table && accountFacts.length) && !optimizing && !targetedHistory;
  const invalidBrand = filters.brand !== "all" && filters.brand !== v.selectedBrand;
  const yesterday = shiftDay(todayLocal, -1);
  const openHistory = () => {
    go("history", { scoped: !!(fc || fs || q || filters.tab || status !== "all") });
  };
  if (invalidBrand) {
    return (
      <main className="aw cx cd">
        <div className="cx-empty">
          <h1>ไม่พบแบรนด์นี้ในขอบเขตที่เข้าถึงได้</h1>
          <Button
            className="cw-btn"
            onClick={() =>
              setFilters({ ...closedDetail, ...panelFields({ page: "table" }), brand: "all", fc: "", fs: "", tab: "" })}
          >
            ดูแบรนด์ที่เข้าถึงได้
          </Button>
        </div>
      </main>
    );
  }
  return (
    <main ref={deskRoot} className={"aw cx cd" + (optimizing ? " ox" : "")}>
      <div
        inert={detailOpen || editor || rulesOpen ? true : undefined}
        aria-hidden={detailOpen || editor || rulesOpen ? true : undefined}
      >
        {!reading && (
          <>
            <header className="cx-topbar">
              <div>
                {!main && (
                  <button className="cw-link" onClick={back}>
                    <ArrowLeft size={15} />กลับ{parent === "Optimize แอด" ? " " : ""}
                    {parent}
                  </button>
                )}
                {screen !== "breakdown" && <h1>{main ? "แคมเปญ" : PAGES[screen]}{firstPick ? nodeWord(firstPick) : ""}</h1>}
                {main && v.brands.length > 1 && (
                  <Dropdown
                    ariaLabel="กรองแบรนด์"
                    value={v.selectedBrand}
                    options={[["all", "ทุกแบรนด์"], ...v.brands.map((b) => [b.id, b.name])]}
                    display={brand
                      ? (
                        <span className="cd-brand">
                          <BrandMark brand={brand} size={19} />
                          {brand.name}
                        </span>
                      )
                      : undefined}
                    onChange={(brand) => changeScope({ brand })}
                  />
                )}
                {main && v.brands.length === 1 && (
                  <span className="cd-brand">
                    <BrandMark brand={v.brands[0]} size={19} />
                    {v.brands[0].name}
                  </span>
                )}
                {!main && brand && (
                  <span className="cd-brand">
                    <BrandMark brand={brand} size={19} />
                    {brand.name}
                  </span>
                )}
              </div>
              <div className="cx-period">
                {main && !phone && (
                  <Button className="cw-btn" onClick={openHistory}>
                    <History size={15} />ประวัติ
                  </Button>
                )}
                {screen !== "history" && reportControls}
                {main && compactTools && (
                  <IconButton
                    className="cw-icon cd-toggle"
                    aria-expanded={showFilters}
                    label="ตัวกรอง"
                    onClick={() => toggleFilters(!showFilters)}
                  >
                    <SlidersHorizontal size={16} />
                    {activeFilters.length || ""}
                  </IconButton>
                )}
                <CampaignViews
                  {...{ book, patch, current, active, setActive, onLoad: load, todayBudget, quickBudget }}
                  history={main && phone ? openHistory : null}
                />
              </div>
            </header>
            {main && (
              <>
                <div className="cd-controls">
                  <div className="cw-segment cd-mode" role="group" aria-label="พื้นที่ทำงาน">
                    <button aria-pressed={table} onClick={() => switchMode("table")}>ตาราง</button>
                    <button aria-pressed={optimizing} onClick={() => switchMode("optimize")}>
                      <ListChecks size={16} />Optimize แอด
                    </button>
                  </div>
                  {showTools && (
                    <>
                      <ChannelFilter list={v.channelList} channel={filters.channel} change={changeScope} />
                      <SearchField className="cx-search cg-search" label="ค้นหาในตาราง" clearLabel="ล้างคำค้นในตาราง"
                        placeholder="ค้นหาชื่อหรือ ID" value={q} onChange={(value) => changeScope({ q: value })} />
                      <Dropdown
                        ariaLabel="สถานะ"
                        options={statusOptions}
                        value={status}
                        onChange={(status) => changeScope({ status })}
                      />
                    </>
                  )}
                  {compactTools && !showFilters && (
                    <button className="cw-link cd-scope" onClick={() => toggleFilters(true)}>
                      {activeFilters.join(" · ") || "ทุกช่องทาง"}
                    </button>
                  )}
                  {optimizing && showTools && (
                    <Button className="cw-btn" onClick={() => editRules(deskRoot.current)}>ตั้งเกณฑ์</Button>
                  )}
                </div>
                {quickBudget && (
                  <div className="cw-feedback">
                    ดูการใช้งบวันนี้ <button className="cw-link" onClick={todayBudget}>กลับมุมมองเดิม</button>
                  </div>
                )}
                {optimizing && (fc || fs || filters.tab) && (
                  <div className="cd-scope-row">
                    <span>
                      {[campaign?.name, subgroup?.name, kind === "ad" ? "โฆษณา" : kind === "adset" ? "กลุ่มโฆษณา" : ""].filter(
                        Boolean,
                      ).join(" / ")} · {scoped.length} รายการ
                    </span>
                    <button className="cw-link" onClick={() => changeScope({ fc: "", fs: "", tab: "" })}>ดูทุกแคมเปญ</button>
                  </div>
                )}
              </>
            )}
            <AdsSourceNotice ads={ads} todayOnly={filters.period === "today" && !analysis} />
            {snapshot.failed && (
              <p className="cw-caption" role="alert">
                โหลดการตั้งค่าล่าสุดไม่ได้ ยังดูรายงานได้ <button className="cw-link" onClick={snapshot.retry}>ลองอีกครั้ง</button>
              </p>
            )}
            {snapshot.pending && <p className="cw-caption" role="status">กำลังโหลดการตั้งค่า…</p>}
            {failed && <p role="alert">บันทึกไม่ได้ ใช้ได้จนกว่าจะปิดหน้า</p>}
            {team?.problem && <p className="cw-caption" role="alert">{team.problem} <button className="cw-link" onClick={() => team.refresh()}>โหลดข้อมูลทีมใหม่</button></p>}
            {table && pendingReport}
          </>
        )}
        {v.loadError
          ? (
            <div className="cx-empty" role="alert">
              <h2>โหลดข้อมูลแคมเปญไม่สำเร็จ</h2>
              <p>{adsErrorText(ads.pilot?.error, null)}</p>
              <button className="cx-action" onClick={ads.reload}>ลองใหม่</button>
            </div>
          )
          : v.loading || (snapshot.pending && (!inventory.roots.length || screen === "history" || optimizing))
          ? <div className="cx-empty" role="status">กำลังโหลดแคมเปญ…</div>
          : noScope
          ? (
            <div className="cx-empty">
              <h2>ยังไม่มีรายการ{filters.channel !== "all" ? "จาก " + filters.channel + " " : ""}ในข้อมูลที่โหลดไว้</h2>
              <p>ลองเปลี่ยนแบรนด์หรือช่องทาง</p>
              {filters.channel !== "all" && (
                <Button
                  className="cw-btn"
                  onClick={() => changeScope({ channel: "all" })}
                >
                  ดูทุกช่องทาง
                </Button>
              )}
            </div>
          )
          : (
            <>
              <div hidden={!table}>
                <CampaignLedger
                  accountFacts={accountFacts}
                  {...{
                    inventory,
                    filtered,
                    v,
                    filters,
                    setFilters,
                    onOpen: onSelect,
                    budgetFor,
                    campaignMetaFor,
                    desk,
                    keys,
                    go,
                    showTools,
                  }}
                  update={(fields) => changeTable({ ...desk, ...fields })}
                  onColumns={edit}
                />
              </div>
              {optimizing && (
                <OptimizeView
                  {...shared}
                  {...{ w, filters, ads, sources, snapshot, examples, scoped, stamp, seen, setSeen, changeScope, showTools }}
                  key={v.selectedBrand + periods.from + periods.to}
                  team={team}
                  manual={manual}
                  brands={v.brands}
                  rules={rulesNow}
                  renderRules={rulesOpen ? renderRules : null}
                />
              )}
              {screen === "compare" && (
                <CampaignCompare
                  {...shared}
                  {...{ reports, reportRange, budgetFor, campaignMetaFor, filtered }}
                />
              )}
              {screen === "breakdown" && (w.days && !w.invalid
                ? <CampaignBreakdown {...shared} />
                : <p className="cx-empty">เลือกช่วงที่มีวันเต็มเพื่อแยกผลต่าง</p>)}
              {screen === "history" && (
                <CampaignHistory
                  {...shared}
                  team={team}
                  events={events}
                  scoped={scoped}
                  connections={ads.source === "meta_pilot" ? ads.connections : undefined}
                  today={todayLocal}
                  through={v.dataThrough && v.dataThrough < yesterday ? v.dataThrough : yesterday}
                />
              )}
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
            if (quickBudget) update({ budget: false });
            patch({ columns: { ...book.columns, [slot]: list }, deltas: { ...book.deltas, [slot]: deltas } });
            edit(null);
          }}
          onClose={() => edit(null)}
        />
      )}
      {rulesOpen && !hasQueue && renderRules()}
      {detailOpen && !loading && (
        <CampaignSettingsDialog
          {...{ inventory, selected, filters, budgetFor, campaignMetaFor, onSelect, onClose, go }}
          v={analysis ? { ...v, range: periods.range, prevRange: periods.prevRange } : v}
          reportControls={reportControls}
          pendingReport={analysis ? null : pendingReport}
          mediaFailed={ads.pilot?.mediaFailed}
          onView={(view) => setFilters({ view })}
          onDrill={(node) => {
            changeTable({ ...desk, picks: [] });
            changePage("table", {}, drillFilters(node));
          }}
        />
      )}
    </main>
  );
}
