import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, LayoutGrid, RefreshCw, Search, X } from "lucide-react";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { useApp } from "../useMkt.jsx";
import { useAdsData } from "../ads/useAdsData.js";
import { useReportFilters } from "../ui/useReportFilters.js";
import { useMediaQuery } from "../ui/useMediaQuery.js";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import {
  addDays,
  analyze,
  bangkok,
  campaignFacts,
  cash,
  channels,
  googleDaily,
  googleMatch,
  groups,
  num,
  percent,
} from "./optimizeAnalysis.js";
import { dayOf } from "./optimizeFormat.js";
import { DetailPanel } from "./OptimizeDetailPanel.jsx";
import { DateRangePicker } from "../ui/DateRangePicker.jsx";
import { useCampaignSnapshots } from "../campaigns/useCampaignSnapshots.js";
import { exampleSettings } from "../campaigns/campaignExamples.js";
import { applyChanges, reportWindow, trackChanges } from "./changeTracking.js";
import "../ads/adsWorkspace.css";
import { BrandMark } from "../ads/BrandMark.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import "../campaigns/campaignExplorer.css";
import "../campaigns/campaignLedger.css";
import "../campaigns/campaignDesk.css";
import "./workbench.css";

const dayLabel = (from, to) => from === to ? dayOf(from) : dayOf(from) + " – " + dayOf(to);
const options = {
  span: { default: "", allowed: ["7", "14", "28"] },
  network: { default: "all", allowed: ["all", ...Object.keys(channels)] },
};
function useReport(id, w, retry) {
  const [record, setRecord] = useState(null);
  const key = id && [id, w.end, w.days, retry].join("/");
  useEffect(() => {
    if (!key) return;
    let stopped = false;
    const timer = setTimeout(() =>
      apiClient.ads.googleReports(w.days, true, w.end).then((data) => {
        if (!stopped) setRecord({ key, data });
      }).catch(() => {
        if (!stopped) setRecord({ key, data: null });
      }), 120);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [key, w.days, w.end]);
  return { report: key && record?.key === key ? record.data : null, loading: Boolean(key && record?.key !== key) };
}
function useCoverage(id, retry) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    apiClient.ads.syncCoverage().then((runs) => {
      if (!cancelled) setResult({ id, retry, runs });
    }).catch(() => {
      if (!cancelled) setResult(null);
    });
    return () => {
      cancelled = true;
    };
  }, [id, retry]);
  return result && result.id === id && result.retry === retry ? result.runs : undefined;
}
function Channel({ t, active, onClick, w }) {
  const spend = t.currency ? cash(t.spend, t.currency) : t.count ? "หลายสกุลเงิน" : "—";
  const result = t.unit ? num(t.results) + " " + t.unit : !t.count ? "ไม่มีข้อมูล" : t.partial ? "บางวันมีแค่ยอดบัญชี" : "แยกชนิดผล";
  const warning = t.stale ? "ตรวจการซิงก์" : t.count && t.count < w.days ? t.count + "/" + w.days + " วัน" : null;
  return (
    <button
      className="ox-channel"
      aria-label={channels[t.provider] + " " + t.countRows + " แคมเปญ · " + spend + " · " + result}
      aria-pressed={active}
      onClick={onClick}
    >
      <span className="ox-provider">
        <PlatformIcon channel={channels[t.provider]} size={16} />
        <span className="cw-ch-long">{channels[t.provider]}</span>
        <span className="cw-ch-short">{channels[t.provider].replace(/ Ads$/, "")}</span>
      </span>
      <strong>{spend}</strong>
      <small>{result}</small>
      {warning && <small className="ox-warning">{warning}</small>}
    </button>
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
                  <span className="ox-badge">{groups[r.group]}</span>
                </span>
              )}
              <span className="cw-entry-name">
                <PlatformIcon channel={channels[r.provider]} size={15} />
                <b className="cw-entry-what" title={r.name}>{r.name}</b>
                {single && <span className="ox-badge">{groups[r.group]}</span>}
              </span>
              <small className="cw-entry-top">
                {r.noDelivery
                  ? "ยังไม่มียอดรายวัน"
                  : cash(r.now.spend, r.currency) + " · " + num(r.now.results) + " " + (r.unit || "ผล")}
                <span>
                  {r.intervention
                    ? "ปรับ " + dayOf(r.intervention.day)
                    : r.change != null
                    ? "ต่อผล " + percent(r.change)
                    : r.now.count + " วัน"}
                </span>
              </small>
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
export function OptimizeView() {
  const { currentUser } = useApp();
  const [filters, update] = useReportFilters(options);
  const today = bangkok();
  const w = useMemo(() => reportWindow(filters, today), [filters, today]);
  const needFrom = [w.before, addDays(w.followFrom, -7)].sort()[0];
  const ads = useAdsData({ needFrom, media: false });
  const key = "ssb:optimize:tests:" + [currentUser?.id ?? "demo", ads.source].join(":");
  return <Workspace key={key + ":" + filters.brand} storageKey={key} ads={ads} filters={filters} update={update} w={w} />;
}

