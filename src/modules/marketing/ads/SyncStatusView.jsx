/* สถานะ Sync (รื้อใหม่ 17 ก.ย. · รื้อหน้าตาอีกรอบ 9 ธ.ค. 69: คำตัดสินเป็นประโยคใหญ่บนพื้นหน้า ไม่มีกล่องซ้อน ดู syncStatus.css) — ตอบคำถามเดียว: ข้อมูลแต่ละแหล่งมาครบ สด เชื่อถือได้ไหม และต้องแก้อะไร
   โครง: สรุปบนสุด → เรื่องที่ควรดู → ตารางแหล่งข้อมูล (แหล่งละแถว) → แท็บรายละเอียด (บัญชี Meta · ยอดขาย · สิทธิ์และคีย์ · ประวัติ)
   โหลดแยกทีละส่วน — ส่วนไหนยังไม่มาขึ้น "กำลังตรวจ…" ห้ามสรุปว่า "ยังไม่มี" จากค่าเก่า (บั๊กหน้าเดิมบน production)
   logic อยู่ใน syncOverview.js (มีเทส) · ไฟล์นี้ประกอบหน้าและสั่งงานเท่านั้น */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle, CalendarClock, Check, CheckCircle2, ChevronDown, ChevronRight, FileUp, Clock3, Database, Download, Image as ImageIcon, Info,
  KeyRound, LoaderCircle, Plus, Radar, ReceiptText, RefreshCw, Scale, ShoppingBag, X,
} from "lucide-react";
import { useAuth } from "../../../foundation/auth/AuthContext.jsx";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { useApp } from "../useMkt.jsx";
import { Pagination } from "../ui/Pagination.jsx";
import { scrollToList } from "../ui/pagination.js";
import { usePagination } from "../ui/usePagination.js";
import { cronHealth, normalizeCronTicks, normalizeSyncRuns, syncAccountRows } from "./adsDataHealth.js";
import { ADS_PROVIDERS } from "./adsConnectorContract.js";
import { applyConnectionResult, applyCoverage, applyReconciliation, latestReconcileByConnection, runSyncJobs, syncCreativesFor } from "./adsConnectionSync.js";
import { missingDaysOf, planSyncJobs, runsCovering } from "../../../../supabase/functions/_shared/adsBackfill.js";
import { todayInTimeZone } from "../../../../supabase/functions/_shared/metaInsights.js";
import { DAILY_RUN_LABEL, DAILY_WINDOW_LABEL } from "../../../../supabase/functions/_shared/dailySchedule.js";
import { SALES_MIN_LOOKBACK_DAYS } from "../../../../supabase/functions/_shared/salesBridge.js";
import { failedSalesTasks } from "../../../../supabase/functions/_shared/salesJobs.js";
import { monthsBackStart } from "../../../../supabase/functions/_shared/salesInventory.js";
import { adsErrorText } from "./adsSyncMessages.js";
import { loadPilotFacts } from "./useAdsData.js";
import { useResources } from "./useResources.js";
import { AccessPanel, CoverageTable, GoalMatrix, InventoryList, SalesCheckResult } from "./SalesSyncPanels.jsx";
import { BrandMark } from "./BrandMark.jsx";
import { dayLabel, fmtInt, fmtPct } from "../dash/charts/theme.js";
import { ImportSpendPanel } from "./ImportSpendPanel.jsx";
import { FileAccountDialog } from "./FileAccountDialog.jsx";
import { SALES_BRAND_IDS, jkSourceRow, JK_BRAND_ID, backfillRanges, creativeRunView, goalGaps, latestBy } from "./syncSources.js";
import { ago, agoHours, creativeSourceRow, fileImportSourceRow, historyTimeline, lastClock, metaSourceRow, nextSyncAt, apiSourceRow, openAiSourceRow, salesSourceRow, snapshotSourceRow, syncIssues, syncVerdict } from "./syncOverview.js";
import { ALL_STEPS, factsLabel, newRun, runEnded, runHeadline, setStep, stepRows } from "./syncProgress.js";
import { LeaveGuard } from "./LeaveGuard.jsx";
import { freshnessTrack } from "./freshnessTrack.js";
import { mergeGoals, mergedGoalRows } from "./goalOverrides.js";
import { isSupabaseConfigured } from "../../../foundation/data/supabaseClient.js";
import { Phrases } from "../ui/Phrases.jsx";
import "./adsWorkspace.css";
import "./syncStatus.css";

// A request may return 200 with a skipped source or partial result.
function salesRunFailure(result) {
  if (result?.error || result?.skipped) return result.error || result.skipped;
  const failed = failedSalesTasks(result);
  if (failed.length) return result[failed[0]]?.error || "SALES_SYNC_FAILED";
  return !Number.isFinite(result?.written) || ["failed", "partial"].includes(result?.status) ? "SALES_SYNC_FAILED" : null;
}

const when = (value) => value ? new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—";
const clock = (value) => value ? new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "—";

const TABS = [["meta", "บัญชี Meta"], ["sales", "ยอดขาย"], ["access", "สิทธิ์และคีย์"], ["history", "ประวัติ"]];
/* ช่องทางที่ปุ่ม "ดึงค่าแอด" ดึงผ่าน API ได้ — Google ยังไม่แตะ (spec 2026-12-10) · ขั้น Creative เป็นของ Meta อย่างเดียว */
const API_SYNC_PROVIDERS = ["meta", "google", "openai"];
const LEVEL = { bad: "ต้องแก้", warn: "เตือน", wait: "รอคนอื่น" };
const STATE_ICON = { ok: CheckCircle2, bad: AlertTriangle, warn: AlertTriangle, waiting: Clock3, muted: Clock3, loading: LoaderCircle };
const SOURCE_ICON = { meta: Database, creative: ImageIcon, sales: ReceiptText, billing: CalendarClock, upload: FileUp };
/* เรื่องที่ควรดูแต่ละเรื่องอยู่แท็บไหน — ใช้ทั้งปุ่ม "ดูรายละเอียด" และป้ายจำนวนบนแท็บ */
/* ChatGPT Ads ไม่มีแท็บในหน้านี้ (รีวิวรอบ 1 ข้อ M5) — ไม่ผูกกับแท็บ Meta · ไปหน้าตั้งค่าแทน (ดู issueAction) */
const tabOfIssue = (issue) => issue.key === "token" ? "access" : issue.tab ?? (issue.source === "sales" ? "sales" : ["openai","google"].includes(issue.source) ? null : issue.source ? "meta" : null);
const worstTone = (list) => list.some((item) => item.level === "bad") ? "bad" : list.some((item) => item.level === "warn") ? "warn" : "muted";
const HISTORY_FILTERS = [["all", "ทั้งหมด"], ["meta", "Meta"], ["sales", "ยอดขาย"], ["creatives", "Creative"], ["cron", "รอบอัตโนมัติ"]];

function StateChip({ state, label }) {
  const Icon = STATE_ICON[state] ?? Clock3;
  return <span className={`sy-chip ${state}`}><Icon size={13} aria-hidden="true" className={state === "loading" ? "spin" : undefined} />{label}</span>;
}

function Skeleton({ lines = 1, wide = false }) {
  return <span className="sy-skel-group" aria-hidden="true">{Array.from({ length: lines }, (_, i) => <span key={i} className={`sy-skel${wide ? " wide" : ""}`} />)}</span>;
}

/** แถวแหล่งข้อมูล — แหล่งละแถว ตอบ 3 อย่างเหมือนกัน: สถานะ · สดแค่ไหน · ครบแค่ไหน */
/* ไทม์ไลน์ของรอบที่ผู้ใช้กดเอง — ปุ่มเดียวทำหลายขั้น ต้องเห็นว่าอยู่ขั้นไหนและได้เท่าไหร่
   จอแคบเรียงลง จอกว้างเรียงข้าง (เส้นเชื่อมทำด้วย ::after ของ li) */
/* ไทม์ไลน์รอบดึงข้อมูล (รื้อ 9 ธ.ค. 69 "ครีเอทมาได้เต็มที่"): รางแบ่งช่องละขั้น — ขั้นที่กำลังทำมีแสงวิ่ง
   ขั้นเสร็จเขียว ล้มแดง รอคิวเป็นรางเปล่า · ใต้รางเป็นคำบอกสถานะทุกขั้น (สีไม่ใช่ตัวบอกอย่างเดียว)
   note = คำเตือน "อย่าออกจากหน้านี้" วางหัวไทม์ไลน์ ไม่ใช่แถบเหลืองแยกบรรทัด */
