import { Button, IconButton } from "../../../foundation/design/controls.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Undo2 } from "lucide-react";
import { useApp } from "../useMkt.jsx";
import { useMediaQuery } from "../ui/useMediaQuery.js";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import {
  addDays,
  analyze,
  campaignFacts,
  cash,
  channels,
  groups,
  num,
  percent,
} from "./optimizeAnalysis.js";
import { dayOf } from "./optimizeFormat.js";
import { DetailPanel, QueueBadge } from "./OptimizeDetailPanel.jsx";
import { applyChanges, trackChanges } from "./changeTracking.js";
import { BrandMark } from "../ads/BrandMark.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import { campaignScope, inChannel, queueRows } from "./campaignQueue.js";
import { LEVELS, lowVolumeSignal, SIGNALS } from "../campaigns/campaignInsights.js";
import { useReviewRows } from "./useOptimizeTeam.js";
import { ActionLog } from "./ActionLog.jsx";
import { CampaignInbox } from "./CampaignInbox.jsx";
import { ReviewFocus } from "./ReviewFocus.jsx";
import { useRecommendations } from "./useRecommendations.js";
import { RecommendationTabs, RecommendationView } from "./RecommendationView.jsx";
import { accountEvidence, comparisonInfo } from "./queueGuidance.js";
import { ActiveWindow, ComparisonSummary, QueueCoverage } from "./ComparisonCoverage.jsx";
import { CampaignName, ComparisonGaps } from "./ComparisonGaps.jsx";
import { comparisonGapReport, comparisonReadiness } from "./comparisonReadiness.js";
import { comparisonPresets, presetFilters } from "./activeComparison.js";
import "./workbench.css";

const pendingRule = (row) => !row.done && row.signals.length > 0;
function ruleSummary(list) {
  const campaigns = list.filter(pendingRule);
  const signals = campaigns.reduce((count, row) => count + row.signals.length, 0);
  return campaigns.length + " แคมเปญ · " + signals + " สัญญาณ";
}

function QueueSignals({ row }) {
  // Spend is already shown beside the result count in this row.
  const title = row.group === "check" && row.now.spend > 0 && row.now.results === 0
    ? "แพลตฟอร์มนับได้ 0 ผล" : row.title;
  const lowBase = row.comparable && Math.min(row.now.results, row.prev.results) < 10;
  const warning = lowBase && row.group === "watch" ? "ฐานน้อย"
    : row.signals.some(lowVolumeSignal) ? "ฐานน้อยในบางรายการ" : "";
  const info = [row.signals.length && row.signals.length + " สัญญาณ", warning].filter(Boolean).join(" · ");
  return (
    <>
      {(row.group === "check" || row.group === "waiting") && <small className="cd-hit">{title}</small>}
      {info && <small className="cd-hit">{info}</small>}
    </>
  );
}

