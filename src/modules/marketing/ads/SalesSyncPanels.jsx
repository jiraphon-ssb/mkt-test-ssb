/* หน้า Sync — ส่วนรายละเอียดในแท็บ: ยอดขาย · creative · สิทธิ์และคีย์
   ตัวแสดงผลล้วน รับข้อมูลที่ SyncStatusView โหลดมาแล้ว · ตรรกะอยู่ใน syncSources.js (มีเทส)
   ทุกสถานะบอกเป็นตัวหนังสือ ไม่ใช้สีอย่างเดียว · ไม่มีข้อมูลต้องบอกว่าเพราะอะไร */
import { fmtNum, fmtMoney, fmtPct, fmtInt } from "../dash/charts/theme.js";
import { Link } from "react-router-dom";
import { Check, Database, KeyRound, Radar, ReceiptText } from "lucide-react";
import { BrandMark } from "./BrandMark.jsx";
import { Phrases } from "../ui/Phrases.jsx";
import {
  checkVerdictView, coverageMatrix, goalGaps, inventorySources, pipelineRunView, tokenDaysLeft, GOAL_FIELDS, SALES_BRAND_IDS,
} from "./syncSources.js";

const when = (value) => value ? new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—";
const monthLabel = (month) => new Intl.DateTimeFormat("th-TH", { month: "short", year: "2-digit" }).format(new Date(`${month}-01T00:00:00Z`));
const dayLabel = (iso) => new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short" }).format(new Date(`${iso}T00:00:00Z`));
const num = (value) => Number(value ?? 0).toLocaleString("th-TH");

const CELL_TEXT = {
  full: () => "ครบ",
  partial: (cell) => cell.filled != null ? `กรอก ${cell.filled}/${cell.days}` : `เริ่ม ${dayLabel(cell.since)}`,
  not_filled: () => "ทีมยังไม่กรอก",
  no_data: (cell) => cell.since ? `เริ่มเก็บ ${dayLabel(cell.since)}` : "ยังไม่มีข้อมูล",
  open: () => "วันนี้ยังไม่ปิด",
  waiting_source: () => "รอเชื่อมแหล่งข้อมูล",
  no_stage: () => "ระบบขายไม่มีขั้นนี้",
};
// สีของช่อง: ต้องมีคนทำอะไร = แดง/เหลือง · ข้อจำกัดของแหล่ง (ยังไม่เริ่มเก็บ) = เทา ไม่ใช่ปัญหา
// เริ่มกลางเดือน (partial ที่ไม่มีจำนวนกรอก) = ระบบขายเพิ่งเริ่มเก็บ ไม่ใช่งานของทีม → เทาเหมือนกัน
const cellTone = (cell) => (cell.state === "no_data" && cell.since) || cell.state === "no_stage" || (cell.state === "partial" && cell.filled == null) ? "since" : cell.state;
const SOURCE_STATE = { has_data: "มีข้อมูล", empty: "ยังไม่มีข้อมูล", callable: "เรียกได้", unreadable: "อ่านไม่ได้" };

/** ตรวจการเชื่อมต่อ — ผลล่าสุดที่กดในหน้านี้ */
export function SalesCheckResult({ result }) {
  if (!result) return null;
  const view = checkVerdictView(result.verdict);
  return <div className={`sy-check ${view.tone}`} role="status">
    <strong>{view.title}</strong>
    <span>{view.detail}</span>
    {result.facts?.summary && <small>อ่านยอด 7 วันล่าสุดได้ {num(result.facts.summary.rows)} รายการ · คีย์ชนิด {result.key?.kind ?? "—"}</small>}
  </div>;
}

const GOAL_FORMAT = {
  sales_target: "money", ad_budget: "money", cpl: "money", cac: "money", cpi: "money", roas: "roas", pct_ads_new: "pct",
};
const GOAL_SHORT = { sales_target: "ยอดขาย", sales_new_target: "ยอดใหม่", cpi: "ต่อทัก" };
const goalValue = (key, value) => {
  const n = Number(value);
  if (value === null || value === undefined || value === "" || !Number.isFinite(n) || (key === "ad_budget" && n <= 0)) return null;
  const kind = GOAL_FORMAT[key];
  if (kind === "money") return Number.isInteger(n) ? `฿${n.toLocaleString("th-TH")}` : fmtMoney(n);   // เต็มบาทไม่ต้องมี .00 (ตารางอ่านง่ายขึ้น)
  if (kind === "roas") return `${fmtNum(n, 2)}×`;
  if (kind === "pct") return fmtPct(n <= 1 ? n : n / 100);
  return fmtInt(n);
};