export function SyncTimeline({ rows = [], headline = null, onHide = null, note = null }) {
  if (!rows.length) return null;
  const MARK = { done: Check, partial: AlertTriangle, failed: X, running: LoaderCircle };
  return <div className="sy-run" aria-label="ความคืบหน้าการดึงข้อมูล" style={{ "--steps": rows.length }}>
    <div className="sy-run-top">
      {headline && <p className={`sy-run-head ${headline.state}`} role="status" aria-live="polite">{headline.text}</p>}
      {note}
      {onHide && <button type="button" className="sy-run-hide" onClick={onHide}>ซ่อนไทม์ไลน์</button>}
    </div>
    <div className="sy-run-bar" aria-hidden="true">{rows.map((row) => <i key={row.key} className={row.tone} />)}</div>
    <ol>
      {rows.map((row) => {
        const Mark = MARK[row.state];
        return <li key={row.key} className={`${row.tone}${row.last ? " last" : ""}`}>
          <small className="sy-run-step"><span className="sy-run-mark" aria-hidden="true">{Mark ? <Mark size={11} className={row.state === "running" ? "spin" : undefined} /> : <i />}</span>ขั้นที่ {row.step}</small>
          <b>{row.label}</b>
          <span className={`sy-run-state ${row.tone}`}>{row.stateLabel}{row.detail ? ` · ${row.detail}` : ""}</span>
          <small className="sy-run-sub">{row.sub}</small>
        </li>;
      })}
    </ol>
  </div>;
}

/* ราง "ความสด" (9 ธ.ค. 69): ดึงล่าสุด ──●ตอนนี้────── รอบถัดไป · ขีดทุก 3 ชั่วโมงเวลาไทย
   ป้ายขีดที่ชิด "ตอนนี้" หรือชิดปลายรางซ่อนไว้ ไม่ให้ตัวหนังสือชนกัน */
function FreshTrack({ last, next, now, tone }) {
  const track = freshnessTrack({ last, next, now });
  const nextDay = next && todayInTimeZone(new Date(next), TZ) !== todayInTimeZone(new Date(now), TZ) ? "พรุ่งนี้" : "วันนี้";
  const align = !track ? null : track.pct < 0.12 ? "start" : track.pct > 0.88 ? "end" : "mid";
  return <div className={`sy-fresh ${tone}`}>
    <div className="sy-fresh-ends">
      <p>ข้อมูลล่าสุด <b>{last ? lastClock(last, now) : "—"}</b> <span>{last ? ago(last, now) : "ยังไม่มีข้อมูล"}</span></p>
      <p className="next">ดึงค่าแอดรอบถัดไป <b>{next ? clock(next) : "—"}</b> <span>{next ? nextDay : ""}</span></p>
    </div>
    {track && <div className="sy-fresh-rail" role="img" aria-label={`ผ่านไปแล้ว ${Math.round(track.pct * 100)}% ของช่วงจากดึงล่าสุดถึงรอบถัดไป`} style={{ "--p": track.pct }}>
      <i className="sy-fresh-fill" />
      {track.ticks.map((tick) => {
        const quiet = Math.abs(tick.pct - track.pct) < 0.1 || tick.pct < 0.05 || tick.pct > 0.95;
        return <span key={tick.label + tick.pct} className="sy-fresh-tick" style={{ "--x": tick.pct }}>{!quiet && <em>{tick.label}</em>}</span>;
      })}
      <span className={`sy-fresh-now ${align}`}><em>ตอนนี้ {clock(now)}</em></span>
    </div>}
  </div>;
}

/* แถวแหล่งข้อมูล (รื้อ 9 ธ.ค. 69): ไอคอนในช่องเหลี่ยม · ปกติ = เงียบ ผิดปกติ = เด่น
   ปุ่มรายละเอียดเป็นลูกศรท้ายแถว และขยายพื้นที่กดเต็มแถวด้วย CSS (::after) — กดตรงไหนของแถวก็เปิดได้ */
function SourceRow({ row, onOpen }) {
  const Icon = SOURCE_ICON[row.icon] ?? Database;
  const loading = row.state === "loading";
  return <div className={`sy-src${onOpen ? " is-link" : ""}`} role="row">
    <div role="cell" className="sy-src-name"><span className="sy-src-ico" aria-hidden="true"><Icon size={16} /></span><span><b>{row.name.replace(/ · /g, "\u00a0·\u00a0")}</b>{row.sub && <small title={row.subTitle || undefined}>{row.sub}</small>}</span></div>
    <div role="cell"><StateChip state={row.state} label={row.stateLabel} /></div>
    <div role="cell" className="sy-src-fact" data-label="สดแค่ไหน">{loading ? <Skeleton lines={2} /> : row.fresh ? <><b><Phrases text={row.fresh.text} /></b>{row.fresh.sub && <small><Phrases text={row.fresh.sub} /></small>}</> : <b>—</b>}</div>
    <div role="cell" className="sy-src-fact" data-label="ครบแค่ไหน">{loading ? <Skeleton lines={2} /> : row.complete ? <><b><Phrases text={row.complete.text} /></b>{row.complete.sub && <small><Phrases text={row.complete.sub} /></small>}</> : <small>{row.hint ?? "—"}</small>}</div>
    <div role="cell" className="sy-src-go">{onOpen && <button type="button" onClick={onOpen} aria-label={`ดูรายละเอียด ${row.name}`}><ChevronRight size={16} aria-hidden="true" /></button>}</div>
  </div>;
}

/* กลุ่มแหล่งข้อมูลตามเส้นทาง (ค่าโฆษณา / ยอดขาย) — หัวกลุ่มสรุปสถานะไว้ตรงคอลัมน์สถานะ อ่านลงมาเป็นแนวเดียวกัน */
const GROUP_TONE = ["bad", "warn", "waiting"];
function groupSummary(states) {
  if (states.includes("loading")) return { tone: "loading", text: "กำลังตรวจ…" };
  const count = (state) => states.filter((value) => value === state).length;
  const parts = [["bad", "ต้องแก้"], ["warn", "เตือน"], ["waiting", "รอเชื่อม"]].filter(([state]) => count(state)).map(([state, label]) => `${label} ${count(state)}`);
  return parts.length ? { tone: GROUP_TONE.find((state) => count(state)), text: parts.join(" · ") } : { tone: "ok", text: "ปกติทั้งหมด" };
}
function SourceGroup({ title, states, children }) {
  const sum = groupSummary(states);
  return <div role="rowgroup" aria-label={title} className="sy-src-group">
    <div role="row" className="sy-src-group-head">
      <div role="cell" className="sy-src-group-title"><b>{title}</b><span>{states.length} แหล่ง</span></div>
      <div role="cell"><span className={`sy-src-group-sum ${sum.tone}`}>{sum.text}</span></div>
    </div>
    {children}
  </div>;
}

/** ช่อง Creative ของบัญชี: จำนวนชิ้น · ภาพจริงจากโพสต์ · ปัญหาของรอบล่าสุด (ไม่มีปัญหา = บอกเวลารีเฟรช) */
function CreativeCell({ account, run }) {
  if (!account.connectionId) return <div role="cell" data-label="Creative"><b>—</b><small>ยังไม่ได้เชื่อม</small></div>;
  if (!run) return <div role="cell" data-label="Creative"><b>—</b><small>ยังไม่มีรอบที่บันทึก</small></div>;
  const view = creativeRunView(run);
  const problem = view.needsReconnect ? ["bad", "ต้องเชื่อม Meta ใหม่"]
    : run.status === "error" ? ["bad", view.errorText ?? "รีเฟรชไม่สำเร็จ"]
      : view.missingPages ? ["warn", `เข้าไม่ถึง ${view.missingPages} เพจ`]
        : run.status === "partial" ? ["warn", "ได้ไม่ครบ"] : null;
  return <div role="cell" data-label="Creative">
    <b>{fmtInt(view.total)} ชิ้น{view.postMediaPct != null && <span className="sy-acct-soft"> · ภาพจริง {fmtPct(view.postMediaPct)}</span>}</b>
    {problem ? <small className={`sy-acct-flag ${problem[0]}`}>{problem[1]}</small>
      : <small>รีเฟรช {clock(run.started_at)}{view.hash ? ` · คลัง ${view.hash}` : ""}</small>}
  </div>;
}

/** แถวบัญชี Meta ในแท็บ — โลโก้/โมโนแกรมแบรนด์ · สถานะ · ความสด · Creative ในแถวเดียว */
function AccountRow({ row, brand, run }) {
  const state = row.state === "healthy" ? "ok" : row.state === "error" || row.state === "missing" ? "bad" : row.state === "stale" || row.state === "syncing" ? "warn" : "waiting";
  return <div className="sy-acct" role="row">
    <div role="cell" className="sy-acct-name"><BrandMark brand={brand} size={32} /><span><b>{row.brand}</b><small>{row.provider} · {row.accountId}</small></span></div>
    <div role="cell"><StateChip state={state} label={row.label} /></div>
    <div role="cell" data-label="ดึงล่าสุด"><b>{row.lastSuccessAt ? when(row.lastSuccessAt) : "ยังไม่เคยสำเร็จ"}</b><small>{agoHours(row.ageHours)}</small></div>
    <div role="cell" data-label="วันที่ขาด"><b>{row.missingDays ? `${row.missingDays} วัน` : row.connected ? "ไม่มี" : "—"}</b><small>{row.errorCode ? adsErrorText(row.errorCode, row.errorCode) : row.creativeEnabled ? "รวม Creative" : "สถิติเท่านั้น"}</small></div>
    <div role="cell" data-label="ตรวจยอดกับ Meta"><b>{row.reconciliation?.ready ? "ผ่าน 7 และ 30 วัน" : "ยังไม่ผ่าน"}</b><small>{row.reconciliation?.ready ? "ตรงกับ Ads Manager" : "รอรอบตรวจยอด"}</small></div>
    <CreativeCell account={row} run={run} />
  </div>;
}