function Queue({ list, selected, open, brands, single }) {
  const box = useRef(null);
  const chosen = selected?.key;
  useEffect(() => {
    const el = box.current?.querySelector('[aria-pressed="true"]');
    if (!el) return;
    const parent = box.current.getBoundingClientRect(), item = el.getBoundingClientRect();
    if (item.top < parent.top) box.current.scrollTop += item.top - parent.top;
    else if (item.bottom > parent.bottom) box.current.scrollTop += item.bottom - parent.bottom;
  }, [chosen, list]);
  return (
    <aside aria-label="รายการแคมเปญ">
      <div className="cw-feed" ref={box}>
        {list.map((r, i) => (
          <button
            key={r.key}
            className={"cw-entry ox-item ox-" + r.group}
            aria-pressed={chosen === r.key}
            onClick={() => open(r)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              const next = i + (e.key === "ArrowDown" ? 1 : -1);
              e.preventDefault();
              if (list[next]) {
                box.current.children[next].focus();
                open(list[next]);
              }
            }}
          >
            <span>
              {!single && (
                <span className="cw-entry-top">
                  <span className="cw-entry-name">
                    <BrandMark brand={brands.get(r.brandId)} size={20} />
                    {r.brand}
                  </span>
                  <QueueBadge row={r}/>
                </span>
              )}
              <span className="cw-entry-name">
                <PlatformIcon channel={channels[r.provider]} size={15} />
                <b className="cw-entry-what" title={r.name}><CampaignName name={r.name} /></b>
                {single && <QueueBadge row={r}/>}
              </span>
              {r.node?.accountLabel && <small className="ox-account">{r.node.accountLabel}</small>}
              <small className="cw-entry-top">
                <span>{r.mixed ? (r.currency ? cash(r.now.spend, r.currency) + " · " : "") + (r.unverified ? "ขาดชนิดผลบางวัน" : "คนละหน่วยวัด")
                  : r.noDelivery ? "ยังไม่มียอดรายวัน" : <>ค่าแอด <strong>{cash(r.now.spend, r.currency)}</strong>
                  {!r.comparable && " · " + num(r.now.results) + " " + (r.unit || "ผล")}</>}</span>
                <span>
                  {r.intervention
                    ? "ปรับ " + dayOf(r.intervention.day)
                    : r.change != null
                    ? "ต่อผล " + percent(r.change)
                    : r.gap ? null : r.now.count + " วัน"}
                </span>
              </small>
              {r.comparable && (
                <small className="cw-entry-top">
                  {num(r.prev.results)} → {num(r.now.results)} {r.unit}
                  {r.now.cost != null && <span>{cash(r.now.cost, r.currency)} / ผล</span>}
                </small>
              )}
              {r.gap && <QueueCoverage gap={r.gap} />}
              <QueueSignals row={r} />
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}
function readTests(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key));
    return Array.isArray(list) ? list.filter((t) => t?.key && t.baseline && /^\d{4}-\d{2}-\d{2}$/.test(t.day)) : [];
  } catch {
    return [];
  }
}