const SOURCE_TEXT = (gap) => ({ sale_goal: `หน้าเป้าหมาย v${gap.version}`, sale_target: "เป้าแบบเก่า", tmk_month: "ระบบ TMK", manual: "ตั้งค่าเอง" })[gap.source] ?? "ยังไม่ตั้งเป้า";
const SOURCE_TONE = (gap) => ["sale_goal", "tmk_month", "manual"].includes(gap.source) ? "ok" : gap.source === "sale_target" ? "warn" : "bad";
const FUNNEL_COUNT = GOAL_FIELDS.findIndex(([key]) => key === "ad_budget");

/** เป้าเดือนนี้ (รื้อ 10 ธ.ค. 69): แบรนด์ละแถว — โลโก้ + ที่มาของเป้าใต้ชื่อ · ตัวเลขเต็มบาท · ช่องที่แก้เองมีจุด
    ท้ายแถวบอกขาดกี่ช่อง · ใต้ตารางบอกช่องที่ขาดแยกบรรทัดละแบรนด์ (ใครต้องไปตั้งอะไร) */
export function GoalMatrix({ brands = [], goals = [] }) {
  const byBrand = new Map(goals.map((goal) => [goal.brand_id, goal]));
  const sourceBrands = brands.filter((brand) => SALES_BRAND_IDS.includes(brand.id));
  const gapOf = new Map(sourceBrands.map((brand) => [brand.id, goalGaps(byBrand.get(brand.id) ?? null)]));
  const complete = sourceBrands.filter((brand) => !gapOf.get(brand.id).missing.length).length;
  const month = goals.find((goal) => goal?.month)?.month;
  return <section className="sy-sec sy-goal-block" aria-labelledby="sy-sec-goals">
    <header className="sy-sec-head">
      <h3 className="sy-sub" id="sy-sec-goals">เป้าเดือนนี้{month ? <span> · {monthLabel(String(month).slice(0, 7))}</span> : null}</h3>
      {sourceBrands.length > 0 && <p className={`sy-sec-sum sy-goal-sum ${complete === sourceBrands.length ? "ok" : "warn"}`}>ตั้งครบ {complete}/{sourceBrands.length} แบรนด์</p>}
    </header>
    <div className="sy-table-scroll" role="region" aria-label="เป้าเดือนนี้" tabIndex={0}>
      <table className="sy-goal-table">
        <thead>
          <tr className="sy-goal-groups"><th /><th colSpan={FUNNEL_COUNT} scope="colgroup">ยอดและ funnel</th><th colSpan={GOAL_FIELDS.length - FUNNEL_COUNT} scope="colgroup" className="g0">งบและประสิทธิภาพโฆษณา</th><th /></tr>
          <tr><th scope="col">แบรนด์</th>{GOAL_FIELDS.map(([key, label], i) => <th scope="col" key={key} className={i === FUNNEL_COUNT ? "num g0" : "num"}>{GOAL_SHORT[key] ?? label}</th>)}<th scope="col"><span className="ads-sr-only">ความครบ</span></th></tr>
        </thead>
        <tbody>
          {brands.map((brand) => {
            if (!SALES_BRAND_IDS.includes(brand.id)) return <tr key={brand.id} className="is-waiting">
              <th scope="row"><span className="sy-goal-brand"><BrandMark brand={brand} size={28} /><span><b>{brand.name}</b></span></span></th>
              <td colSpan={GOAL_FIELDS.length + 1}><span className="sy-chip muted">รอเชื่อมแหล่งข้อมูล</span></td>
            </tr>;
            const goal = byBrand.get(brand.id) ?? null;
            const gap = gapOf.get(brand.id);
            const manual = new Set(Object.entries(goal?.sources ?? {}).filter(([, from]) => from === "manual").map(([key]) => key));
            const manualLabels = [...manual].map((key) => GOAL_SHORT[key] ?? GOAL_FIELDS.find(([k]) => k === key)?.[1] ?? key);
            return <tr key={brand.id}>
              <th scope="row"><span className="sy-goal-brand"><BrandMark brand={brand} size={28} /><span>
                <b>{brand.name}</b>
                <span className="sy-goal-src">
                  <span className={`sy-chip ${SOURCE_TONE(gap)}`}>{SOURCE_TEXT(gap)}</span>
                  {/* แถวหนึ่งมีได้ทั้งค่าจากระบบขายและค่าที่แก้เอง — บอกว่าแก้ไว้กี่ช่อง ไม่งั้นอ่านไม่ออกว่าเลขไหนมาจากไหน */}
                  {manual.size > 0 && gap.source !== "manual" && <span className="sy-goal-manual" title={`แก้เอง: ${manualLabels.join(" · ")}`}>ตั้งค่าเอง {manual.size} ช่อง</span>}
                </span>
              </span></span></th>
              {GOAL_FIELDS.map(([key], i) => {
                const text = goal ? goalValue(key, goal[key]) : null;
                const cls = ["num", text ? "" : "unset", manual.has(key) ? "is-manual" : "", i === FUNNEL_COUNT ? "g0" : ""].filter(Boolean).join(" ");
                return <td key={key} className={cls} title={manual.has(key) ? "ตั้งค่าเอง" : undefined}>{text ?? <>—<span className="ads-sr-only">ยังไม่ตั้ง</span></>}</td>;
              })}
              <td className="sy-goal-gap">{gap.missing.length ? <span className="sy-chip warn">ขาด {gap.missing.length} ช่อง</span> : <span className="sy-chip ok">ครบ</span>}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    {complete < sourceBrands.length && <ul className="sy-goal-gaps" aria-label="ช่องเป้าที่ยังไม่ตั้ง">
      {sourceBrands.filter((brand) => gapOf.get(brand.id).missing.length).map((brand) =>
        <li key={brand.id}><b>{brand.name}</b> ยังไม่ตั้ง: <Phrases text={gapOf.get(brand.id).missing.join(" · ")} /></li>)}
    </ul>}
    <p className="sy-note">ทีมขายตั้งเป้าในหน้าเป้าหมายของระบบขาย · ค่าที่แก้ในหน้าตั้งค่าเป้าชนะค่าจากระบบขาย (ช่องที่มีจุด)</p>
  </section>;
}

const shortDay = (iso) => Number(iso.slice(8, 10));

/* ข้อความสั้นในช่อง (คำเต็มอยู่ใน title + โปรแกรมอ่านจอ) — ครบ = เครื่องหมายถูก ไม่ต้องเขียน */
const CELL_SHORT = {
  partial: (cell) => cell.filled != null ? `${cell.filled}/${cell.days}` : `เริ่ม ${shortDay(cell.since)}`,
  not_filled: () => "ว่าง",
  no_data: (cell) => cell.since ? "—" : "ไม่มี",
  open: () => "วันนี้",
  waiting_source: () => "รอ",
  no_stage: () => "—",
};
const isTodo = (cell) => cell.state === "not_filled" || (cell.state === "partial" && cell.filled != null);

function CovCell({ cell }) {
  const full = CELL_TEXT[cell.state](cell);
  return <span className={`sy-cell ${cellTone(cell)}`} title={full}>
    {cell.state === "full" ? <Check size={13} strokeWidth={2.5} aria-hidden="true" /> : <span aria-hidden="true">{CELL_SHORT[cell.state](cell)}</span>}
    <span className="ads-sr-only">{full}</span>
  </span>;
}

/** ความครบของข้อมูล (รื้อ 10 ธ.ค. 69): แบรนด์ละแถว · ตัวชี้วัด × เดือนเป็นช่องเล็ก
    เดิมไล่ 25 แถวที่เกือบทั้งหมดคือ "ครบ" — ตอนนี้อ่านจบในตารางเดียว ช่องที่ทีมต้องทำเด่นออกมา */
export function CoverageTable({ facts = [], brands = [], from, to, today = null }) {
  const sourceBrands = brands.filter((brand) => SALES_BRAND_IDS.includes(brand.id));
  const waiting = brands.filter((brand) => !SALES_BRAND_IDS.includes(brand.id));
  const matrix = coverageMatrix(facts, { brandIds: sourceBrands.map((brand) => brand.id), from, to, today });
  const head = (sum) => <header className="sy-sec-head"><h3 className="sy-sub" id="sy-sec-cov">ความครบของข้อมูล</h3>{sum}</header>;
  if (!matrix.rows.length) return <section className="sy-sec sy-cov" aria-labelledby="sy-sec-cov">{head(null)}
    <div className="sy-empty"><Database size={22} aria-hidden="true" /><strong>ยังไม่มีข้อมูลความครบ</strong><span>จะขึ้นหลังดึงยอดขายรอบแรก</span></div></section>;
  const metrics = [...new Map(matrix.rows.map((row) => [row.metric, row.label])).entries()];
  const rowOf = new Map(matrix.rows.map((row) => [`${row.brandId}|${row.metric}`, row]));
  // ช่องที่คนต้องทำอะไร = ทีมยังไม่กรอก หรือกรอกบางวัน (ข้อจำกัดของแหล่ง เช่น ยังไม่เริ่มเก็บ ไม่นับ)
  const todo = matrix.rows.flatMap((row) => row.cells).filter(isTodo).length;
  return <section className="sy-sec sy-cov" aria-labelledby="sy-sec-cov">
    {head(<p className={`sy-sec-sum sy-cov-sum ${todo ? "warn" : "ok"}`}>{todo ? `ทีมต้องกรอกเพิ่ม ${todo} ช่อง` : "ครบทุกช่องที่ทีมต้องกรอก"}</p>)}
    <ul className="sy-legend" aria-label="ความหมายของช่อง">
      <li><span className="sy-cell full" aria-hidden="true"><Check size={13} strokeWidth={2.5} /></span>ครบ</li>
      <li><span className="sy-cell partial" aria-hidden="true">8/9</span>ทีมกรอกบางวัน</li>
      <li><span className="sy-cell not_filled" aria-hidden="true">ว่าง</span>ทีมยังไม่กรอก</li>
      <li><span className="sy-cell since" aria-hidden="true">—</span>ระบบขายเริ่มเก็บทีหลัง / ไม่มีขั้นนี้</li>
    </ul>
    <div className="sy-table-scroll" role="region" aria-label="ความครบของข้อมูลระบบขาย" tabIndex={0}>
      <table className="sy-covm">
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className="sy-covm-brand">แบรนด์</th>
            {metrics.map(([metric, label]) => <th key={metric} scope="colgroup" colSpan={matrix.ranges.length} className="sy-covm-metric g0">{label}</th>)}
          </tr>
          <tr>
            {metrics.flatMap(([metric]) => matrix.ranges.map((range, i) => <th key={`${metric}-${range.month}`} scope="col" className={i === 0 ? "g0" : undefined}>
              {monthLabel(range.month)}
              {range.partialStart || range.open ? <small>{range.open ? (range.partialStart ? `${shortDay(range.start)}–วันนี้` : "ถึงวันนี้") : `${shortDay(range.start)}–${shortDay(range.end)}`}</small> : null}
            </th>))}
          </tr>
        </thead>
        <tbody>
          {sourceBrands.map((brand) => <tr key={brand.id}>
            <th scope="row" className="sy-covm-brand">{brand.name}</th>
            {metrics.flatMap(([metric]) => (rowOf.get(`${brand.id}|${metric}`)?.cells ?? []).map((cell, i) =>
              <td key={`${metric}-${cell.month}`} data-metric={metric} data-month={cell.month} className={i === 0 ? "g0" : undefined}><CovCell cell={cell} /></td>))}
          </tr>)}
        </tbody>
      </table>
    </div>
    <p className="sy-note">{waiting.length > 0 ? `${waiting.map((brand) => brand.name).join(" · ")}: รอเชื่อมแหล่งข้อมูลยอดขาย · ` : ""}วันนี้ยังไม่ปิดไม่นับเป็นวันที่ทีมไม่กรอก · ชี้ที่ช่องเพื่อดูคำเต็ม</p>
  </section>;
}

const INV_ORDER = { unreadable: 0, empty: 1, callable: 2, has_data: 3 };
/** แหล่งอื่นในระบบขาย จากรอบสำรวจล่าสุด — แหล่งที่อ่านไม่ได้/ยังว่างขึ้นก่อน · หัวส่วนสรุปว่าอ่านได้กี่แหล่ง */
export function InventoryList({ run }) {
  const sources = inventorySources(run?.summary).sort((a, b) => INV_ORDER[a.state] - INV_ORDER[b.state]);
  const readable = sources.filter((source) => source.state === "has_data" || source.state === "callable").length;
  return <section className="sy-sec sy-inventory" aria-labelledby="sy-sec-inv">
    <header className="sy-sec-head">
      <h3 className="sy-sub" id="sy-sec-inv">แหล่งอื่นในระบบขาย</h3>
      {run && <p className={`sy-sec-sum sy-inv-sum ${readable === sources.length ? "ok" : "warn"}`}>อ่านได้ {readable} จาก {sources.length} แหล่ง</p>}
    </header>
    {!run ? <div className="sy-empty"><Radar size={22} aria-hidden="true" /><strong>ยังไม่เคยสำรวจแหล่งข้อมูล</strong><span>ระบบสำรวจเองวันละครั้งพร้อมรอบดึงยอดขาย</span></div> : <>
      <p className="sy-inventory-meta">สำรวจล่าสุด {when(run.started_at)} · {pipelineRunView(run).trigger}</p>
      <ul>{sources.map((source) => <li key={source.key}>
        <span className="sy-inv-main"><b>{source.label}</b><small>{source.detail}</small></span>
        <span className={`sy-chip ${source.state === "has_data" || source.state === "callable" ? "ok" : source.state === "empty" ? "warn" : "bad"}`}>{SOURCE_STATE[source.state]}</span>
      </li>)}</ul>
    </>}
  </section>;
}

/** สิทธิ์และคีย์ */
export function AccessPanel({ authorizations = [], salesRun = null, now = Date.now() }) {
  const active = authorizations.filter((item) => item?.status === "connected");
  const salesView = salesRun ? pipelineRunView(salesRun) : null;
  /* หัวแบบเดียวกับแท็บบัญชี Meta: คำอธิบายซ้าย ลิงก์ขวา · ชื่อแท็บบอกอยู่แล้วว่าเป็นสิทธิ์และคีย์ (h2 ไว้ให้โปรแกรมอ่านจอ) */
  return <section className="sy-panel sy-access-panel" aria-labelledby="sy-access-title">
    <h2 id="sy-access-title" className="ads-sr-only">สิทธิ์และคีย์</h2>
    <div className="sy-pane-head"><p>หมดอายุหรือขาดสิทธิ์เมื่อไร ข้อมูลจะหยุดเข้า</p><Link to="/mkt/ads?panel=settings&tab=sources">จัดการการเชื่อม</Link></div>
    <ul className="sy-access">
      {active.length ? active.map((item) => {
        const days = tokenDaysLeft(item.expires_at, now);
        const tone = days == null ? "warn" : days <= 7 ? "bad" : days <= 21 ? "warn" : "ok";
        return <li key={item.id}>
          <span className="sy-access-ico" aria-hidden="true"><KeyRound size={16} /></span>
          <span className="sy-access-main"><b>Meta · {item.provider_user_name ?? "บัญชีที่เชื่อม"}</b>
            <small>{days == null
              ? "Meta ไม่ได้ส่งวันหมดอายุมาตอนเชื่อม — ระบบเตือนล่วงหน้าไม่ได้ ถ้าข้อมูลหยุดเข้า ให้กดเชื่อมใหม่"
              : `หมดอายุ ${when(item.expires_at)} · กดเชื่อมใหม่ก่อนถึงกำหนด`}</small></span>
          {/* อายุ token ที่เหลือจาก 60 วัน (อายุ long-lived token ของ Meta) — เห็นว่าใกล้หมดแค่ไหนโดยไม่ต้องคิดเลข */}
          {days != null ? <span className={`sy-life ${tone}`} aria-hidden="true" style={{ "--p": Math.max(0, Math.min(1, days / 60)) }}><i /></span> : <span aria-hidden="true" />}
          <span className={`sy-chip ${tone}`}>{days == null ? "ไม่รู้วันหมดอายุ" : `เหลือ ${days} วัน`}</span>
        </li>;
      }) : <li>
        <span className="sy-access-ico" aria-hidden="true"><KeyRound size={16} /></span>
        <span className="sy-access-main"><b>Meta</b><small>เชื่อมในหน้าตั้งค่า › บัญชี</small></span>
        <span aria-hidden="true" />
        <span className="sy-chip bad">ยังไม่ได้เชื่อม</span>
      </li>}
      <li>
        <span className="sy-access-ico" aria-hidden="true"><ReceiptText size={16} /></span>
        <span className="sy-access-main"><b>คีย์ระบบขาย (marketing_bridge)</b>
          <small>{salesRun ? `ยืนยันจากรอบดึงล่าสุด ${when(salesRun.started_at)}${salesView.errorText ? ` · ${salesView.errorText}` : ""}` : "กด “ตรวจการเชื่อมต่อ” ในส่วนระบบขาย"}</small></span>
        <span aria-hidden="true" />
        <span className={`sy-chip ${salesView?.tone ?? "muted"}`}>{salesView ? (salesRun.status === "success" || salesRun.status === "partial" ? "ใช้ได้" : "มีปัญหา") : "ยังไม่ได้ใช้"}</span>
      </li>
    </ul>
  </section>;
}
