import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, FlaskConical, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { useApp } from "../useMkt.jsx";
import { useAdsData } from "../ads/useAdsData.js";
import { useReportFilters } from "../ui/useReportFilters.js";
import { useMediaQuery } from "../ui/useMediaQuery.js";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import {
  analyze,
  bangkok,
  cash,
  channels,
  googleDaily,
  googleMatch,
  groups,
  num,
  percent,
  windowOf,
} from "./optimizeAnalysis.js";
import { dayOf } from "./optimizeFormat.js";
import { DetailPanel } from "./OptimizeDetailPanel.jsx";
import { History } from "./OptimizeTests.jsx";
import { MetaBudgetView } from "./MetaBudgetView.jsx";
import "./workbench.css";

const options = {
  span: { default: "7", allowed: ["7", "14", "28"] },
  network: { default: "all", allowed: ["all", ...Object.keys(channels)] },
};
function useReport(id, w, retry) {
  const [record, setRecord] = useState(null);
  const key = id && [id, w.end, w.days, retry].join("/");
  useEffect(() => {
    if (!key) return;
    let stopped = false;
    const timer = setTimeout(() =>
      apiClient.ads.googleReports(w.days, true).then((data) => {
        if (!stopped) setRecord({ key, data });
      }).catch(() => {
        if (!stopped) setRecord({ key, data: null });
      }), 120);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [key, w.days]);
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
  const max = Math.max(1, ...t.daily);
  return (
    <button
      className={"ox-channel ox-" + t.provider}
      aria-label={channels[t.provider] + " " + t.countRows + " แคมเปญ · " +
        (t.currency ? cash(t.spend, t.currency) : "—") + " · " + num(t.results) + " " + (t.unit ?? "")}
      aria-pressed={active}
      onClick={onClick}
    >
      <span className="ox-flex">
        <PlatformIcon channel={channels[t.provider]} size={19} />
        <b>{channels[t.provider]}</b>
        <small>{t.countRows} แคมเปญ</small>
      </span>
      <span className="ox-flex">
        <strong>{t.currency ? cash(t.spend, t.currency) : t.count ? "หลายสกุลเงิน" : "—"}</strong>
        {t.currency && (
          <span className="ox-bars" aria-label="ค่าแอดรายวัน">
            {t.daily.map((n, i) => (
              <i
                key={i}
                title={cash(n, t.currency)}
                style={{ height: n != null ? Math.max(5, n / max * 100) + "%" : "0%" }}
              />
            ))}
          </span>
        )}
      </span>
      <span className="ox-flex">
        {t.unit
          ? num(t.results) + " " + t.unit
          : !t.count
          ? "ไม่พบข้อมูล"
          : t.partial
          ? "มีเฉพาะยอดบัญชีบางวัน"
          : "แยกตามชนิดผล"}
        {t.stale || t.count < w.days && t.count > 0
          ? <em>{t.stale ? "ตรวจการซิงก์" : t.count + "/" + w.days + " วัน"}</em>
          : t.checks > 0 && <em>ตรวจ {t.checks}</em>}
      </span>
    </button>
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
  const [meta, setMeta] = useState(false);
  const ads = useAdsData({ needFrom: windowOf(bangkok(), 28).before, media: false });
  const key = "ssb:optimize:tests:" + [currentUser?.id ?? "demo", ads.source].join(":");
  if (meta) {
    return (
      <>
        <div className="aw ox ox-return">
          <button onClick={() => setMeta(false)}>
            <ArrowLeft size={15} /> กลับไปวิเคราะห์ทุกช่องทาง
          </button>{" "}
          ประเมินตามเกณฑ์งบ Meta 7 วัน · ใช้ประกอบการพิจารณาเท่านั้น
        </div>
        <MetaBudgetView />
      </>
    );
  }
  return <Workspace key={key} storageKey={key} ads={ads} openMeta={() => setMeta(true)} />;
}

function Workspace({ storageKey, ads, openMeta }) {
  const { data, inBrandScope } = useApp();
  const [filters, update] = useReportFilters(options);
  const scroll = useRef(0);
  const [history, setHistory] = useState(false), [tests, setTests] = useState(() => readTests(storageKey));
  const [error, setError] = useState(false), [retry, setRetry] = useState(0);
  const [search, setSearch] = useState(""), [group, setGroup] = useState("all"), [chosen, choose] = useState(null);
  const narrow = useMediaQuery("(max-width: 820px)");
  const today = bangkok(), days = history ? 28 : Number(filters.span), demo = ads.source === "mock";
  const w = useMemo(() => windowOf(today, days), [today, days]);
  const brands = useMemo(
    () => (data.brands ?? []).filter((b) => b.active !== false && inBrandScope({ brand_id: b.id })),
    [data.brands, inBrandScope],
  );
  const brand = brands.some((b) => b.id === filters.brand) ? filters.brand : "all";
  const scope = useMemo(() => brands.filter((b) => brand === "all" || b.id === brand), [brands, brand]);
  const network = filters.network;
  const linked = useMemo(
    () =>
      !demo && scope.some((b) => b.id === "b_td")
        ? (ads.connections ?? []).filter((c) =>
          c.provider === "google" && c.brand_id === "b_td" && c.status !== "disabled"
        )
        : [],
    [demo, scope, ads.connections],
  );
  const { report, loading } = useReport(linked.map((c) => c.id).join(","), w, retry);
  const google = linked.find((c) => c.id === report?.connection?.id);
  const coverage = useCoverage(
    !demo && ads.connections?.find((c) => c.provider === "openai" && scope.some((b) => b.id === c.brand_id))?.id,
    retry,
  );
  const matched = googleMatch(report, google, w);
  const live = useMemo(() => googleDaily(report, google, w), [report, google, w]);
  const { rows, totals, all } = useMemo(() => {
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
  const items = tests.filter((t) => visible(t) && scope.some((b) => b.id === t.brandId));
  const list = rows.filter((r) =>
    visible(r) && [r.name, r.brand, r.id].join(" ").toLowerCase().includes(search.trim().toLowerCase())
  );
  const filtered = list.filter((r) => group === "all" || r.group === group);
  const selected = filtered.find((r) => r.key === chosen) ?? (!narrow && filtered[0]);
  const reset = () => {
    choose(null);
    setGroup("all");
    setSearch("");
  };
  const change = (patch) => {
    reset();
    update(patch);
  };
  const persist = (next) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setTests(next);
      setHistory(true);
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
  return (
    <main className={"aw ox" + (narrow && selected && !history && !failed && !busy ? " ox-reading" : "")}>
      <header className="ox-header">
        <div>
          <h1>Optimize แอด</h1>
          <p>
            {history
              ? "ติดตามผลหลังปรับ · ยอดช่องทางย้อนหลัง 28 วัน"
              : <>{dayOf(w.start)} – {dayOf(w.end)} เทียบ {dayOf(w.before)} – {dayOf(w.until)} · วันเต็มตามเวลาไทย</>}
          </p>
        </div>
        <div className="ox-controls">
          <select value={brand} aria-label="แบรนด์" onChange={(e) => change({ brand: e.target.value })}>
            <option value="all">ทุกแบรนด์</option>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          {!history && (
            <div className="ox-period">
              {[7, 14, 28].map((n) => (
                <button
                  key={n}
                  aria-pressed={days === n}
                  onClick={() => change({ span: String(n) })}
                >
                  {n} วัน
                </button>
              ))}
            </div>
          )}
          <button onClick={refresh} aria-label="โหลดข้อมูลใหม่" disabled={busy}>
            <RefreshCw size={15} />
          </button>
        </div>
      </header>
      <nav className="ox-nav">
        <button
          aria-pressed={!history}
          onClick={() => {
            setHistory(false);
            choose(null);
          }}
        >
          ตรวจแคมเปญ
        </button>
        <button aria-pressed={history} onClick={() => setHistory(true)}>
          <FlaskConical size={15} />การทดลอง ({items.length})
        </button>
        <button onClick={openMeta}>
          <SlidersHorizontal size={15} />เครื่องมืองบ Meta
        </button>
      </nav>
      {demo && <p className="ox-note">โหมดตัวอย่าง · ค่าแอดและผลทั้งหมดเป็นข้อมูลจำลอง</p>}
      {error && <p role="alert">เขียนบันทึกไม่ได้ ตรวจพื้นที่เก็บข้อมูลในเบราว์เซอร์</p>}
      {failed
        ? (
          <p role="alert">
            โหลดข้อมูลโฆษณาไม่สำเร็จ <button onClick={refresh}>ลองใหม่</button>
          </p>
        )
        : busy
        ? <p role="status" className="ox-note">กำลังโหลดค่าแอดและผลรายวัน…</p>
        : (
          <>
            {(!narrow || !selected || history) && (
              <div className="ox-channels">
                {totals.map((t) => (
                  <Channel
                    key={t.provider}
                    t={t}
                    w={w}
                    active={network === t.provider}
                    onClick={() => change({ network: network === t.provider ? "all" : t.provider })}
                  />
                ))}
              </div>
            )}
            <div className="ox-info">
              <button aria-pressed={network === "all"} onClick={() => change({ network: "all" })}>ทุกช่องทาง</button>
              {linked.length > 0 && (
                <span role="status">
                  {loading ? "กำลังอ่าน Google Ads และเว็บ…" : live ? "Google Ads · ข้อมูลรายวันจาก API" : (
                    <>
                      Google API ไม่พร้อม · ใช้ข้อมูลที่ซิงก์ไว้{" "}
                      <button
                        onClick={() => setRetry((v) => v + 1)}
                      >
                        ลองใหม่
                      </button>
                    </>
                  )}
                </span>
              )}
              <span>แยกผลตามนิยามของแต่ละช่องทาง</span>
            </div>
            {history
              ? <History items={items} rows={all} today={today} remove={(t) => persist(tests.filter((x) => x !== t))} />
              : (
                <div className="ox-work">
                  {(!narrow || !selected) && (
                    <section className="ox-queue">
                      <div className="ox-tools">
                        <label>
                          <Search size={16} />
                          <input
                            type="search"
                            placeholder="ค้นหาแคมเปญ"
                            aria-label="ค้นหาแคมเปญ"
                            value={search}
                            onChange={(e) => {
                              choose(null);
                              setSearch(e.target.value);
                            }}
                          />
                        </label>
                        <select
                          aria-label="สถานะการวิเคราะห์"
                          value={group}
                          onChange={(e) => {
                            choose(null);
                            setGroup(e.target.value);
                          }}
                        >
                          {Object.entries({ all: "ทั้งหมด", ...groups }).map(([key, label]) => (
                            <option key={key} value={key}>
                              {label} ({key === "all" ? list.length : list.filter((r) =>
                                r.group === key
                              ).length})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="ox-list" key={network + group + brand + w.start + search}>
                        {filtered.map((r) => (
                          <button
                            key={r.key}
                            className={"ox-item ox-" + r.group}
                            aria-pressed={selected?.key === r.key}
                            onClick={() => open(r)}
                          >
                            <span className="ox-flex">
                              <PlatformIcon channel={channels[r.provider]} size={16} />
                              {r.brand}
                              <span className="ox-badge">{groups[r.group]}</span>
                            </span>
                            <b>{r.name}</b>
                            <span className="ox-flex">
                              {cash(r.now.spend, r.currency)} · {num(r.now.results)} {r.unit || "ผล"}
                              <small>{r.change != null ? "ต่อผล " + percent(r.change) : ""}</small>
                              <ChevronRight size={14} />
                            </span>
                          </button>
                        ))}
                        {!filtered.length && (
                          <div className="ox-empty">
                            <p>ไม่พบแคมเปญที่ตรงกับตัวกรอง</p>
                            <button onClick={() => change({ brand: "all", network: "all" })}>ล้างตัวกรอง</button>
                          </div>
                        )}
                      </div>
                    </section>
                  )}
                  {selected
                    ? (
                      <DetailPanel
                        key={selected.key + w.start}
                        r={selected}
                        w={w}
                        ads={ads}
                        report={matched ? report.result : null}
                        loading={loading}
                        rows={rows}
                        exists={tests.some((t) => t.key === selected.key && t.day === today)}
                        save={(t) => persist([t, ...tests])}
                        history={() => setHistory(true)}
                        onBack={narrow ? back : null}
                      />
                    )
                    : !narrow && <p className="ox-empty">เลือกช่วงหรือช่องทางที่มีข้อมูลรายแคมเปญ</p>}
                </div>
              )}
          </>
        )}
    </main>
  );
}