const rowId = (row) => row.node?.id ?? row.key;
const sortOptions = [["priority", "ตามลำดับตรวจ"], ["spend", "ใช้เงินมากสุด"], ["name", "ตามชื่อ"]];
export function OptimizeView(
  {
    route,
    update,
    go,
    onOpen,
    periods,
    pairs,
    w,
    filters,
    ads,
    sources,
    snapshot,
    examples,
    scoped,
    stamp,
    seen,
    setSeen,
    changeScope,
    showTools,
    brands,
    rules,
    renderRules,
    team,
    manual,
  },
) {
  const { currentUser } = useApp();
  const storageKey = "ssb:optimize:tests:" + [currentUser?.id ?? "demo", ads.source].join(":");
  const scroll = useRef(0);
  const pane = useRef(null);
  const [tests, setTests] = useState(() => readTests(storageKey));
  const [error, setError] = useState(false);
  const [last, remember] = useState(null);
  const narrow = useMediaQuery("(max-width: 950px)");
  const today = w.today, demo = ads.source === "mock";
  const { brand, channel, fc, fs, tab, status, q } = filters;
  const selection = useMemo(() => campaignScope(scoped, demo), [scoped, demo]);
  const restrict = !!(fc || fs || tab || status !== "all");
  const scope = useMemo(() => brands.filter((b) => brand === "all" || b.id === brand), [brands, brand]);
  const brandMap = useMemo(() => new Map(scope.map((b) => [b.id, b])), [scope]);
  const { report, loading, google, linked, matched, retry, cards, only, available, conflicts } = sources;
  // Campaign status and ad/ad-set status are different filters. Only offer the
  // shortcut at campaign level, before queue buckets and review rules are applied.
  const canCompareActive = !tab && !fc && !fs && status !== "paused" && !snapshot.failed &&
    !(loading && ["all", "Google Ads"].includes(channel));
  // Live-only Google rows do not survive the active inventory filter. Do not
  // offer a shortcut that would silently lose a campaign known to be running.
  const pendingGoogle = canCompareActive && ["all", "Google Ads"].includes(channel) &&
    only.some(c => ["ENABLED", "ACTIVE"].includes(c.liveStatus) && brandMap.has(c.brand_id) &&
      [brandMap.get(c.brand_id).name, c.campaign, c.campaign_id].join(" ").toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()));
  const common = useMemo(() => canCompareActive && !pendingGoogle ? comparisonPresets({
    roots: selection.roots.values(), w, connections: ads.connections, demo, selected: filters.optRange,
  }) : null, [canCompareActive, pendingGoogle, selection, w, ads.connections, demo, filters.optRange]);
  const { rows: base, totals } = useMemo(() => {
    const options = { connections: ads.connections, snapshots: ads.metaBudgets, brands: scope, w, demo };
    const saved = analyze({
      ...options, cards: cards.filter((c) => inChannel(c, channel) && (!restrict || selection.cards.has(c))),
    });
    // Live-only campaigns have no drillable ad facts. Keep them out of the account rollup and follow-up.
    if (restrict || !only.length || !["all", "Google Ads"].includes(channel)) return saved;
    const extra = analyze({ ...options, cards: only }).rows;
    return { ...saved, rows: [...saved.rows, ...extra] };
  }, [cards, only, channel, restrict, selection, ads.connections, ads.metaBudgets, scope, w, demo]);
  const tracked = useMemo(() =>
    trackChanges({
      snapshots: examples?.rows ?? snapshot.rows,
      connections: examples?.connections ?? ads.connections ?? [],
      brands: scope,
      budgets: ads.metaBudgets, manual,
    }), [examples, snapshot.rows, ads.connections, ads.metaBudgets, scope, manual]);

  const visible = (r) => channel === "all" || channels[r.provider] === channel;
  const notes = tests.filter((t) =>
    visible(t) && t.day >= w.from && t.day <= w.to && brandMap.has(t.brandId) &&
    !restrict && (!q || t.name?.toLowerCase().includes(q.toLowerCase()))
  );
  const events = tracked.events.filter((t) =>
    visible(t) && t.day >= w.followFrom && t.day <= w.followTo &&
    (!tab || t.changes.some((c) => selection.objects.has(JSON.stringify([t.account, c.level, String(c.objectId)]))))
  );
  const campaigns = useMemo(() =>
    !events.length ? [] : campaignFacts({
      cards,
      connections: ads.connections,
      brands: scope,
      demo,
      w: { ...w, before: addDays(w.followFrom, -7), end: [addDays(w.to, 7), addDays(today, -1)].sort()[0] },
    }).all, [events.length, cards, ads.connections, scope, demo, w, today]);
  const rows = applyChanges(base, events, campaigns, brandMap, w);
  const queue = { rows, scope: selection, pairs, filters, route, w };
  const accounts = useMemo(() => accountEvidence(cards), [cards]);
  const list = useReviewRows(queueRows({ ...queue, rules, seen }), team, stamp).map(r => {
    const gap = comparisonInfo(r, w, restrict ? selection.cards : null, accounts);
    if (gap && canCompareActive && !pendingGoogle) gap.forecast = comparisonReadiness(r, gap, w, demo);
    return { ...r, gap };
  });
  if (team) list.sort((a,b) => Number(a.done) - Number(b.done));
  // Old links to a row or a rule still open the detailed analysis directly.
  const mode = route.item || route.bucket || route.level || route.reason || route.sort ? "analysis"
    : ["analysis","posts","replace","reuse","allocation","follow","briefs"].includes(route.mode) ? route.mode : "inbox";
  const recommendations = useRecommendations({ demo, ads, brands:scope, list, filters, w, cards,
    tracked, team, snapshot, user:currentUser?.id });
  const bucket = ["done", "rules", "gaps", ...Object.keys(groups)].includes(route.bucket) ? route.bucket : "all";
  const match = (r, k) =>
    k === "all" || (k === "gaps" ? !r.comparable : k === "done" ? r.done : k === "rules" ? pendingRule(r) : !r.done && r.group === k);
  const buckets = Object.entries({ all: "ทั้งหมด", rules: "เข้าเกณฑ์ทีม", ...groups, done: "ตรวจแล้ว" })
    .map(([k, label]) => [k, label, list.filter((r) => match(r, k)).length]).filter(([k, , n]) =>
      n || k === bucket || k === "all"
    );
  const filtered = list.filter((r) => match(r, bucket));
  const fullScope = !route.level && !route.reason;
  const activeOnly = status === "active" && fullScope;
  const reportGaps = fullScope && common?.total && list.every(r => r.node)
    ? comparisonGapReport({ plan: common, list, w, accounts, demo, activeOnly }) : null;
  const gapView = bucket === "gaps" && !!reportGaps?.missing;
  const separateDetail = narrow || gapView;
  const reading = separateDetail && route.detail && !!route.item;
  const showGaps = gapView && !reading;
  const applyPreset = ({ key, pair, count }) => {
    // A full calendar comparison can have a non-adjacent baseline (e.g. MTD).
    const calendar = key === "coverage" && common.current && pair.before === w.before && pair.from === w.start;
    const fields = calendar ? { status: "active", optRange: key } : presetFilters(key, pair);
    changeScope(fields, "", { push: true, bucket: showGaps && activeOnly && count < common.total ? "gaps" : "" });
  };
  if (route.sort === "name") filtered.sort((a, b) => a.name.localeCompare(b.name, "th"));
  if (route.sort === "spend") filtered.sort((a, b) => a.currency?.localeCompare(b.currency) || b.now.spend - a.now.spend);
  const selected = route.item ? filtered.find((r) => rowId(r) === route.item) : !separateDetail && filtered[0];
  const index = filtered.indexOf(selected);
  const reset = (fields) => update({ item: "", detail: false, stage: "", ...fields });
  const change = mode => reset({ mode, bucket:"", reason:"", level:"", sort:"" });
  const open = (r, stage = "") => {
    if (separateDetail && !reading) scroll.current = window.scrollY;
    update({ item: rowId(r), detail: true, stage, mode:"analysis", ...(mode !== "analysis" ? { bucket:"" } : {}) });
    if (separateDetail) window.scrollTo(0, 0);
  };
  const revealPane = () => requestAnimationFrame(() => {
    pane.current?.focus({ preventScroll: true });
    if (!separateDetail) pane.current?.scrollIntoView?.({ block: "start" });
  });
  const inspect = (r, stage) => {
    open(r, stage);
    revealPane();
  };
  const toggleGaps = () => reset({ bucket: bucket === "gaps" ? "all" : "gaps" });
  const overview = bucket !== "gaps" && bucket !== "done" && (!route.item || selected) &&
    (filtered.length > 0 || (bucket === "all" && reportGaps?.missing > 0));
  const checking = loading && list.some(r => r.provider === "google");
  const back = () => {
    reset({ mode:"analysis" });
    if (separateDetail) requestAnimationFrame(() => window.scrollTo(0, scroll.current));
  };
  const reviewed = last && last.stamp === stamp && list.find((r) =>
    r.done && r.reviewId === last.reviewId && r.signature === last.signature
  );
  const review = async (r) => {
    const next = [...filtered.slice(index + 1), ...filtered.slice(0, index)].find((x) => !x.done);
    if (team) {
      if (!r.write || !await team.refresh("review", r.write)) return;
    } else setSeen({ ...seen, [r.reviewId]: [r.signature] });
    remember({ stamp, reviewId: r.reviewId, signature: r.signature });
    if (mode === "inbox") return true;
    reset(next ? { item: rowId(next), detail: true } : {});
    if (next && !separateDetail && pane.current?.getBoundingClientRect().top < 0) revealPane();
    if (separateDetail) requestAnimationFrame(() => window.scrollTo(0, next ? 0 : scroll.current));
  };
  const undo = async (r) => {
    if (team) {
      if (!r.write || !await team.refresh("undo", r.write)) return;
    } else {
      const map = { ...seen };
      delete map[r.reviewId];
      setSeen(map);
    }
    if (mode !== "inbox") reset({ item: rowId(r), detail: true, bucket: match({ ...r, done: false }, bucket) ? bucket : "all" });
    remember(null);
    return true;
  };
  const partial = !q && !restrict && totals.filter((t) => visible(t) && t.partial);
  const persist = (next) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setTests(next);
      setError(false);
    } catch {
      setError(true);
    }
  };

  if (w.invalid) {
    return (
      <div className="cx-empty" role="alert">
        {reading && <button className="cw-link" onClick={back}>กลับรายการ</button>}
        <p>เลือกไม่เกิน 90 วัน ทั้งสองช่วงต้องอยู่ใน 200 วันล่าสุด</p>
        <Button className="cw-btn" onClick={() => changeScope({ period: "7d", from: "", to: "" })}>วิเคราะห์ 7 วันล่าสุด</Button>
      </div>
    );
  }
  const controls = <>
    {renderRules?.((draft) => ruleSummary(team && Object.keys(rules).every(k => rules[k] === draft.rules[k]) ? list : queueRows({ ...queue, ...draft })))}
    {!reading && <RecommendationTabs mode={mode} change={change} data={recommendations}/>}
  </>;
  if (mode === "inbox") return <>
    {controls}
    {linked.length > 0 && w.days > 0 && ["all", "Google Ads"].includes(channel) && !loading &&
      (!available || conflicts > 0 || pendingGoogle) && <p className="cw-caption ox-warn">
        {pendingGoogle ? "Google Ads บางแคมเปญรอซิงก์" : conflicts ? "ยอด Google Ads ไม่ตรงกัน · ใช้ยอดซิงก์" : "Google API ไม่พร้อม · ใช้ยอดซิงก์"}
        {" "}<button className="cw-link" onClick={retry}>ลองใหม่</button>
      </p>}
    {partial?.length > 0 && <p className="cw-caption">บางวันมีเฉพาะยอดบัญชี จึงแยกค่าแอดรายแคมเปญไม่ได้</p>}
    <CampaignInbox key={JSON.stringify([stamp,brand,channel,status,q,fc,fs,tab])}
      {...{list,periods,w,team,review,undo,reviewed,inspect,go,onOpen,applyPreset,activeOnly}}
      brands={brandMap} report={reportGaps} common={common} checking={checking || snapshot.pending}
      resetScope={() => changeScope({ channel:"all", q:"", tab:"", fc:"", fs:"", status:"all" })} />
  </>;
  if (mode !== "analysis") return <>
    {controls}
    <RecommendationView data={recommendations} brands={brandMap} {...{ mode, change, periods, inspect, team, go, today }} />
  </>;
  return (
    <>
      {controls}
      {!reading && (
        <>
          <div className="cd-summary">
            <span>
              {w.days ? periods.label + " เทียบ " + periods.previous + " · เฉพาะวันเต็ม" : "วันนี้ · ตรวจการเปลี่ยนแปลง รอผลเมื่อจบวัน"}
            </span>
            {linked.length > 0 && w.days > 0 && ["all", "Google Ads"].includes(channel) && (
              <span role="status" className={"ox-sync" + (!loading && (!available || conflicts) ? " ox-warn" : "")}>
                {loading ? "กำลังตรวจ Google…" : available ? (
                  conflicts ? "Google Ads · " + [sources.dateGaps && "วันไม่ตรงกัน " + sources.dateGaps, conflicts > (sources.dateGaps || 0) && "ยอดต่างกัน " + (conflicts - (sources.dateGaps || 0))].filter(Boolean).join(" · ") + " แคมเปญ · ใช้ยอดซิงก์"
                    : only.length ? "Google Ads · บางแคมเปญมีเฉพาะรายงานล่าสุด" : "Google Ads · ใช้ยอดที่ซิงก์ไว้"
                ) : (
                  <>
                    Google API ไม่พร้อม · ใช้ข้อมูลที่ซิงก์ไว้{" "}
                    <button
                      className="cw-link"
                      onClick={retry}
                    >
                      ลองใหม่
                    </button>
                  </>
                )}
              </span>
            )}
            {showTools && (
              <>
                <Dropdown
                  ariaLabel="ระดับที่เข้าเกณฑ์"
                  options={[["", "ทุกระดับ"], ...Object.entries(LEVELS)]}
                  value={route.level || ""}
                  onChange={(level) => reset({ level, bucket: level ? "rules" : "all" })}
                />
                <Dropdown
                  ariaLabel="เหตุผลที่เข้าเกณฑ์"
                  options={[["", "ทุกเหตุผล"], ...Object.entries(SIGNALS)]}
                  value={route.reason || ""}
                  onChange={(reason) => reset({ reason, bucket: reason ? "rules" : "all" })}
                />
                <Dropdown
                  ariaLabel="เรียงแคมเปญ"
                  options={sortOptions}
                  value={route.sort || "priority"}
                  onChange={(sort) => reset({ sort })}
                />
              </>
            )}
          </div>
          {partial &&
            partial.map((t) => (
              <p key={t.provider} className="cw-caption">
                {channels[t.provider]} · ยอดรวม {cash(t.spend, t.currency)} · บางวันมีเฉพาะยอดบัญชี
              </p>
            ))}
          <div className={"ox-overview" + (overview ? " has-guide" : "")}>
            {overview && (checking || team && (!team.ready || filtered.some(r => !r.write && !r.hashFailed))
              ? <div className="ox-focus-done" role="status">{team?.problem || "กำลังจัดลำดับงาน…"}</div>
              : <ReviewFocus list={filtered} selected={selected} report={reportGaps} route={route}
                  brands={brandMap} inspect={inspect} go={go} onOpen={onOpen} showGaps={toggleGaps} />)}
            {w.days > 0 && !checking && (list.length > 0 || reportGaps || common || pendingGoogle) && (
              <div className="ox-comparison">
                {(list.length > 0 || reportGaps) && (
                  <ComparisonSummary list={list} active={bucket === "gaps"} report={reportGaps} toggle={toggleGaps} />
                )}
                {pendingGoogle && <p className="cw-caption">รอซิงก์แคมเปญ Google ที่เปิดอยู่ก่อนเลือกช่วงร่วม</p>}
                {common && (
                  <ActiveWindow plan={common} end={w.end} applied={activeOnly && (bucket === "all" || gapView)}
                    showPending={!reportGaps || (!activeOnly && !showGaps)} onApply={applyPreset} />
                )}
              </div>
            )}
          </div>
          {showGaps ? (
            <ComparisonGaps report={reportGaps} days={w.days} brands={brandMap} open={open} onOpen={onOpen} />
          ) : <div className="ox-ribbon">
            <div className="cw-tabs" role="group" aria-label="กรองรายการวิเคราะห์">
              {buckets.map(([k, label, count]) => (
                <button
                  key={k}
                  aria-pressed={bucket === k}
                  onClick={() => reset({ bucket: k })}
                >
                  {label} <span className="ox-count">{k === "rules" ? ruleSummary(list) : count}</span>
                </button>
              ))}
            </div>
          </div>}
        </>
      )}
      {reviewed && (!team || reviewed.reviewer?.canUndo) && (
        <div role="status" className="cd-reviewed">
          <span>ตรวจแล้ว · {[reviewed.brand, channels[reviewed.provider], reviewed.node?.accountLabel, reviewed.name].filter(Boolean).join(" · ")}</span>
          <button className="cw-link" disabled={team?.saving} onClick={() => undo(reviewed)}>
            <Undo2 size={14} />เลิกทำ
          </button>
        </div>
      )}
      {!showGaps && (!filtered.length || (route.item && !selected)) && (
        <div className="cx-empty">
          <h3>
            {route.item
              ? "แคมเปญนี้ไม่อยู่ในรายการที่เลือก"
              : reportGaps?.missing && !list.length
              ? "ยังไม่มีรายงานวันเต็มในช่วงนี้"
              : !w.days
              ? snapshot.failed ? "ยังยืนยันการเปลี่ยนแปลงไม่ได้" : snapshot.pending ? "กำลังตรวจสอบ" : "ยังไม่พบแคมเปญที่ปรับวันนี้"
              : bucket !== "all"
              ? "ไม่มีรายการในกลุ่มนี้"
              : "ไม่พบแคมเปญในช่วงนี้"}
          </h3>
          {reading || route.item ? <Button className="cw-btn" onClick={back}>กลับรายการ</Button> : (
            <>
              {(route.level || route.reason || bucket !== "all") && (
                <Button
                  className="cw-btn"
                  onClick={() => reset({ bucket: "", level: "", reason: "" })}
                >
                  ดูทุกรายการ
                </Button>
              )}
              {channel !== "all" && (
                <Button className="cw-btn" onClick={() => changeScope({ channel: "all" })}>ดูทุกช่องทาง</Button>
              )}
              {!!q && <Button className="cw-btn" onClick={() => changeScope({ q: "" })}>ล้างคำค้น</Button>}
              {status !== "all" && <Button className="cw-btn" onClick={() => changeScope({ status: "all" })}>ดูทุกสถานะ</Button>}
              {!w.days && (
                <Button className="cw-btn" onClick={() => changeScope({ period: "7d", from: "", to: "" })}>
                  วิเคราะห์ 7 วันล่าสุด
                </Button>
              )}
            </>
          )}
        </div>
      )}
      {!showGaps && filtered.length > 0 && (!route.item || selected) && (
        <div className={"cw-split" + (reading ? " is-reading" : "")}>
          {!reading && (
            <Queue list={filtered} selected={selected} open={open} brands={brandMap} single={scope.length === 1} />
          )}
          {selected && (!narrow || reading) && (
            <article className="ox-pane" ref={pane} tabIndex={-1} aria-label={selected.name}>
              <div className="ox-pager">
                {reading
                  ? (
                    <button className="cw-link" onClick={back}>
                      <ArrowLeft size={16} />กลับรายการ
                    </button>
                  )
                  : (
                    <div className="ox-provider">
                      <BrandMark brand={brandMap.get(selected.brandId)} size={20} />
                      {selected.brand}
                      <PlatformIcon channel={channels[selected.provider]} size={16} />
                      {channels[selected.provider]}
                    </div>
                  )}
                {narrow && <small>{w.days ? periods.label : dayOf(w.from)}</small>}
                <span aria-live="polite">{index + 1} / {filtered.length}</span>
                <IconButton
                  className="cw-icon"
                  label="แคมเปญก่อนหน้า"
                  disabled={index === 0}
                  onClick={() => open(filtered[index - 1])}
                >
                  <ChevronLeft size={16} />
                </IconButton>
                <IconButton
                  className="cw-icon"
                  label="แคมเปญถัดไป"
                  disabled={index === filtered.length - 1}
                  onClick={() => open(filtered[index + 1])}
                >
                  <ChevronRight size={16} />
                </IconButton>
              </div>
              <DetailPanel
                key={selected.key}
                {...{ r: selected, narrow, w, ads, loading, rows: base, go, onOpen, route, update, changeScope, team }}
                report={matched && selected.brandId === google.brand_id &&
                    (selected.provider !== "google" || selected.account === google.id)
                  ? report.result
                  : null}
              />
              <div className="cd-review">
                <small>{!team ? "เก็บสถานะตรวจในเบราว์เซอร์นี้"
                  : selected.liveOnly ? "รอข้อมูลซิงก์ก่อนบันทึก"
                  : selected.hashFailed ? "ยืนยันข้อมูลไม่ได้"
                  : selected.reviewer ? "ตรวจโดย " + selected.reviewer.name + " · " +
                    new Date(selected.reviewer.at).toLocaleString("th-TH", { timeZone:"Asia/Bangkok", dateStyle:"short", timeStyle:"short" })
                  : !team.ready ? team.problem || "กำลังโหลดสถานะทีม…" : team.canWrite ? "บันทึกร่วมกับทีม" : "ดูสถานะทีมได้เท่านั้น"}</small>
                {team?.ready && team.canWrite && selected.node && !selected.liveOnly &&
                  <ActionLog key={selected.key} r={selected} today={today} team={team} go={go} />}
                <Button variant="primary" className="cw-btn" disabled={(loading && selected.provider === "google") ||
                  !!team && (!team.ready || !team.canWrite || team.saving || !selected.write || selected.liveOnly || selected.done && !selected.reviewer.canUndo)} onClick={() => selected.done ? undo(selected) : review(selected)}>
                  {selected.done ? <Undo2 size={16} aria-hidden="true"/> : <Check size={16} aria-hidden="true"/>}
                  {selected.done
                    ? team && !selected.reviewer.canUndo ? "ทีมตรวจแล้ว" : "ยกเลิกตรวจแล้ว"
                    : filtered.some((r) => r !== selected && !r.done)
                    ? "ตรวจแล้ว ดูรายการถัดไป"
                    : "ตรวจแล้ว"}
                </Button>
              </div>
            </article>
          )}
        </div>
      )}
      {error && <p role="alert">บันทึกในเบราว์เซอร์ไม่ได้</p>}
      {notes.length > 0 && (
        <details className="ox-archive">
          <summary>บันทึกในเบราว์เซอร์นี้ ({notes.length})</summary>
          {notes.map((t) => (
            <p key={t.key + t.day}>
              {t.day} · {t.name} · {t.note} · ก่อนทดลอง {cash(t.baseline.spend, t.currency)} · {num(t.baseline.results)}{" "}
              {t.unit}{" "}
              <button
                className="cw-link"
                onClick={() => {
                  if (window.confirm("ลบบันทึกเดิมนี้จากเบราว์เซอร์หรือไม่")) persist(tests.filter((x) => x !== t));
                }}
              >
                ลบบันทึก
              </button>
            </p>
          ))}
        </details>
      )}
    </>
  );
}