const ACCOUNT_ORDER = { error: 5, missing: 4, stale: 3, waiting: 2, syncing: 1, healthy: 0 };
const ACCOUNT_COLS = ["บัญชี", "สถานะ", "ดึงล่าสุด", "วันที่ขาด", "ตรวจยอดกับ Meta", "Creative"];
/** บัญชี Meta + Creative ตารางเดียว (รื้อ 10 ธ.ค. 69 — เดิมไล่บัญชีชุดเดียวกันสองตาราง) · ปัญหาขึ้นก่อน */
export function MetaAccountTable({ accounts = [], brands = [], latestByConnection = new Map() }) {
  const brandOf = new Map(brands.map((brand) => [brand.id, brand]));
  const sorted = [...accounts].sort((a, b) => (ACCOUNT_ORDER[b.state] ?? 0) - (ACCOUNT_ORDER[a.state] ?? 0));
  return <div className="sy-acct-table" role="table" aria-label="บัญชี Meta">
    <div className="sy-acct head" role="row">{ACCOUNT_COLS.map((label) => <span role="columnheader" key={label}>{label}</span>)}</div>
    {sorted.map((row) => <AccountRow key={row.key} row={row}
      brand={brandOf.get(row.brandId) ?? { id: row.brandId, name: row.brand }}
      run={row.connectionId ? latestByConnection.get(row.connectionId) ?? null : null} />)}
  </div>;
}