function Workspace({ storageKey, ads, w, filters, update }) {
  const { data, inBrandScope } = useApp();
  const scroll = useRef(0);
  const [tests, setTests] = useState(() => readTests(storageKey));
  const [error, setError] = useState(false), [retry, setRetry] = useState(0);
  const [search, setSearch] = useState(""), [group, setGroup] = useState("all"), [chosen, choose] = useState(null);
  const narrow = useMediaQuery("(max-width: 950px)");
  const today = w.today, demo = ads.source === "mock";
  const brands = useMemo(
    () => (data.brands ?? []).filter((b) => b.active !== false && inBrandScope({ brand_id: b.id })),
    [data.brands, inBrandScope],
  );
  const brand = brands.some((b) => b.id === filters.brand) ? filters.brand : "all";
  const scope = useMemo(() => brands.filter((b) => brand === "all" || b.id === brand), [brands, brand]);
  const brandMap = useMemo(() => new Map(brands.map((b) => [b.id, b])), [brands]);
  // Keep old Optimize links readable. New choices use the same channel as the other reports.
  const network = filters.network !== "all"
    ? filters.network
    : Object.keys(channels).find((p) => channels[p] === filters.channel) ?? "all";
  const linked = useMemo(
    () =>
      !demo && scope.some((b) => b.id === "b_td")
        ? (ads.connections ?? []).filter((c) => c.provider === "google" && c.brand_id === "b_td" && c.status !== "disabled")
        : [],
    [demo, scope, ads.connections],
  );
  const { report, loading } = useReport(!w.invalid && w.days > 0 && linked.map((c) => c.id).join(","), w, retry);
  const google = linked.find((c) => c.id === report?.connection?.id);
  const coverage = useCoverage(
    !demo && ads.connections?.find((c) => c.provider === "openai" && scope.some((b) => b.id === c.brand_id))?.id,
    retry,
  );
  const matched = googleMatch(report, google, w);
  const live = useMemo(() => googleDaily(report, google, w), [report, google, w]);
  const { rows: base, totals } = useMemo(() => {
    const cards = ads.cards ?? [];
    return analyze({
      cards: live ? [...cards.filter((c) => c.connection_id !== google.id), ...live] : cards,
      connections: ads.connections,
      snapshots: ads.metaBudgets,
      brands: scope,
      w,
      demo,
      coverage,
    });
  }, [live, google, ads.cards, ads.connections, ads.metaBudgets, scope, w, demo, coverage]);
  const visible = (r) => network === "all" || r.provider === network;
  const snapshot = useCampaignSnapshots(ads, today, scope, addDays(today, -200));
  const examples = useMemo(() => demo ? exampleSettings(today) : null, [demo, today]);
  const tracked = useMemo(() =>
    trackChanges({
      snapshots: examples?.rows ?? snapshot.rows,
      connections: examples?.connections ?? ads.connections ?? [],
      brands: scope,
      budgets: ads.metaBudgets,
    }), [examples, snapshot.rows, ads.connections, ads.metaBudgets, scope]);
  const inRange = (t) => t.day >= w.from && t.day <= w.to;
  const notes = tests.filter((t) => visible(t) && inRange(t) && scope.some((b) => b.id === t.brandId));
  const events = tracked.events.filter((t) => t.day >= w.followFrom && t.day <= w.followTo);
  const monitored = [...tracked.coverage.entries()].filter(([provider]) => network === "all" || provider === network)
    .reduce((total, [, { count }]) => total + count, 0);
  // The observation filter selects changes, not the days allowed into their before/after measurement.
  const campaigns = useMemo(() => {
    if (!events.length) return [];
    const cards = ads.cards ?? [];
    return campaignFacts({
      cards: live
        ? [...cards.filter((c) => c.connection_id !== google.id || c.fact_date < w.before || c.fact_date > w.end), ...live]
        : cards,
      connections: ads.connections,
      brands: scope,
      demo,
      coverage,
      w: { ...w, before: addDays(w.followFrom, -7), end: [addDays(w.to, 7), addDays(today, -1)].sort()[0] },
    }).all;
  }, [events.length, ads.cards, live, google, ads.connections, scope, demo, coverage, w, today]);
  const rows = applyChanges(base, events, campaigns, brandMap, w);
  const list = rows.filter((r) =>
    visible(r) && [r.name, r.brand, r.id].join(" ").toLowerCase().includes(search.trim().toLowerCase())
  );
  const [sort, setSort] = useState("priority");
  const filtered = list.filter((r) => group === "all" || r.group === group);
  if (sort === "name") filtered.sort((a, b) => a.name.localeCompare(b.name, "th"));
  if (sort === "spend") {
    filtered.sort((a, b) => a.currency.localeCompare(b.currency) || (b.now.spend ?? -1) - (a.now.spend ?? -1));
  }
  const selected = filtered.find((r) => r.key === chosen) ?? (!narrow && filtered[0]);
  const reset = () => {
    choose(null);
    setGroup("all");
    setSearch("");
  };
  const change = ({ network }) => {
    reset();
    update({ channel: channels[network] ?? "all", network: "all" });
  };
  const persist = (next) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setTests(next);
      setError(false);
    } catch {
      setError(true);
    }
  };
  const failed = !demo && ads.pilot?.status === "error",
    busy = !demo && ["idle", "loading"].includes(ads.pilot?.status);
  const refresh = () => {
    setRetry((v) => v + 1);
    ads.reload?.();
  };
  const open = (r) => {
    choose(r.key);
    if (narrow) {
      scroll.current = window.scrollY;
      window.scrollTo(0, 0);
    }
  };
  const back = () => {
    choose(null);
    requestAnimationFrame(() => window.scrollTo(0, scroll.current));
  };
  const move = (i) => {
    if (!filtered[i]) return;
    choose(filtered[i].key);
    if (narrow) window.scrollTo(0, 0);
  };
  const index = filtered.indexOf(selected);
  const reading = narrow && selected && !failed && !busy;
  return (
    <main className="aw cx ox">
      {!reading && (
        <header className="cx-topbar">
          <div>
            <div className="cw-row">
              <h1>Optimize แอด</h1>
              {brands.length > 1 && (
                <Dropdown
                  ariaLabel="กรองแบรนด์"
                  value={brand}
                  options={[["all", "ทุกแบรนด์"], ...brands.map((b) => [b.id, b.name])]}
                  onChange={(brand) => update({ brand })}
                  display={brand !== "all"
                    ? (
                      <span className="ox-provider">
                        <BrandMark brand={brandMap.get(brand)} size={20} />
                        {brandMap.get(brand).name}
                      </span>
                    )
                    : undefined}
                />
              )}
              {brands.length === 1 && (
                <span className="ox-provider">
                  <BrandMark brand={brands[0]} size={20} />
                  {brands[0].name}
                </span>
              )}
            </div>
            <p className="cx-sub">
              {demo && <strong>ข้อมูลตัวอย่าง ·</strong>}
              {w.invalid
                ? "ช่วงวันที่อยู่นอกขอบเขตรายงาน"
                : !w.days
                ? "วันนี้ยังไม่จบ · แสดงเฉพาะแคมเปญที่เพิ่งปรับ"
                : <>{dayLabel(w.start, w.end)} เทียบกับ {dayLabel(w.before, w.until)}{w.to === today && " · ไม่รวมวันนี้"}</>}
            </p>
          </div>
          <div className="cx-period">
            <DateRangePicker
              period={w.period}
              from={w.from}
              to={w.to}
              max={today}
              rollingThrough={addDays(today, -1)}
              onChange={(range) => {
                reset();
                update({ ...range, span: "" });
              }}
            />
            <button className="cw-icon" onClick={refresh} aria-label="โหลดข้อมูลใหม่" title="โหลดข้อมูลใหม่" disabled={busy}>
              <RefreshCw size={16} />
            </button>
          </div>
        </header>
      )}
      {demo && reading && <p className="cx-sub">ข้อมูลตัวอย่าง</p>}
      {error && <p role="alert">เขียนบันทึกไม่ได้ ตรวจพื้นที่เก็บข้อมูลในเบราว์เซอร์</p>}
      {w.invalid ? <p role="alert">เลือกได้สูงสุด 90 วัน โดยช่วงที่เลือกและช่วงเทียบต้องอยู่ใน 200 วันล่าสุด</p> : failed
        ? (
          <p role="alert">
            โหลดข้อมูลโฆษณาไม่สำเร็จ <button className="cw-btn" onClick={refresh}>ลองใหม่</button>
          </p>
        )
        : busy
        ? <p role="status" className="cw-caption">กำลังโหลดค่าแอดและผลรายวัน…</p>
        : (
          <>
            {!reading && (
              <section className="cg-page-controls" aria-label="ตัวกรองแคมเปญ">
                <div className="cw-platforms" role="group" aria-label="ช่องทางโฆษณา">
                  <button
                    aria-label="ทุกช่องทาง"
                    aria-pressed={network === "all"}
                    onClick={() => change({ network: "all" })}
                  >
                    <LayoutGrid size={15} />
                    <span className="cw-ch-long">ทุกช่องทาง</span>
                    <span className="cw-ch-short">ทั้งหมด</span>
                  </button>
                  {["meta", "google", "openai"].map((provider) => (
                    !w.days
                      ? (
                        <button
                          key={provider}
                          aria-pressed={network === provider}
                          onClick={() => change({ network: provider })}
                        >
                          <PlatformIcon channel={channels[provider]} size={16} />
                          {channels[provider].replace(/ Ads$/, "")} · {rows.filter((e) => e.provider === provider).length}
                        </button>
                      )
                      : (
                        <Channel
                          key={provider}
                          t={{
                            ...totals.find((t) => t.provider === provider),
                            countRows: rows.filter((r) => r.provider === provider).length,
                          }}
                          w={w}
                          active={network === provider}
                          onClick={() => change({ network: provider })}
                        />
                      )
                  ))}
                </div>
                <div className="cg-page-filters ox-filters">
                  <Dropdown
                    ariaLabel="เรียงแคมเปญ"
                    label="เรียง"
                    options={[["priority", "ลำดับตรวจ"], ["spend", "ค่าแอดสูงสุด"], ["name", "ชื่อแคมเปญ"]]}
                    value={sort}
                    onChange={(value) => {
                      choose(null);
                      setSort(value);
                    }}
                  />
                  <label className="cx-search cg-search">
                    <Search size={15} aria-hidden="true" />
                    <input
                      type="search"
                      aria-label="ค้นหาแคมเปญ"
                      placeholder="ค้นหาชื่อหรือ ID"
                      value={search}
                      onChange={(e) => {
                        choose(null);
                        setSearch(e.target.value);
                      }}
                    />
                    {search && (
                      <button
                        aria-label="ล้างคำค้น"
                        onClick={() => {
                          choose(null);
                          setSearch("");
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </label>
                </div>
              </section>
            )}
            <div className="cw-between ox-ribbon">
              {!reading && (
                <nav className="cw-tabs" aria-label="สถานะการวิเคราะห์">
                  {Object.entries({ all: "ทั้งหมด", ...groups }).map(([key, label]) => {
                    const count = key === "all" ? list.length : list.filter((r) => r.group === key).length;
                    if (!count && key !== group && key !== "all") return null;
                    return (
                      <button
                        key={key}
                        className={"ox-" + key}
                        aria-pressed={group === key}
                        onClick={() => {
                          choose(null);
                          setGroup(key);
                        }}
                      >
                        {label} <b>{count}</b>
                      </button>
                    );
                  })}
                </nav>
              )}
              {w.days > 0 && linked.length > 0 && (!reading || selected?.provider === "google") && (
                <div role="status" className={"ox-sync" + (!loading && !live ? " ox-warn" : "")}>
                  {loading ? "กำลังอ่าน Google Ads…" : live ? "Google Ads · รายวันจาก API" : (
                    <>
                      Google API ไม่พร้อม · ใช้ข้อมูลที่ซิงก์ไว้{" "}
                      <button
                        className="cw-link"
                        onClick={() =>
                          setRetry((v) => v + 1)}
                      >
                        ลองใหม่
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            {snapshot.failed && (
              <p role="alert">
                โหลดประวัติการปรับไม่ได้ <button className="cw-link" onClick={snapshot.retry}>ลองใหม่</button>
              </p>
            )}
            {snapshot.pending && <p role="status" className="cw-caption">กำลังตรวจการตั้งค่าล่าสุด…</p>}
            {!filtered.length
              ? (
                <div className="cx-empty">
                  <h3>
                    {!w.days
                      ? snapshot.failed ? "ยังยืนยันการเปลี่ยนแปลงไม่ได้" : snapshot.pending ? "กำลังตรวจสอบ" : "ยังไม่พบแคมเปญที่ปรับวันนี้"
                      : "ไม่พบแคมเปญในช่วงนี้"}
                  </h3>
                  {!w.days && !snapshot.failed && !snapshot.pending && (
                    <p>
                      {monitored
                        ? "มีข้อมูลตั้งค่า " + num(monitored) + " รายการ · การซิงก์ครั้งแรกเป็นค่าเริ่มต้น"
                        : "ยังไม่มีประวัติการตั้งค่าในขอบเขตนี้"}
                    </p>
                  )}
                  {(network !== "all" || group !== "all" || search) && (
                    <button
                      className="cw-btn"
                      onClick={() => change({ network: "all" })}
                    >
                      ล้างตัวกรอง
                    </button>
                  )}
                  {!w.days && (
                    <button className="cw-btn" onClick={() => update({ period: "7d", span: "" })}>วิเคราะห์ 7 วันล่าสุด</button>
                  )}
                </div>
              )
              : (
                <div className={"cw-split" + (reading ? " is-reading" : "")}>
                  {!reading && (
                    <Queue
                      key={network + group + brand + w.start}
                      list={filtered}
                      selected={selected}
                      open={open}
                      brands={brandMap}
                      single={scope.length === 1}
                    />
                  )}
                  {selected
                    ? (
                      <article className="ox-pane">
                        <div className="ox-pager">
                          {narrow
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
                          {narrow && <small>{dayLabel(w.from, w.to)}</small>}
                          <span aria-live="polite">{index + 1} / {filtered.length}</span>
                          <button
                            className="cw-icon"
                            aria-label="แคมเปญก่อนหน้า"
                            disabled={index <= 0}
                            onClick={() => move(index - 1)}
                          >
                            <ChevronLeft size={18} />
                          </button>
                          <button
                            className="cw-icon"
                            aria-label="แคมเปญถัดไป"
                            disabled={index >= filtered.length - 1}
                            onClick={() => move(index + 1)}
                          >
                            <ChevronRight size={18} />
                          </button>
                        </div>
                        <DetailPanel
                          key={selected.key + w.start + w.end}
                          r={selected}
                          narrow={narrow}
                          w={w}
                          ads={ads}
                          report={matched ? report.result : null}
                          loading={loading}
                          rows={rows}
                        />
                      </article>
                    )
                    : null}
                </div>
              )}
            {notes.length > 0 && (
              <details className="ox-archive">
                <summary>บันทึกเดิมในเบราว์เซอร์นี้ ({notes.length})</summary>
                {notes.map((t) => (
                  <p key={t.key + t.day}>
                    {t.day} · {t.name} · {t.note} · ก่อนทดลอง {cash(t.baseline.spend, t.currency)} · {num(t.baseline.results)}
                    {" "}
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
        )}
    </main>
  );
}