const HISTORY_SIZES = [20, 50];
const TZ = "Asia/Bangkok";
const dayKey = (value) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
const dayHead = (value) => new Intl.DateTimeFormat("th-TH", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
const hhmm = (value) => new Intl.DateTimeFormat("th-TH", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
const TONE_ICON = { ok: CheckCircle2, warn: AlertTriangle, bad: AlertTriangle, muted: Clock3 };
const KIND_ICON = { meta: Database, sales: ShoppingBag, inventory: Radar, creatives: ImageIcon, cron: Clock3 };

/** ประวัติรอบ: จัดกลุ่มตามวัน (เวลาไทย) · หน้าละ 20 · เปลี่ยนตัวกรองกลับหน้า 1 */
export function HistoryList({ items, filter, onFilter }) {
  const top = useRef(null);
  const pager = usePagination(items, { storageKey: "ssb.sync.historyPageSize", sizes: HISTORY_SIZES, defaultSize: 20, resetKey: filter });
  // โหลดมาจำนวนจำกัด (ไม่ใช่ทั้ง 90 วัน) — บอกให้รู้ว่าเริ่มตั้งแต่เมื่อไร ไม่งั้นดูเหมือนมีแค่นั้น
  const oldest = items.length ? items[items.length - 1].at : null;
  const perDay = new Map();
  for (const item of items) { const key = item.at ? dayKey(item.at) : "unknown"; perDay.set(key, (perDay.get(key) ?? 0) + 1); }
  const groups = [];
  for (const item of pager.pageItems) {
    const key = item.at ? dayKey(item.at) : "unknown";
    if (groups.at(-1)?.key !== key) groups.push({ key, at: item.at, items: [] });
    groups.at(-1).items.push(item);
  }
  return <div className="sy-history" ref={top}>
    <div className="sy-filter" role="group" aria-label="กรองประวัติ">{HISTORY_FILTERS.map(([key, label]) => <button type="button" key={key} aria-pressed={filter === key} onClick={() => onFilter(key)}>{label}</button>)}</div>
    <p className="sy-note">ดึงอัตโนมัติวันละครั้งตอน {DAILY_RUN_LABEL} น. (รอบ {DAILY_WINDOW_LABEL} เก็บงานที่ค้าง) · ทุกแหล่งดึงวันละครั้ง · รอบที่ไม่มีงานไม่แสดง{oldest ? ` · แสดงตั้งแต่ ${new Intl.DateTimeFormat("th-TH", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }).format(new Date(oldest))} (ระบบเก็บไว้ 90 วัน)` : ""}</p>
    {items.length ? <>
      {groups.map((group) => <section className="sy-day" key={group.key}>
        <h4>{group.at ? dayHead(group.at) : "ไม่ทราบวัน"}<span>{perDay.get(group.key)} รายการ</span></h4>
        <ol className="sy-timeline">{group.items.map((item) => {
          const KindIcon = KIND_ICON[item.kind] ?? Clock3;
          const ToneIcon = TONE_ICON[item.tone] ?? Clock3;
          return <li key={item.id}>
            <time dateTime={item.at}>{item.at ? hhmm(item.at) : "—"}</time>
            <span className="sy-tl-kind" aria-hidden="true"><KindIcon size={15} /></span>
            <span className="sy-tl-main"><b>{item.title}</b>{item.detail && <small>{item.detail}</small>}</span>
            <span className="sy-tl-who">{item.auto ? "อัตโนมัติ" : "กดเอง"}</span>
            <span className={`sy-chip ${item.tone}`}><ToneIcon size={12} aria-hidden="true" />{item.statusLabel}</span>
          </li>;
        })}</ol>
      </section>)}
      <Pagination pager={pager} sizes={HISTORY_SIZES} unit="รายการ" label="แบ่งหน้าประวัติ" onChange={() => scrollToList(top)} />
    </> : <div className="sy-empty"><Clock3 size={22} aria-hidden="true" /><strong>ยังไม่มีประวัติในหมวดนี้</strong></div>}
  </div>;
}

export function SyncStatusView() {
  const { data, toast } = useApp();
  const { user, demo } = useAuth();
  const navigate = useNavigate();
  const canSync = !demo && user?.role === "team_lead";
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([key]) => key === params.get("tab")) ? params.get("tab") : "meta";
  const setTab = (key) => setParams((p) => { const next = new URLSearchParams(p); next.set("tab", key); return next; }, { replace: true });
  const [historyFilter, setHistoryFilter] = useState("all");
  const today = todayInTimeZone(new Date(), "Asia/Bangkok");
  const salesSince = monthsBackStart(today, 3);
  const brands = useMemo(() => (data.brands ?? []).filter((brand) => brand.active !== false), [data.brands]);

  /* เข้าหน้านี้ซ้ำ = เห็นสถานะรอบก่อนทันทีแล้วโหลดใหม่เบื้องหลัง · จำแยกตามผู้ใช้ (บางชุดอ่านได้เฉพาะหัวหน้าทีม) */
  const [res, reload] = useResources({
    syncRuns: () => apiClient.ads.recentSyncs(300),
    // สถานะบัญชีจริงอ่านได้ทุกคนที่ล็อกอิน (RLS read authenticated) — ถ้ากั้นเฉพาะหัวหน้าทีม คนอื่นจะเห็นค่าเก่าในหน้าตั้งค่า
    connections: !demo ? () => apiClient.ads.connections() : null,
    recons: () => apiClient.ads.reconciliations(),
    coverage: !demo ? () => apiClient.ads.syncCoverage({ includeRejected: true }) : null,
    ticks: () => apiClient.ads.cronTicks(300),
    pipes: () => apiClient.ads.pipelineRuns({ limit: 200 }),
    // หน้านี้ต้องเห็นยอด JUNTAKARN (source 'tmk') ด้วย ไม่งั้นแถว JK บอก "รอเชื่อมแหล่งข้อมูล" ทั้งที่ข้อมูลเข้าฐานแล้ว
    facts: () => apiClient.ads.businessFacts({ from: salesSince, to: today, sources: ["crm", "tmk"] }),
    goals: () => apiClient.ads.salesGoals(`${today.slice(0, 7)}-01`),
    goalOverrides: () => apiClient.ads.goalOverrides({ months: [`${today.slice(0, 7)}-01`] }),
    oauth: () => apiClient.ads.oauthStatus(),
    // RLS อ่านได้เฉพาะ team_lead — คนอื่นไม่ยิงเลย (แถวจะบอก "เฉพาะหัวหน้าทีม" ตรงๆ)
    snapshots: !demo && user?.role === "team_lead" ? () => apiClient.ads.accountSnapshots() : null,
    // ประวัติการนำเข้าไฟล์ (ChatGPT ads) — ใช้บอกว่าอัปล่าสุดเมื่อไร และเตือนเมื่ออัปไฟล์เดิมซ้ำ
    importBatches: !demo ? () => apiClient.ads.importBatches() : null,
  }, { cacheKey: user?.id ? `${user.id}|${user.role ?? ""}|${demo ? "demo" : "real"}` : null });
  useEffect(() => { reload(); }, [reload, canSync, demo]);
  const ready = (...keys) => keys.every((key) => res[key]?.settled);
  const dataOf = (key, fallback) => res[key]?.data ?? fallback;
  const anyLoading = Object.values(res).some((item) => item.loading) || Object.keys(res).length === 0;

  /* สถานะบัญชีจริงจากฐานทับ mapping ใน settings (แสดงผลเท่านั้น ไม่บันทึกกลับ) */
  const saved = data.settings?.ads_control;
  /* บัญชีที่ดึงผ่าน API: Meta + ChatGPT Ads (API key) — แถวไฟล์ของ openai (config.source = file) ไม่ใช่การเชื่อม API ไม่นับตรงนี้ */
  const dbConnections = useMemo(() => (res.connections?.data ?? null)?.filter((c) => API_SYNC_PROVIDERS.includes(c.provider) && c.config?.source !== "file") ?? null, [res.connections?.data]);
  const config = useMemo(() => {
    let merged = saved ?? {};
    if (dbConnections) for (const provider of API_SYNC_PROVIDERS) merged = applyConnectionResult(merged, { connections: dbConnections.filter((c) => c.provider === provider) }, provider);
    const coverageRuns = res.coverage?.data ?? [];
    const missing = new Map((dbConnections ?? []).map((c) => [c.id, missingDaysOf(runsCovering(coverageRuns, c), todayInTimeZone(new Date(), c.timezone), c.config?.backfillDays)]));
    for (const provider of API_SYNC_PROVIDERS) merged = applyCoverage(merged, missing, provider);
    return applyReconciliation(merged, latestReconcileByConnection(res.recons?.data ?? []));
  }, [saved, dbConnections, res.coverage?.data, res.recons?.data]);
  /* บัญชีที่ป้อนข้อมูลด้วยไฟล์ — ไม่ผ่าน OAuth จึงไม่อยู่ใน config/mapping ปกติ ติดชื่อแบรนด์ให้อ่านง่าย */
  const fileConnections = useMemo(() => {
    const brandName = new Map(brands.map((brand) => [brand.id, brand.name]));
    return (res.connections?.data ?? []).filter((c) => c.config?.source === "file")
      .map((c) => ({ ...c, brand_name: brandName.get(c.brand_id) ?? "" }));
  }, [res.connections?.data, brands]);
  const accounts = useMemo(() => syncAccountRows(config, brands), [config, brands]);
  const metaAccounts = accounts.filter((row) => row.providerId === "meta");
  const openAiAccounts = accounts.filter((row) => row.providerId === "openai");
  const ticks = useMemo(() => normalizeCronTicks(dataOf("ticks", [])), [res.ticks?.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const syncRuns = useMemo(() => normalizeSyncRuns(dataOf("syncRuns", [])), [res.syncRuns?.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const pipes = dataOf("pipes", []);
  const facts = dataOf("facts", []);
  // เป้าที่หน้านี้ใช้ = ค่าที่ merge แล้ว (ที่แก้ในหน้าตั้งค่าชนะ) ไม่งั้นตารางเป้าจะบอกว่า "ยังไม่ตั้ง" ทั้งที่ตั้งไว้แล้ว
  const goals = useMemo(() => mergedGoalRows(mergeGoals(dataOf("goals", []), dataOf("goalOverrides", []))), [res.goals?.data, res.goalOverrides?.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const authorizations = res.oauth?.data?.authorizations ?? [];
  const now = Date.now();
  const importBatches = dataOf("importBatches", []);
  const [addFileAccount, setAddFileAccount] = useState(false);

  const rows = {
    meta: metaSourceRow({ accounts: metaAccounts, ready: ready("connections", "coverage", "recons"), now }),
    // null เมื่อยังไม่ได้ผูกบัญชี ChatGPT Ads แบบ API — ไม่ขึ้นแถวเปล่า
    google: apiSourceRow("google", { accounts, ready: ready("connections", "coverage"), now }),
    openai: openAiSourceRow({ accounts: openAiAccounts, ready: ready("connections", "coverage"), now }),
    creatives: creativeSourceRow({ runs: pipes, accounts: metaAccounts, ready: ready("pipes", "connections"), now }),
    sales: salesSourceRow({ runs: pipes, facts, ready: ready("pipes", "facts"), today, now }),
    snapshots: snapshotSourceRow({ snapshots: res.snapshots?.data ?? [], ready: ready("snapshots"),
      allowed: !demo && user?.role === "team_lead", now }),
    // null เมื่อยังไม่มีบัญชีแบบไฟล์ — ไม่ขึ้นแถวเปล่าให้คนที่ไม่ได้ใช้ช่องทางนี้
    fileImport: fileImportSourceRow({ connections: fileConnections, batches: importBatches, ready: ready("connections", "importBatches"), now }),
  };
  // โหลดส่วนไหนไม่สำเร็จ = บอกที่แถวนั้น ไม่ปล่อยให้ดูเหมือนไม่มีข้อมูล
  const failedLoad = (keys, row) => keys.some((key) => res[key]?.error && res[key]?.data == null) ? { ...row, state: "bad", stateLabel: "โหลดสถานะไม่สำเร็จ", hint: "กดตรวจใหม่", fresh: null, complete: null, loadFailed: true } : row;
  rows.meta = failedLoad(["connections", "recons"], rows.meta);
  if (rows.google) rows.google = failedLoad(["connections"], rows.google);
  if (rows.openai) rows.openai = failedLoad(["connections"], rows.openai);
  rows.creatives = failedLoad(["pipes"], rows.creatives);
  rows.sales = failedLoad(["pipes", "facts"], rows.sales);
  if (rows.snapshots.state !== "muted") rows.snapshots = failedLoad(["snapshots"], rows.snapshots);
  const cron = res.ticks?.settled && !res.ticks?.error ? cronHealth(ticks) : null;
  const issues = syncIssues({
    rows, cron, now,
    authorizations: { ready: ready("oauth") && !res.oauth?.error, items: authorizations },
    goals: {
      ready: ready("goals", "goalOverrides") && !res.goals?.error,
      missingByBrand: brands.filter((brand) => SALES_BRAND_IDS.includes(brand.id)).map((brand) => ({ name: brand.name, missing: goalGaps(goals.find((goal) => goal.brand_id === brand.id), brand.id).missing })),
    },
  });
  const verdict = syncVerdict({ loading: anyLoading, issues });
  const tabIssues = Object.fromEntries(TABS.map(([key]) => [key, issues.filter((issue) => tabOfIssue(issue) === key)]));
  /* โหลดสถานะ Meta ไม่สำเร็จ = ไม่รู้ว่าข้อมูลล่าสุดเมื่อไร — เดิมหยิบเวลาเก่าใน settings มาขึ้น "6 วันก่อน" (ทดสอบละเอียดรอบ 2 · 27 ก.ย.) */
  const lastData = [rows.meta.state !== "loading" && !rows.meta.loadFailed ? metaAccounts.map((row) => row.lastSuccessAt).filter(Boolean).sort().at(-1) : null, pipes.filter((run) => run.pipeline === "sales" && run.status !== "failed").map((run) => run.started_at).sort().at(-1)].filter(Boolean).sort().at(-1);
  // บัญชีที่ดึงนานสุดถึงคิวก่อน — ใช้บอกเวลาดึงค่าแอดรอบถัดไปจริง (tick ที่ไม่มีงานไม่นับ)
  const oldestMetaSync = metaAccounts.filter((row) => row.connected).map((row) => row.lastSuccessAt).filter(Boolean).sort()[0] ?? null;
  const unusedProviders = ADS_PROVIDERS.filter((provider) => provider.id !== "meta" && !accounts.some((row) => row.providerId === provider.id)).map((provider) => provider.name);
  /* JUNTAKARN อ่านจากระบบ TMK Operation — มีแถวของตัวเองที่บอกนิยามที่ต่าง (ไม่ปนกับแบรนด์ที่ยังไม่มีแหล่ง) */
  const jk = jkSourceRow(facts, { today, runs: pipes });
  const jkReady = ready("pipes", "facts");
  const jkBrand = brands.find((brand) => brand.id === JK_BRAND_ID) ?? null;
  const waitingBrands = brands.filter((brand) => !SALES_BRAND_IDS.includes(brand.id) && brand.id !== JK_BRAND_ID);
  const timeline = useMemo(() => historyTimeline({ ticks, syncRuns, pipelineRuns: pipes, accounts: metaAccounts, kind: historyFilter, limit: 1000 }), [ticks, syncRuns, pipes, metaAccounts, historyFilter]);

  /* ── งานที่สั่งได้ (หัวหน้าทีม) ── */
  const [syncing, setSyncing] = useState(null);
  const [run, setRun] = useState(null);          // ไทม์ไลน์ของรอบที่กดเอง (ดูที่ SyncTimeline)
  const [reconciling, setReconciling] = useState(false);
  const [salesBusy, setSalesBusy] = useState(null);
  const [checkResult, setCheckResult] = useState(null);
  const menuRef = useRef(null);
  const closeMenu = () => { if (menuRef.current) menuRef.current.open = false; };
  // เมนูแบบ details ไม่ปิดเองเมื่อคลิกข้างนอก / กด Esc — ปิดให้ แล้วคืนโฟกัสที่ปุ่มเมนู
  useEffect(() => {
    const onDown = (event) => { if (menuRef.current?.open && !menuRef.current.contains(event.target)) closeMenu(); };
    const onKey = (event) => { if (event.key === "Escape" && menuRef.current?.open) { closeMenu(); menuRef.current.querySelector("summary")?.focus(); } };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, []);
  /* บัญชีที่ปุ่มดึงค่าแอดดึงได้: Meta + ChatGPT Ads (API key) ที่เชื่อมอยู่ · Creative ดึงเฉพาะ Meta (metaConnectionIds) */
  const syncable = [...metaAccounts, ...openAiAccounts, ...accounts.filter(row => row.providerId === "google")].filter((row) => row.connectionId && row.connected);
  const syncLabel = factsLabel(syncable.map((row) => row.providerId));   // "ค่าแอด Meta + ChatGPT Ads" ตามบัญชีที่ดึงจริง
  const metaConnectionIds = new Set(metaAccounts.map((row) => row.connectionId).filter(Boolean));
  const [snapBusy, setSnapBusy] = useState(false);
  const busy = Boolean(syncing) || reconciling || Boolean(salesBusy) || snapBusy;

  const reconcileNow = async () => {
    closeMenu();
    if (reconciling) return;
    setReconciling(true);
    try {
      const { results } = await apiClient.ads.reconcile();
      const passed = results.filter((item) => item.ok && item.summary?.passed).length;
      const failed = results.filter((item) => !item.ok || !item.summary?.passed);
      toast?.(failed.length ? `ตรวจยอดแล้ว · ผ่าน ${passed}/${results.length} บัญชี${failed[0].code ? ` · ${adsErrorText(failed[0].code, "บางบัญชีตรวจไม่ได้")}` : " · ยอดบางบัญชีไม่ตรง ดูแท็บบัญชี Meta"}` : `ตรวจยอดผ่านทั้ง ${passed} บัญชี`, failed.length ? "bad" : "ok");
    } catch (error) {
      toast?.(adsErrorText(error, "ตรวจยอดไม่สำเร็จ"), "bad");
    } finally {
      setReconciling(false);
      reload();
    }
  };
  const salesAction = async (kind, run) => {
    closeMenu();
    if (salesBusy) return;
    setSalesBusy(kind);
    try { await run(); }
    catch (error) { toast?.(adsErrorText(error, "ทำรายการกับระบบขายไม่สำเร็จ"), "bad"); }
    finally { setSalesBusy(null); reload(); }
  };
  const checkSales = () => salesAction("check", async () => { setCheckResult(await apiClient.ads.salesCheck()); setTab("sales"); });
  const surveySales = () => salesAction("inventory", async () => {
    const report = await apiClient.ads.salesInventory();
    const ok = report?.status === "success";
    toast?.(ok ? "สำรวจแหล่งข้อมูลของระบบขายแล้ว" : "สำรวจแหล่งข้อมูลของระบบขายไม่ครบ ดูรายละเอียดที่แท็บยอดขาย", ok ? "ok" : "bad");
  });
  /* ดึงยอดขาย — คืนผลเป็นข้อความสั้น ไม่ toast เอง เพื่อให้ "ดึงข้อมูลทั้งหมด" รวมผลเป็นข้อความเดียว */
  const runSalesSync = async () => {
    setSalesBusy("sync");
    try {
      const out = await apiClient.ads.salesSync();
      const failure = salesRunFailure(out);
      if (failure && !out?.jk?.error && !out?.goals?.error && !out?.jkGoals?.error) throw new Error(failure);
      const jk = out.jk?.error ? adsErrorText(out.jk.error, "ยอด JUNTAKARN ไม่เข้า") : out.jk?.written ? `JUNTAKARN ${out.jk.written.toLocaleString("th-TH")} วัน` : null;
      /* รอบเดียวกันดึงเป้ามาด้วย (ระบบขายพี่ทัช + ระบบ TMK) — แยกผลออกมาให้ไทม์ไลน์มีขั้น "เป้า" ของตัวเอง
         ไม่งั้นคนกดไม่รู้ว่าเป้าถูกดึงไปแล้วหรือยัง */
      const goalParts = [
        out.goals?.error ? adsErrorText(out.goals.error, "เป้าจากระบบขายไม่เข้า") : out.goals?.written ? `ระบบขาย ${out.goals.written.toLocaleString("th-TH")} แถว` : null,
        out.jkGoals?.error ? adsErrorText(out.jkGoals.error, "เป้า JUNTAKARN ไม่เข้า")
          : out.jkGoals?.skipped === "JK_NOT_CONFIGURED" ? "ระบบ TMK ยังไม่ได้ตั้งคีย์ — ข้ามไป"
            : out.jkGoals?.written ? `ระบบ TMK ${out.jkGoals.written.toLocaleString("th-TH")} เดือน` : null,
      ].filter(Boolean);
      return {
        tone: out.jk?.error ? "bad" : "ok",
        parts: [`ยอดขาย ${out.written?.toLocaleString("th-TH") ?? 0} วัน×แบรนด์`, jk].filter(Boolean),
        goals: {
          tone: out.goals?.error || out.jkGoals?.error ? "bad" : "ok",
          parts: goalParts.length ? goalParts : ["เดือนนี้ยังไม่มีใครตั้งเป้าในระบบต้นทาง"],
        },
      };
    } catch (error) {
      /* เฟสเป้าของ JK รันก่อนเฟสยอดขายของพี่ทัชในตัว edge function — รอบล้มไม่ได้แปลว่าเป้าไม่เข้า
         แต่เราอ่านผลกลับมาไม่ได้ (error ไม่ได้พา body มาด้วย) จึงบอกว่า "ไม่ทราบผล" ไม่ใช่ "ไม่ได้ดึง" */
      return { tone: "bad", parts: [adsErrorText(error, "ดึงยอดขายไม่สำเร็จ")], goals: { tone: "bad", parts: ["ไม่ทราบผลของขั้นเป้า — รอบยอดขายล้มก่อนอ่านผลกลับมา ดูได้ที่แท็บยอดขาย"] } };
    } finally { setSalesBusy(null); }
  };
  /* ดึงย้อนหลังทีละเดือน — function รับครั้งละ ≤93 วัน · พังเดือนไหนบอกเดือนนั้น เดือนที่สำเร็จแล้วไม่เสีย */
  const backfillSales = () => salesAction("backfill", async () => {
    const ranges = backfillRanges(salesSince, today);
    const failed = [];
    for (const [index, range] of ranges.entries()) {
      setSalesBusy(`backfill:${index + 1}/${ranges.length}`);
      try {
        const failure = salesRunFailure(await apiClient.ads.salesSync(range));
        if (failure) throw new Error(failure);
      } catch (error) {
        failed.push(`${range.from.slice(0, 7)} (${adsErrorText(error, "ไม่สำเร็จ")})`);
      }
    }
    toast?.(failed.length ? `ดึงย้อนหลังสำเร็จ ${ranges.length - failed.length}/${ranges.length} เดือน · ไม่สำเร็จ: ${failed.join(", ")}` : `ดึงย้อนหลังครบ ${ranges.length} เดือน`, failed.length ? "bad" : "ok");
    await loadPilotFacts({ force: true });
  });
  /* ── งานที่กดได้: ทุกอย่างรายงานผลผ่านไทม์ไลน์ (setStep) แล้วคืนข้อความสั้นให้ toast ──
     ดึงค่าแอด: หาช่องว่างวันที่จากประวัติ run → แบ่งก้อน ≤10 วัน (กันเพดาน 546) → ดึง Creative ต่อ */
  const step = (key, state, detail = null) => setRun((prev) => setStep(prev, key, state, detail));
  const runAdsSync = async () => {
    if (!syncable.length) {
      step("facts", "failed", "ยังไม่มีบัญชีโฆษณาที่เชื่อม API");
      step("creatives", "skipped", "ต้องเชื่อมบัญชี Meta ก่อน");
      return { tone: "bad", parts: ["ยังไม่มีบัญชีโฆษณาที่เชื่อม API"] };
    }
    setSyncing({ phase: "plan", done: 0, total: 0 });
    step("facts", "running", "กำลังวางแผนช่วงที่ต้องดึง");
    try {
      const ids = new Set(syncable.map((row) => row.connectionId));
      const [connections, coverage] = await Promise.all([apiClient.ads.connections(), apiClient.ads.syncCoverage({ includeRejected: true })]);
      const targets = connections.filter((c) => ids.has(c.id));
      const jobs = planSyncJobs({ connections: targets, runs: coverage, todayOf: (tz) => todayInTimeZone(new Date(), tz) });
      const result = await runSyncJobs(jobs, (id, mode, range) => apiClient.ads.sync(id, mode, range), (done, total) => {
        setSyncing({ phase: "facts", done, total });
        step("facts", "running", `${done}/${total} ช่วง`);
      });
      const written = Object.values(result.byConnection).reduce((n, s2) => n + s2.rowsWritten, 0);
      const firstError = Object.values(result.byConnection).find((s2) => s2.firstError)?.firstError;
      const factsText = `${result.total - result.failed}/${result.total} ช่วง · ${written.toLocaleString("th-TH")} แถว`;
      const settingsNote = result.settingsFailed ? `ประวัติการตั้งค่าไม่อัปเดต ${result.settingsFailed} บัญชี` : null;
      step("facts", result.failed ? "failed" : settingsNote ? "partial" : "done",
        [factsText, result.failed && adsErrorText(firstError, "บางช่วงไม่สำเร็จ"), settingsNote].filter(Boolean).join(" · "));

      // Creative มีเฉพาะ Meta — บัญชี ChatGPT Ads ดึงค่าแอดอย่างเดียว
      const okAccounts = Object.entries(result.byConnection).filter(([id, s2]) => s2.ok > 0 && metaConnectionIds.has(id)).map(([id]) => id);
      let creatives = 0, creativeError = null, postEnriched = 0, needsReconnect = false;
      if (!okAccounts.length) step("creatives", "skipped", "ไม่มีบัญชี Meta ที่ดึงค่าแอดสำเร็จในรอบนี้");
      for (const [index, id] of okAccounts.entries()) {
        setSyncing({ phase: "creatives", done: index, total: okAccounts.length });
        step("creatives", "running", `${index + 1}/${okAccounts.length} บัญชี`);
        const out = await syncCreativesFor(id, (connectionId, cursor) => apiClient.ads.syncCreatives(connectionId, cursor));
        creatives += out.saved;
        postEnriched += out.postEnriched;
        needsReconnect ||= out.needsReconnect;
        creativeError ??= out.error;
      }
      if (okAccounts.length) {
        const creativeText = `${creatives.toLocaleString("th-TH")} ชิ้น (ภาพจากโพสต์ ${postEnriched.toLocaleString("th-TH")})`;
        step("creatives", creativeError ? "failed" : "done", creativeError ? `${creativeText} · ${adsErrorText(creativeError, "ดึงไม่ครบ")}` : creativeText);
      }
      return {
        tone: result.failed || creativeError ? "bad" : settingsNote ? "warn" : "ok",
        parts: [
          result.failed ? `ค่าแอด ${result.total - result.failed}/${result.total} ช่วง · ${adsErrorText(firstError, "บางช่วงไม่สำเร็จ")} · กดดึงอีกครั้งจะเติมเฉพาะช่วงที่ขาด`
            : `ค่าแอด ${result.total} ช่วง (${written.toLocaleString("th-TH")} แถว) · Creative ${creatives.toLocaleString("th-TH")} ชิ้น`,
          settingsNote,
          creativeError ? adsErrorText(creativeError, "ดึง Creative ไม่ครบ") : null,
          needsReconnect ? "เชื่อม Meta ใหม่ในหน้าตั้งค่าเพื่อให้โฆษณาแบบบูสต์โพสต์แสดงภาพจริง" : null,
        ].filter(Boolean),
      };
    } catch (error) {
      const text = adsErrorText(error, "ดึงค่าแอดไม่สำเร็จ");
      step("facts", "failed", text);
      step("creatives", "skipped", "ขั้นก่อนหน้าไม่สำเร็จ");
      return { tone: "bad", parts: [text] };
    } finally {
      setSyncing(null);
    }
  };
  /* ปุ่มหลัก: ค่าแอด → Creative → ยอดขาย ในคลิกเดียว · ขั้นที่ล้มไม่หยุดขั้นถัดไป */
  const startRun = async (keys, kind) => {
    closeMenu();
    if (busy) return;
    setRun(newRun(keys, { kind, labels: { facts: syncLabel } }));
    const results = [];
    if (keys.includes("facts")) results.push(await runAdsSync());
    if (keys.includes("sales")) {
      step("sales", "running", "กำลังดึงยอดขายทุกแบรนด์");
      step("goals", "running", "ดึงพร้อมรอบยอดขาย");
      const out = await runSalesSync();
      step("sales", out.tone === "bad" ? "failed" : "done", out.parts.join(" · "));
      step("goals", out.goals.tone === "bad" ? "failed" : "done", out.goals.parts.join(" · "));
      results.push(out, { tone: out.goals.tone, parts: out.goals.parts });
    }
    if (keys.includes("billing")) {
      step("billing", "running", "กำลังเก็บยอดค้างทุกบัญชีแอดและรายการตัดบัตร");
      const out = await runBilling();
      step("billing", out.tone === "bad" ? "failed" : "done", out.text);
      results.push({ tone: out.tone, parts: [`ยอดค้าง ${out.text}`] });
    }
    const tone = results.some((item) => item.tone === "bad") ? "bad" : results.some((item) => item.tone === "warn") ? "warn" : "ok";
    const message = tone === "bad" ? "ดึงเสร็จ แต่มีขั้นที่ไม่สำเร็จ" : tone === "warn" ? "ดึงข้อมูลได้บางส่วน" : "ดึงข้อมูลครบแล้ว";
    toast?.(`${message} · ${results.flatMap((item) => item.parts).join(" · ")}`, tone);
    reload();
    loadPilotFacts({ force: true });
  };
  const syncAll = () => startRun(ALL_STEPS, "all");   // ชุดเดียวกับรอบอัตโนมัติ 07:30 (ดู ALL_STEPS)
  /* กำลังดึงอยู่ = ห้ามเปลี่ยนหน้า (อาร์ต 29 ก.ย.) — นับทั้งงานที่วิ่งอยู่ และช่วงรอยต่อระหว่างขั้นของรอบที่ยังไม่จบ */
  const locked = busy || Boolean(run && !runEnded(run));
  const syncNow = () => startRun(["facts", "creatives"], "ads");
  const syncSales = () => startRun(["sales", "goals"], "sales");
  /* ยอดค้างบัญชีแอด + รายการตัดบัตร (หน้าบิล) — ปกติ ads-cron ทำให้ทุกเช้า 07:30
     ใช้ทั้งขั้นสุดท้ายของ "ดึงข้อมูลทั้งหมด" (29 ก.ย.: เดิมขาดขั้นนี้ ปุ่มจึงได้ข้อมูลไม่เท่ารอบ 9 โมง) และเมนูดึงยอดค้างเดี่ยวๆ */
  const runBilling = async () => {
    setSnapBusy(true);
    try {
      const { accounts, charges } = await apiClient.ads.snapshotAccounts();
      // บันทึกรายการตัดบัตรไม่สำเร็จต้องบอก ไม่เงียบ
      if (charges && !charges.stored) return { tone: "bad", accounts, text: `${accounts} บัญชี · แต่รายการตัดบัตรบันทึกไม่สำเร็จ` };
      return { tone: "ok", accounts, text: `${accounts} บัญชี${charges ? ` · รายการตัดบัตร ${charges.rows} รายการ` : ""}` };
    } catch (error) {
      return { tone: "bad", accounts: null, text: adsErrorText(error, "เก็บยอดค้างบัญชีแอดไม่สำเร็จ") };
    } finally { setSnapBusy(false); }
  };
  const snapshotNow = async () => {
    closeMenu();
    if (busy) return;
    const out = await runBilling();
    toast?.(out.accounts == null ? out.text : `เก็บยอดค้างบัญชีแอดแล้ว ${out.text}`, out.tone);
    reload();
  };

  const progress = syncing ? syncing.phase === "plan" ? "กำลังวางแผนช่วงที่ต้องดึง…" : syncing.phase === "creatives" ? `กำลังดึง Creative ${syncing.done + 1}/${syncing.total} บัญชี…` : `กำลังดึงค่าแอด ${syncing.done}/${syncing.total} ช่วง…`
    : reconciling ? "กำลังตรวจยอดกับ Meta…" : salesBusy ? String(salesBusy).startsWith("backfill") ? `กำลังดึงยอดขายย้อนหลัง ${salesBusy.replace("backfill:", "")} เดือน…` : { check: "กำลังตรวจการเชื่อมต่อระบบขาย…", inventory: "กำลังสำรวจแหล่งข้อมูล…", sync: "กำลังดึงยอดขาย…" }[salesBusy] : null;

  /* ปุ่มของแต่ละเรื่องที่ควรดู */
  const issueAction = (issue) => {
    if ((API_SYNC_PROVIDERS.includes(issue.source)) && canSync) return <button type="button" onClick={syncNow} disabled={busy || !syncable.length}>ดึงค่าแอดตอนนี้</button>;
    if (issue.source === "sales" && canSync) return <button type="button" onClick={syncSales} disabled={busy}>ดึงยอดขายตอนนี้</button>;
    if (issue.key === "token") return <Link to="/mkt/ads?panel=settings&tab=sources">ไปเชื่อม Meta</Link>;
    if (issue.source === "google") return <Link to="/mkt/web/google">รายงาน Google</Link>;
    if (issue.source === "openai") return <Link to="/mkt/ads?panel=settings&tab=sources">ไปหน้าตั้งค่า ChatGPT Ads</Link>;
    const target = tabOfIssue(issue);
    return target ? <button type="button" onClick={() => setTab(target)}>ดูรายละเอียด</button> : null;
  };
  /* แถว "ค่าแอดที่นำเข้าจากไฟล์" → เลื่อนลงการ์ดนำเข้าแล้วย้ายโฟกัสไปหัวการ์ด (คนใช้คีย์บอร์ดไม่หลง) */
  const importRef = useRef(null);
  const openImport = () => {
    importRef.current?.querySelector("h2")?.focus({ preventScroll: true });   // โฟกัสก่อน — สั่งหลังเลื่อนจะตัดการเลื่อนแบบ smooth ทิ้ง
    importRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };
  const VerdictIcon = { ok: CheckCircle2, bad: AlertTriangle, warn: Info, loading: LoaderCircle }[verdict.state];

  /* โหมดเดโมที่ไม่ได้ต่อฐานข้อมูล: ทุกแหล่งโหลดไม่ได้อยู่แล้ว — บอกตรงๆ ครั้งเดียว ไม่ขึ้น "ต้องแก้ 3 เรื่อง" สีแดง
     (รีวิว UX 25 ก.ย.: คนเปิดเดโมเห็นแดงทั้งหน้านึกว่าระบบพัง) */
  /* บรรทัดใต้คำตัดสิน: นับแหล่งที่ปกติ + บัญชี Meta ที่เชื่อมอยู่ (เวลาไปอยู่บนรางความสดแล้ว) */
  const sourceStates = [rows.meta, rows.google, rows.openai, rows.creatives, rows.sales, rows.snapshots, rows.fileImport].filter(Boolean).map((row) => row.state)
    .concat(jkBrand ? [jkReady ? (jk.state === "ok" ? "ok" : "warn") : "loading"] : []);
  const sourcesOk = sourceStates.filter((state) => state === "ok").length;
  const metaConnected = metaAccounts.filter((row) => row.connected).length;
  const verdictLine = sourceStates.includes("loading") ? "กำลังตรวจแต่ละแหล่ง…"
    : `แหล่งข้อมูลปกติ ${sourcesOk}/${sourceStates.length}${metaAccounts.length ? ` · บัญชี Meta เชื่อมอยู่ ${metaConnected}/${metaAccounts.length}` : ""}`;
  const timelineRows = stepRows(run);
  const jkRow = !jkBrand ? null : jkReady ? failedLoad(["pipes", "facts"], {
    key: jkBrand.id, name: `ยอดขาย ${jkBrand.name}`, icon: "sales",
    /* นิยามที่ต่างจากแบรนด์อื่นอยู่ใต้ชื่อแหล่ง (คำเต็มเป็น tooltip) ไม่ใช่ไปเบียดคอลัมน์ "ครบแค่ไหน"
       ซึ่งอีก 3 แถวใช้บอกความครบของข้อมูล */
    sub: "ระบบ TMK · Facebook + LINE", subTitle: jk.detail,
    state: jk.state === "ok" ? "ok" : jk.state === "stale" ? "warn" : jk.state === "error" ? "bad" : "waiting",
    stateLabel: jk.state === "ok" ? "ปกติ" : jk.state === "stale" ? "ล่าช้า" : jk.state === "error" ? "ดึงไม่สำเร็จ" : "รอเชื่อมแหล่งข้อมูล",
    // "สดแค่ไหน" = รอบดึงทำงานเมื่อไร หน่วยเดียวกับแถวอื่น (เดิมใส่วันที่ของข้อมูล = คนละเรื่อง)
    fresh: { text: jk.ranAt ? ago(jk.ranAt, now) : "ยังไม่เคยดึง", sub: "ดึงวันละครั้ง · พร้อมยอดขาย" },
    // รอบล่าสุดของเฟส JK ล้ม = ช่อง "ครบแค่ไหน" ต้องบอกเหตุผลไทย ไม่ใช่โชว์ความครบเหมือนไม่มีอะไรเกิดขึ้น
    complete: jk.error
      ? { text: "ยอดรอบล่าสุดไม่เข้า", sub: adsErrorText(jk.error, "ดึงยอด JUNTAKARN ไม่สำเร็จ") }
      : jk.fresh
        ? { text: `ข้อมูลถึง ${dayLabel(jk.fresh)}`, sub: `คนทักทีมกรอก ${jk.filled}/${jk.days} วัน` }
        : null,
    hint: "ค่าแอด Meta ยังดึงตามปกติ",
  }) : { key: jkBrand.id, name: `ยอดขาย ${jkBrand.name}`, sub: "ระบบ TMK · Facebook + LINE", subTitle: jk.detail, icon: "sales",
    // ระหว่างโหลดห้ามสรุปว่า "ยังไม่เคยดึง" — กติกาเดียวกับอีก 3 แถว (บั๊กบน production 17 ก.ย.)
    state: "loading", stateLabel: "กำลังตรวจ…", fresh: null, complete: null };
  const lockNote = locked ? <p className="sy-lock" role="status"><AlertTriangle size={14} aria-hidden="true" />อย่าเปลี่ยนหน้า รีเฟรช หรือปิดหน้านี้จนกว่าจะเสร็จ</p> : null;

  /* หัวหน้าเดียวกับคลัง Creative / แคมเปญ (อาร์ต 9 ธ.ค. 69 "เหมือนหน้าอื่นยัง"): aw-toolbar--bare · ชื่อซ้าย ปุ่มขวา */
  if (demo && !isSupabaseConfigured) return <main className="aw sy">
    <section className="aw-toolbar aw-toolbar--bare" aria-label="สถานะ Sync">
      <header className="aw-header"><div className="aw-title"><h1>สถานะ Sync</h1></div></header>
    </section>
    <section className="sy-card sy-hero" aria-label="สรุปสถานะข้อมูล">
      <div className="sy-verdict loading" role="status"><Database size={22} aria-hidden="true" /><div><strong>โหมดตัวอย่าง — <span className="nobr">ยังไม่ได้ต่อฐานข้อมูล</span></strong><span>หน้านี้แสดงสถานะการดึงข้อมูลจริงเท่านั้น ตัวเลขในหน้าอื่นตอนนี้เป็นข้อมูลจำลอง</span></div></div>
    </section>
  </main>;

  return <main className="aw sy">
    <section className="aw-toolbar aw-toolbar--bare" aria-label="สถานะ Sync">
      <header className="aw-header"><div className="aw-title"><h1>สถานะ Sync</h1></div>
        <div className="aw-controls sy-head-actions">
          <button type="button" className="sy-btn" onClick={reload} disabled={anyLoading} aria-busy={anyLoading}><RefreshCw size={14} className={anyLoading ? "spin" : ""} aria-hidden="true" />{anyLoading ? "กำลังตรวจ…" : "ตรวจใหม่"}</button>
          {canSync && <button type="button" className="sy-btn primary" onClick={syncAll} disabled={busy} aria-busy={busy} title={`${syncLabel} + Creative + ยอดขาย + เป้า + ยอดค้างบัญชี — ชุดเดียวกับรอบอัตโนมัติ ${DAILY_RUN_LABEL}`}><Download size={14} aria-hidden="true" />ดึงข้อมูลทั้งหมด</button>}
          {canSync && <details className="sy-menu" ref={menuRef}>
            <summary className="sy-btn" aria-label="งานอื่น"><span>งานอื่น</span><ChevronDown size={14} aria-hidden="true" /></summary>
            {/* จัดกลุ่ม + บอกใต้ชื่อว่าแต่ละอันทำอะไร — ชื่ออย่างเดียวแยกไม่ออกว่า "ตรวจการเชื่อมต่อ" ต่างจาก "สำรวจแหล่งข้อมูล" ยังไง */}
            <div className="sy-menu-list" role="menu">
              <p className="sy-menu-group" role="presentation">ดึงแหล่งเดียว</p>
              <button type="button" role="menuitem" onClick={syncNow} disabled={busy || !syncable.length}>
                <Download size={14} aria-hidden="true" /><span><b>ดึง{syncLabel} เท่านั้น</b><small>เติมช่วงวันที่ขาด + 3 วันล่าสุด แล้วดึง Creative ต่อ</small></span>
              </button>
              <button type="button" role="menuitem" onClick={syncSales} disabled={busy}>
                <ShoppingBag size={14} aria-hidden="true" /><span><b>ดึงยอดขายเท่านั้น</b><small>ย้อน {SALES_MIN_LOOKBACK_DAYS} วัน ทุกแบรนด์ที่เชื่อมแหล่งแล้ว</small></span>
              </button>
              <button type="button" role="menuitem" onClick={snapshotNow} disabled={busy}>
                <CalendarClock size={14} aria-hidden="true" /><span><b>ดึงยอดค้างบัญชีแอด</b><small>เก็บยอดค้าง · สถานะบัญชี · บัญชีนอกระบบ · รายการตัดบัตร เดี๋ยวนี้ (ปกติเก็บเองทุกเช้า {DAILY_RUN_LABEL} น.)</small></span>
              </button>
              <p className="sy-menu-group" role="presentation">ระบบขาย</p>
              <button type="button" role="menuitem" onClick={backfillSales} disabled={busy}>
                <CalendarClock size={14} aria-hidden="true" /><span><b>ดึงยอดขายย้อนหลัง 3 เดือน</b><small>เติมข้อมูลเก่า ใช้ตอนเพิ่งเชื่อมแหล่งใหม่</small></span>
              </button>
              <button type="button" role="menuitem" onClick={checkSales} disabled={busy}>
                <KeyRound size={14} aria-hidden="true" /><span><b>ตรวจการเชื่อมต่อ</b><small>เช็กว่าคีย์กับ URL ใช้ได้ ไม่เขียนอะไรลงฐาน</small></span>
              </button>
              <button type="button" role="menuitem" onClick={surveySales} disabled={busy}>
                <Radar size={14} aria-hidden="true" /><span><b>สำรวจแหล่งข้อมูล</b><small>ดูว่าฝั่งขายเปิดอะไรให้เราอ่านได้</small></span>
              </button>
              <p className="sy-menu-group" role="presentation">Meta</p>
              <button type="button" role="menuitem" onClick={reconcileNow} disabled={busy || !syncable.length}>
                <Scale size={14} aria-hidden="true" /><span><b>ตรวจยอดกับ Meta</b><small>เทียบยอดในฐานกับ Meta ย้อน 7 และ 30 วัน</small></span>
              </button>
            </div>
          </details>}
        </div>
      </header>
    </section>

    {/* การ์ดคำตัดสิน (รื้อ 9 ธ.ค. 69): คำตอบตัวใหญ่ซ้าย · รางความสดขวา · กดดึงแล้วรางขั้นตอนโผล่ใต้คำตอบ */}
    <section className={`sy-card sy-hero ${verdict.state}${locked ? " is-running" : ""}`} aria-label="สรุปสถานะข้อมูล">
      <div className="sy-hero-top">
        <div className={`sy-verdict ${verdict.state}`} role="status" aria-live="polite">
          <VerdictIcon size={24} aria-hidden="true" className={verdict.state === "loading" ? "spin" : undefined} />
          <div>
            <strong>{verdict.title}</strong>
            <span>{progress ?? verdictLine}</span>
          </div>
        </div>
        <FreshTrack last={lastData} next={nextSyncAt(oldestMetaSync, now)} now={now} tone={verdict.state} />
      </div>
      {!timelineRows.length && lockNote}
      <LeaveGuard active={locked} />
      <SyncTimeline rows={timelineRows} headline={runHeadline(run)} onHide={runEnded(run) ? () => setRun(null) : null} note={lockNote} />
      {issues.length > 0 && <ul className="sy-issues" aria-label="เรื่องที่ควรดู">{issues.map((issue) => <li key={issue.key} className={issue.level}>
        <span className={`sy-level ${issue.level}`}>{LEVEL[issue.level]}</span>
        <span className="sy-issue-text"><b><Phrases text={issue.text} /></b>{issue.hint && <small><Phrases text={issue.hint} /></small>}</span>
        <span className="sy-issue-act">{issueAction(issue)}</span>
      </li>)}</ul>}
    </section>

    <section className="sy-card" aria-labelledby="sy-sources-title">
      <header className="sy-card-head"><h2 id="sy-sources-title">แหล่งข้อมูล</h2></header>
      <div className="sy-src-table" role="table" aria-label="สถานะแหล่งข้อมูล">
        <div className="sy-src head" role="row"><span role="columnheader">แหล่ง</span><span role="columnheader">สถานะ</span><span role="columnheader">สดแค่ไหน</span><span role="columnheader">ครบแค่ไหน</span><span role="columnheader"><span className="sr-only">รายละเอียด</span></span></div>
        <SourceGroup title="ค่าโฆษณา" states={[rows.meta, rows.google, rows.openai, rows.creatives, rows.snapshots, rows.fileImport].filter(Boolean).map((row) => row.state)}>
          <SourceRow row={rows.meta} onOpen={() => setTab("meta")} />
          {/* ChatGPT Ads ไม่มีแท็บรายละเอียดในหน้านี้ — กดแล้วไปแท็บบัญชีของหน้าตั้งค่า (ที่วาง key / ผูกแบรนด์) */}
          {rows.google && <SourceRow row={rows.google} onOpen={() => navigate("/mkt/web/google")} />}
          {rows.openai && <SourceRow row={rows.openai} onOpen={() => navigate("/mkt/ads?panel=settings&tab=sources")} />}
          <SourceRow row={rows.creatives} onOpen={() => setTab("meta")} />
          {/* snapshot บัญชีแอด (หน้า บิล & กระทบยอด) — กดแล้วไปหน้าบิลตรงๆ ไม่ใช่แท็บในหน้านี้ */}
          <SourceRow row={rows.snapshots} onOpen={() => navigate("/mkt/ads/billing")} />
          {rows.fileImport && <SourceRow row={rows.fileImport} onOpen={canSync ? openImport : undefined} />}
        </SourceGroup>
        <SourceGroup title="ยอดขาย" states={[rows.sales.state, ...(jkRow ? [jkRow.state] : []), ...waitingBrands.map(() => "waiting")]}>
          <SourceRow row={rows.sales} onOpen={() => setTab("sales")} />
        {jkRow && <SourceRow onOpen={() => setTab("sales")} row={jkRow} />}
        {waitingBrands.map((brand) => <SourceRow key={brand.id} row={{ key: brand.id, name: `ยอดขาย ${brand.name}`, icon: "sales", state: "waiting", stateLabel: "รอเชื่อมแหล่งข้อมูล", fresh: null, complete: null, hint: "ค่าแอด Meta ยังดึงตามปกติ" }} />)}
        </SourceGroup>
      </div>
      {unusedProviders.length > 0 && <div className="sy-later"><span>ยังไม่ใช้</span><ul aria-label="แพลตฟอร์มแอดที่ยังไม่ใช้">{unusedProviders.map((name) => <li key={name}>{name}</li>)}</ul></div>}
    </section>

    {/* บัญชีที่ยังไม่ได้เชื่อม API (ChatGPT Ads ที่ยังไม่วาง key · Google ระหว่างรอ) — ค่าแอดเข้าระบบทางไฟล์ การ์ดนี้จึงอยู่คู่กับแหล่งข้อมูลอื่น */}
    {canSync && <section className="sy-card" aria-labelledby="sy-import-title" ref={importRef}>
      <header className="sy-card-head">
        <div><h2 id="sy-import-title" tabIndex={-1}>นำเข้าค่าแอดจากไฟล์</h2><p className="sy-card-sub">สำหรับบัญชีที่ยังไม่ได้เชื่อม API — อัปไฟล์รายงานจาก Ads Manager</p></div>
        <button type="button" className="sy-btn" onClick={() => setAddFileAccount(true)}><Plus size={14} aria-hidden="true" />เพิ่มบัญชี</button>
      </header>
      <ImportSpendPanel
        connections={fileConnections}
        batches={importBatches}
        onImported={() => reload()}
      />
    </section>}
    {addFileAccount && <FileAccountDialog brands={brands}
      onClose={() => setAddFileAccount(false)}
      onCreated={() => { setAddFileAccount(false); reload(); }} />}

    <section className="sy-card sy-detail" aria-label="รายละเอียด">
      <div className="sy-tabs" role="tablist" aria-label="รายละเอียดแต่ละเรื่อง" onKeyDown={(e) => {
        const i = TABS.findIndex(([key]) => key === tab);
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length][0]; setTab(next); document.getElementById(`sy-tab-${next}`)?.focus(); }
      }}>
        {TABS.map(([key, label]) => {
          const list = tabIssues[key];
          return <button type="button" key={key} id={`sy-tab-${key}`} role="tab" aria-selected={tab === key} aria-controls={`sy-panel-${key}`} tabIndex={tab === key ? 0 : -1} onClick={() => setTab(key)}
            aria-label={list.length ? `${label} · ควรดู ${list.length} เรื่อง` : undefined}>
            {label}{list.length > 0 && <span className={`sy-tab-badge ${worstTone(list)}`} aria-hidden="true">{list.length}</span>}
          </button>;
        })}
      </div>
      <div className="sy-tabpanel" role="tabpanel" id={`sy-panel-${tab}`} aria-labelledby={`sy-tab-${tab}`}>
        {tab === "meta" && (rows.meta.state === "loading" ? <Skeleton lines={4} wide /> : <>
          <div className="sy-pane-head">
            <p>ค่าแอดและ Creative ของแต่ละบัญชี · บัญชีที่มีปัญหาขึ้นก่อน</p>
            <Link to="/mkt/ads?panel=settings&tab=sources">จัดการบัญชี</Link>
          </div>
          {metaAccounts.length
            ? <MetaAccountTable accounts={metaAccounts} brands={brands} latestByConnection={latestBy(pipes.filter((run) => run.pipeline === "creatives"), (run) => run.connection_id)} />
            : <div className="sy-empty"><Database size={22} aria-hidden="true" /><strong>ยังไม่มีบัญชี Meta ที่เปิดใช้</strong><Link to="/mkt/ads?panel=settings&tab=sources">ไปตั้งค่าบัญชี</Link></div>}
        </>)}
        {tab === "sales" && (!ready("facts", "goals", "goalOverrides", "pipes") ? <Skeleton lines={5} wide /> : <div className="sy-sales-tab">
          {(() => {
            const salesRun = pipes.find((run) => run.pipeline === "sales") ?? null;
            return <div className="sy-pane-head"><p>เป้าและยอดจากระบบขาย (TD · JD · TA) และระบบ TMK (JUNTAKARN){salesRun ? ` · ดึงล่าสุด ${when(salesRun.started_at)} (${ago(salesRun.started_at, now)})` : ""}</p></div>;
          })()}
          <SalesCheckResult result={checkResult} />
          <GoalMatrix brands={brands} goals={goals} />
          <CoverageTable facts={facts} brands={brands} today={today} from={facts.reduce((min, fact) => (!min || fact.fact_date < min ? fact.fact_date : min), null) ?? salesSince} to={today} />
          <InventoryList run={pipes.find((run) => run.pipeline === "inventory") ?? null} />
        </div>)}
        {tab === "access" && (!ready("oauth", "pipes") ? <Skeleton lines={3} wide /> : <AccessPanel authorizations={authorizations} salesRun={pipes.find((run) => run.pipeline === "sales") ?? null} />)}
        {tab === "history" && (!ready("ticks", "syncRuns", "pipes") ? <Skeleton lines={6} wide /> : <HistoryList items={timeline} filter={historyFilter} onFilter={setHistoryFilter} />)}
      </div>
    </section>
  </main>;
}
