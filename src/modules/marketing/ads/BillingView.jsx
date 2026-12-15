import { Button, TextField } from "../../../foundation/design/controls.jsx";
import { isoDay } from "../adsScope.js";
/* หน้า "บิล & กระทบยอด" (spec docs/superpowers/specs/2026-09-22-billing-recon.md)
   ทำให้ง่ายลง 29 ก.ย. (อาร์ต: "ใช้งานยาก เอาให้ง่ายกว่าเดิม ไม่ต้องอะไรเยอะ") — คอลัมน์เดียว 3 ส่วน:
   1) เดือนนี้จ่ายไปเท่าไหร่ + ปกติไหม  2) เรื่องที่ต้องดู (ขึ้นเฉพาะเมื่อมี)  3) ใบเสร็จ (กรองบัญชีด้วยปุ่ม · กดดูรายละเอียด)
   ของสำหรับฝ่ายบัญชี (เทียบกับค่าแอด · ตารางรายบัญชี · บันทึกผลตรวจ) พับไว้ในหัวข้อเดียวด้านล่าง
   team_lead เท่านั้น (RLS คุมฝั่งฐานอีกชั้น) · ตัวเลข 2 ตำแหน่งไม่ปัด */
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Download, ExternalLink } from "lucide-react";
import { useApp } from "../useMkt.jsx";
import { useAuth } from "../../../foundation/auth/AuthContext.jsx";
import { FULL_FACTS_WINDOW, useAdsData } from "./useAdsData.js";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { fmtNum } from "../dash/charts/theme.js";
import { buildBillingModel, connectionsFromCards, metaCardsOnly, reviewVerdict } from "./billingModel.js";
import { billListCsv, billingHubUrl, buildBillList } from "./billList.js";
import { BillSheet, ReceiptList } from "./BillReceipts.jsx";
import { BrandMark } from "./BrandMark.jsx";
import { dayTh, money, monthTh, signed } from "./billFormat.js";
import { factsLoadRange } from "./adsFacts.js";
import { parseRuleNumber } from "../creatives/creativeRules.js";
import "./adsWorkspace.css";
import "./billingView.css";
import { DAILY_RUN_LABEL } from "../../../../supabase/functions/_shared/dailySchedule.js";

const HUB = "https://business.facebook.com/billing_hub/payment_activity";
const monthIso = (d) => isoDay(d).slice(0, 7) + "-01";
const shiftMonth = (iso, by) => {
  const d = new Date(iso);
  d.setUTCMonth(d.getUTCMonth() + by);
  return monthIso(d);
};
/* facts โหลดย้อน 200 วัน (adsFacts.factsLoadRange) — เดือนที่เก่ากว่านั้นไม่มีค่าแอด ต้องบอกให้ชัด ไม่ใช่ขึ้น ฿0 */
const FACTS_WINDOW_DAYS = 200;
const isoToday = () => isoDay(new Date());
/* ยอดที่ไม่รู้แน่ (เวลาตัดในวันไม่รู้) แสดงเป็นช่วง — ห้ามเลือกตัวเลขเดียวให้ดูแน่นอนกว่าความจริง */
const moneyRange = (min, max) => (min == null ? "—" : max == null ? `อย่างน้อย ${money(min)}` : Math.abs(max - min) < 0.005 ? money(min) : `${money(min)} – ${money(max)}`);
const STATUS_TEXT = { match: "ตรงกับใบแจ้งยอด", minor: "ต่างจากใบแจ้งยอดเล็กน้อย", review: "ต่างจากใบแจ้งยอดเกินเกณฑ์" };

function downloadText(name, content) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

/** เปิดหน้าต่างบิลแล้วปิด = โฟกัสกลับไปที่แถวเดิม (คีย์บอร์ดไม่หลงตำแหน่ง) */
function useBillSheet() {
  const [open, setOpen] = useState(null);
  const trigger = useRef(null);
  const show = (item) => { trigger.current = document.activeElement; setOpen(item); };
  const close = () => { setOpen(null); requestAnimationFrame(() => trigger.current?.focus?.()); };
  return { open, show, close };
}

const nameOf = (row) => row.brandName || row.accountName;

/* เรื่องที่ต้องดู — เป็นประโยคบอกว่าเกิดอะไร + ทำอะไรต่อ · ของที่เกี่ยวกับบัญชีเดียวมีปุ่มดูใบเสร็จของบัญชีนั้น */
function issuesOf(model) {
  const out = model.alerts.map((a) => ({ key: a.key, tone: a.tone === "rose" ? "rose" : "amber", text: a.text, account: null }));
  for (const r of model.rows) {
    const m = r.chargeMatch;
    if (r.flag?.text === "ยอดค้างไม่ตรง") out.push({ key: `bal-${r.external_account_id}`, tone: "amber", account: r.external_account_id,
      text: `${nameOf(r)}: ยอดค้างใน Meta ${money(r.balance)} ไม่อยู่ในช่วงที่ระบบคำนวณ (${moneyRange(m?.unbilledMin, m?.unbilledMax)}) — เทียบใน Billing hub` });
    if (r.flag?.text === "เช็ก VAT") out.push({ key: `vat-${r.external_account_id}`, tone: "amber", account: r.external_account_id,
      text: `${nameOf(r)}: มีบิลที่เกินค่าแอดถ้ายอดตัดไม่รวม VAT — เช็กใบกำกับใน Billing hub` });
  }
  return out;
}

const LEVEL = { rose: ["bad", "ต้องแก้"], amber: ["warn", "เตือน"] };   // คำเดียวกับหน้า Sync — ระดับเป็นคำ ไม่ใช่สีอย่างเดียว
const cents = (n) => Math.round(Number(n) * 100);

/** ตัดบัตรรายวันทั้งเดือน (รื้อ 10 ธ.ค. 69) — ช่องละวัน สูงตามยอดที่ตัดสำเร็จ · เลือกบัญชีแล้วส่วนของบัญชีนั้นเข้ม วันอื่นจาง
    ตัวเลขจริงอยู่ในรายการใบเสร็จด้านล่าง (กราฟนี้คือภาพรวมจังหวะการตัดบัตร ไม่ใช่ที่อ่านยอด) */
function ChargeDays({ month, items, scope, scopeName, today }) {
  const ym = month.slice(0, 7);
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const byDay = new Map();
  for (const i of items) {
    if (i.kind !== "charge" || !String(i.date).startsWith(ym)) continue;
    const d = byDay.get(i.date) ?? { total: 0, count: 0, picked: 0 };
    d.total += cents(i.amount); d.count += 1;
    if (scope && i.accountId === scope) d.picked += cents(i.amount);
    byDay.set(i.date, d);
  }
  const max = Math.max(0, ...[...byDay.values()].map((d) => d.total));
  const peak = [...byDay.entries()].sort((a, b) => b[1].total - a[1].total)[0];
  const days = Array.from({ length: last }, (_, k) => `${ym}-${String(k + 1).padStart(2, "0")}`);
  const ticks = [1, 8, 15, 22, last];
  return <figure className="bl-days-wrap">
    <figcaption><span>ตัดบัตรรายวัน</span>{peak && <span>มากสุด {dayTh(peak[0])} · <b>{money(peak[1].total / 100)}</b></span>}</figcaption>
    <div className="bl-days" role="img" aria-label={`ตัดบัตรรายวัน ${byDay.size} วันใน ${monthTh(month)}${peak ? ` · มากสุด ${dayTh(peak[0])} ${money(peak[1].total / 100)}` : ""}`}>
      {days.map((day) => {
        const d = byDay.get(day);
        const future = Boolean(today) && day > today;
        const cls = ["bl-day", future ? "is-future" : "", day === today ? "is-today" : "", scope && d && !d.picked ? "is-dim" : ""].filter(Boolean).join(" ");
        const title = d ? `${dayTh(day)} · ${money(d.total / 100)} · ${d.count} ใบ${scope && d.picked ? ` · ${scopeName} ${money(d.picked / 100)}` : ""}`
          : `${dayTh(day)} · ${future ? "ยังไม่ถึงวันนี้" : "ไม่มีการตัดบัตร"}`;
        return <span key={day} data-day={day} className={cls} title={title}>
          {d && <i className="bl-bar" style={{ height: `${Math.max(4, (d.total / max) * 100)}%` }} />}
          {d && scope && d.picked > 0 && <i className="bl-bar bl-bar-pick" style={{ height: `${Math.max(4, (d.picked / max) * 100)}%` }} />}
        </span>;
      })}
    </div>
    <div className="bl-days-axis" aria-hidden="true">
      {ticks.map((t) => <span key={t} style={{ left: `${((t - 0.5) / last) * 100}%` }}>{t === 1 ? `1 ${monthTh(month)}` : t}</span>)}
    </div>
  </figure>;
}

/** รางบัญชี = ตัวกรองใบเสร็จ + ยอดแยกบัญชีในที่เดียว (เดิมเป็นปุ่มเม็ดยาที่ยอดตัวเล็กจนอ่านไม่ออก) */
function AccountRail({ chips, scope, onPick, totals, markFor, known }) {
  const all = [...totals.values()].reduce((acc, t) => ({ cents: acc.cents + t.cents, count: acc.count + t.count }), { cents: 0, count: 0 });
  const max = Math.max(0, ...[...totals.values()].map((t) => t.cents));
  const railRef = useRef(null);
  /* จอแคบรางเป็นแถวเลื่อนข้าง — บัญชีที่ถูกเลือก (เช่นกดจากเรื่องที่ต้องดู) ต้องเลื่อนมาให้เห็น */
  useEffect(() => { railRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" }); }, [scope]);
  return <div className="bl-rail" role="group" aria-label="เลือกบัญชี" ref={railRef}>
    <button type="button" className="bl-rail-all" aria-pressed={!scope} onClick={() => onPick("all")}>
      <b>ทั้งหมด</b><span className="bl-rail-amt">{all.count ? money(all.cents / 100) : "—"}</span>
      <small>{all.count ? `${all.count} ใบ · ${chips.length} บัญชี` : `${chips.length} บัญชี`}</small>
    </button>
    {chips.map((a) => {
      const t = totals.get(a.id);
      const off = known && !a.connected;
      return <button key={a.id} type="button" aria-pressed={scope === a.id} onClick={() => onPick(a.id)}
        aria-label={`${a.name}${off ? " (นอกระบบ)" : ""} ${t ? `${money(t.cents / 100)} ${t.count} ใบ` : "ยังไม่มีบิล"}`}>
        {markFor(a.id, a.name)}
        <span className="bl-rail-name"><b>{a.name}</b><small>{[a.account !== a.name ? a.account : null, t ? `${t.count} ใบ` : "ยังไม่มีบิล"].filter(Boolean).join(" · ")}</small></span>
        <span className="bl-rail-amt">{t ? money(t.cents / 100) : "—"}</span>
        {off && <span className="bl-rail-off">นอกระบบ</span>}
        <i className="bl-rail-bar" aria-hidden="true"><i style={{ width: t && max ? `${(t.cents / max) * 100}%` : 0 }} /></i>
      </button>;
    })}
  </div>;
}

function ConfirmForm({ row, month, onSaved, onCancel }) {
  const [statementText, setStatementText] = useState(row.statement != null ? String(row.statement) : "");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(null);   // ค่าที่รอยืนยัน — ผลตรวจ append-only แก้ไม่ได้ จึงต้องให้ดูอีกรอบก่อนส่ง (ชุด D ข้อ 18)
  /* ฟอร์มเปล่ากดบันทึกได้ = ได้หลักฐาน "ตรวจแล้ว" ที่ไม่มีอะไรยืนยันว่าตรวจอะไร
     และลบไม่ได้เพราะ append-only — ต้องกรอกอย่างน้อยหนึ่งอย่างก่อน (B2 22 ก.ย.) */
  const empty = statementText.trim() === "" && note.trim() === "";
  const review = () => {
    const statement = parseRuleNumber(statementText);
    if (Number.isNaN(statement)) { setError("ยอดก่อน VAT ต้องเป็นตัวเลข เช่น 180,900"); return; }
    setError(null);
    setPending({ statement, note: note.trim(), verdict: reviewVerdict(statement, row.spend) });
  };
  const save = async () => {
    setSaving(true); setError(null);
    try {
      /* ไม่ส่ง reviewer — RPC ผูกชื่อจาก auth.uid() ฝั่ง server (กันปลอมชื่อคนตรวจ · security-review 22 ก.ย.) */
      await apiClient.ads.addBillingReview({
        month, external_account_id: row.external_account_id,
        verdict: pending.verdict, statement_amount: pending.statement, note: pending.note,
      });
      onSaved();
    } catch { setError("บันทึกไม่สำเร็จ — ข้อมูลที่กรอกยังอยู่ กดยืนยันอีกครั้งได้"); }
    finally { setSaving(false); }
  };
  if (pending) return <div className="bl-confirm bl-confirm--check" role="group" aria-label="ยืนยันบันทึกผลตรวจ">
    <b>บันทึกแล้วแก้ไม่ได้</b>
    <dl>
      <div><dt>ยอดก่อน VAT ตามใบแจ้งยอด</dt><dd>{pending.statement == null ? "ไม่ได้กรอก" : money(pending.statement)}</dd></div>
      <div><dt>หมายเหตุ</dt><dd>{pending.note || "—"}</dd></div>
      <div><dt>ผล</dt><dd>{pending.verdict === "match" ? "ตรงกับค่าแอดที่ระบบนับ" : "บันทึกเป็น 'มีหมายเหตุ'"}</dd></div>
    </dl>
    {error && <p className="bl-error" role="alert">{error}</p>}
    <div className="bl-confirm-actions">
      <button type="button" disabled={saving} onClick={save}>{saving ? "กำลังบันทึก…" : "ยืนยันบันทึก"}</button>
      <button type="button" className="bl-ghost" disabled={saving} onClick={() => { setPending(null); setError(null); }}>กลับไปแก้</button>
    </div>
  </div>;
  return <div className="bl-confirm">
    {/* ระบบเทียบกับค่าแอดก่อน VAT — ต้องบอก ไม่งั้นบัญชีกรอกยอดรวม VAT แล้วขึ้น "ต้องตรวจ" ผิด (ทดสอบแบบผู้ใช้จริง) */}
    <div className="bl-confirm-fields">
      <TextField label="ยอดก่อน VAT ตามใบแจ้งยอด" inputMode="decimal" placeholder="เช่น 180,900 (ไม่บังคับ)"
        value={statementText} onChange={(e) => setStatementText(e.target.value)} />
      <TextField label="หมายเหตุ" placeholder="เช่น เทียบใบแจ้งยอดแล้ว"
        value={note} onChange={(e) => setNote(e.target.value)} />
    </div>
    {error && <p className="bl-error" role="alert">{error}</p>}
    {empty && <p className="bl-hint">กรอกยอดตามใบแจ้งยอดหรือหมายเหตุ</p>}
    <div className="bl-confirm-actions">
      <button type="button" disabled={empty} onClick={review}>บันทึกผลตรวจ</button>
      {!empty && <button type="button" className="bl-ghost" onClick={() => onCancel?.()}>ล้างที่กรอก</button>}
    </div>
  </div>;
}

/* ทำไมยอดตัดบัตรไม่เท่าค่าแอด — อยู่ในส่วนพับสำหรับฝ่ายบัญชี */
function Why({ b, month, current }) {
  const m = monthTh(month), prev = monthTh(shiftMonth(month, -1)), next = monthTh(shiftMonth(month, 1));
  const steps = [
    { key: "after", value: -b.afterMonth, label: current ? "ใช้แล้ว ยังไม่ถึงรอบตัดบัตร" : `ใช้ปลาย ${m} ไปตัดใน ${next}` },
    { key: "prev", value: b.fromPrev, label: `ค่าแอด ${prev} ที่มาตัดใน ${m}` },
    { key: "vat", value: b.vatCharged, label: "VAT ที่ Meta เก็บ" },
    { key: "unmatched", value: b.unmatched, label: "ไม่มีค่าแอดที่ระบบเห็นรองรับ", tone: "rose" },
    { key: "off", value: b.offSystem, label: "บัญชีนอกระบบ", tone: "rose" },
  ].filter((s) => Math.abs(s.value) >= 0.005);
  return <section className="bl-why" aria-labelledby="bl-why-title">
    <h3 id="bl-why-title">ทำไมยอดตัดบัตรไม่เท่ากับค่าแอด</h3>
    <dl>
      <div><dt>ค่าแอดที่ใช้ใน {m}</dt><dd>{money(b.spend)}</dd></div>
      {steps.map((s) => <div key={s.key} className={s.tone ?? ""}><dt>{s.label}</dt><dd>{signed(s.value)}</dd></div>)}
      <div className="bl-why-sum"><dt>Meta ตัดบัตรใน {m}</dt><dd>{money(b.charged)}</dd></div>
    </dl>
  </section>;
}

/* โครงการ์ดสรุประหว่างโหลดบิล — โครงเดียวกับการ์ดที่มีกราฟรายวัน (ส่วนใหญ่ของเดือนมีรายการตัด) จะได้ไม่โต 97→309px ตอนข้อมูลมา
   ไม่มีตัวเลข · ไม่บอก "ยังไม่มีรายการตัดบัตร" (ยังไม่รู้) */
function SumSkeleton() {
  return <section className="bl-card bl-sum has-chart bl-sum--skel" aria-busy="true" aria-label="สรุปค่าแอดที่จ่าย กำลังโหลด">
    <div className="bl-sum-top">
      <div className="bl-sum-main">
        <b className="bl-paid"><i className="bl-skel bl-skel--paid" /></b>
        <p><i className="bl-skel" /><br /><i className="bl-skel bl-skel--short" /></p>
        <div className="bl-sum-status ok"><i className="bl-skel bl-skel--short" /></div>
      </div>
      <figure className="bl-days-wrap" aria-hidden="true">
        <figcaption><i className="bl-skel bl-skel--short" /></figcaption>
        <div className="bl-days" />
        <div className="bl-days-axis" />
      </figure>
    </div>
  </section>;
}

export function BillingView({ month: initialMonth }) {
  const { data, demo } = useApp();
  const { user } = useAuth();
  /* บิลจัดสรรรายการตัดบัตรที่คร่อมเดือนด้วยค่าแอดทุกวันที่โหลดไว้ → ต้องการทั้งหน้าต่าง (เท่าเดิม ไม่ลดช่วง) */
  const ads = useAdsData({ needFrom: FULL_FACTS_WINDOW, media: true });   // ภาพย่อในใบเสร็จ
  const [month, setMonth] = useState(() => initialMonth ?? monthIso(new Date()));
  const [remote, setRemote] = useState({ status: "loading", snapshots: [], reviews: [], charges: [] });
  const [reloadKey, setReloadKey] = useState(0);
  const [savedName, setSavedName] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const [account, setAccount] = useState("all");
  const sheet = useBillSheet();
  const isLead = user?.role === "team_lead";

  useEffect(() => {
    if (!isLead || demo) return;
    let alive = true;
    setRemote((r) => ({ ...r, status: "loading" }));
    Promise.all([apiClient.ads.accountSnapshots(), apiClient.ads.billingReviews(month), apiClient.ads.billingCharges(month)])
      .then(([snapshots, reviews, charges]) => { if (alive) setRemote({ status: "ready", snapshots, reviews, charges }); })
      .catch(() => { if (alive) setRemote({ status: "error", snapshots: [], reviews: [], charges: [] }); });
    return () => { alive = false; };
  }, [month, isLead, demo, reloadKey]);

  const thisMonth = monthIso(new Date());
  const atLatestMonth = month >= thisMonth;
  const loadFrom = factsLoadRange(isoToday(), FACTS_WINDOW_DAYS).from;
  /* วันแรกที่ระบบมีค่าแอดจริง (ทดสอบละเอียดรอบ 2: หน้าจริงมีตั้งแต่ 18 มิ.ย.) */
  const dataFrom = ads.pilot?.summary?.from ?? null;
  const windowFrom = dataFrom && dataFrom > loadFrom ? dataFrom : loadFrom;
  const outOfWindow = month < windowFrom;
  /* ยังโหลด/โหลดไม่สำเร็จ/ข้อมูลจำลอง = "ไม่รู้" ต้องขึ้น — ไม่ใช่ ฿0.00 (รีวิว UX 25 ก.ย.) */
  const spendState = ads.source !== "meta_pilot" ? "mock" : ads.pilot?.status === "ready" ? "ready" : ads.pilot?.status === "error" ? "error" : "loading";
  const spendKnown = spendState === "ready" && !outOfWindow;
  const today = isoToday();
  /* เฉพาะ Meta — ค่าแอดช่องทางอื่นเข้าระบบทางไฟล์ ไม่มีรายการตัดบัตรให้กระทบยอดที่หน้านี้ */
  const metaCards = useMemo(() => (spendKnown ? metaCardsOnly(ads.cards ?? []) : []), [ads.cards, spendKnown]);
  const model = useMemo(() => buildBillingModel({
    month, cards: metaCards, connections: connectionsFromCards(metaCards),
    snapshots: remote.snapshots, reviews: remote.reviews, brands: data.brands ?? [], spendKnown,
    charges: remote.charges, today,
  }), [month, metaCards, remote, data.brands, spendKnown, today]);
  const allBills = useMemo(() => buildBillList({ month, charges: remote.charges, rows: model.rows, snapshots: remote.snapshots }),
    [month, remote.charges, remote.snapshots, model.rows]);
  /* ปุ่มกรอง = ทุกบัญชีของเดือน (แถวกระทบยอด + บัญชีที่มีบิล) — เดือนที่ยังไม่มีบิลก็ต้องเลือกบัญชีไปบันทึกผลตรวจได้ */
  const chips = useMemo(() => {
    const map = new Map(model.rows.map((r) => [r.external_account_id, { id: r.external_account_id, name: nameOf(r), account: r.accountName || nameOf(r), connected: r.connected }]));
    for (const a of allBills.accounts) if (!map.has(a.id)) map.set(a.id, { id: a.id, name: a.brandName || a.name, account: a.name, connected: a.connected });
    return [...map.values()];
  }, [model.rows, allBills.accounts]);
  /* บัญชีที่เลือกไม่มีในเดือนนี้ (เปลี่ยนเดือน) = กลับไปทุกบัญชี */
  const scope = account !== "all" && chips.some((a) => a.id === account) ? account : null;
  const items = scope ? allBills.items.filter((i) => i.accountId === scope) : allBills.items;
  const picked = scope ? model.rows.find((r) => r.external_account_id === scope) ?? null : null;
  const brands = data.brands ?? [];
  const brandFor = (accountId, fallbackName) => {
    const row = model.rows.find((r) => r.external_account_id === accountId);
    return (row?.brandId && brands.find((b) => b.id === row.brandId)) || { id: null, name: fallbackName };
  };
  const markFor = (i) => <BrandMark brand={brandFor(i.accountId, i.brandName || i.accountName)} size={28} />;
  /* ยอดตัดสำเร็จ + จำนวนใบต่อบัญชี — รางบัญชี (บวกเป็นสตางค์) */
  const chargedBy = useMemo(() => {
    const map = new Map();
    for (const i of allBills.items) if (i.kind === "charge") {
      const t = map.get(i.accountId) ?? { cents: 0, count: 0 };
      map.set(i.accountId, { cents: t.cents + cents(i.amount), count: t.count + 1 });
    }
    return map;
  }, [allBills]);
  const spendThrough = month.slice(0, 7) === today.slice(0, 7)
    ? (ads.cards ?? []).filter((c) => Number(c?.metrics?.spend) > 0).map((c) => String(c.fact_date ?? "").slice(0, 10)).filter((d) => d.startsWith(month.slice(0, 7))).sort().at(-1) : null;

  /* การเงินบริษัท — จำกัดตามข้อเคาะ 22 ก.ย. · RLS ฝั่งฐานปิดข้อมูลอยู่แล้ว หน้านี้แค่ไม่หลอกให้กดต่อ */
  if (!isLead) return <main className="aw bl"><section className="aw-panel"><p>เฉพาะหัวหน้าทีมเท่านั้น</p></section></main>;

  if (demo) return <main className="aw bl">
    <section className="aw-panel"><h1>บิลค่าแอด</h1><p className="bl-notice" role="status">บิลและการกระทบยอดใช้ข้อมูลจริงเท่านั้น</p></section>
  </main>;

  const ready = remote.status === "ready";
  const paid = ready && allBills.totals.chargedCount > 0 ? allBills.totals.charged : null;
  const issues = ready ? issuesOf(model) : [];
  const listTotal = items.filter((i) => i.kind === "charge").reduce((n, i) => n + Math.round(i.amount * 100), 0) / 100;
  const csvName = `meta-bills-${month.slice(0, 7)}${scope ? `-${scope}` : ""}.csv`;
  const whyOf = picked ? picked.bridge : model.bridge;

  const scopeName = scope ? chips.find((a) => a.id === scope)?.name : null;
  const pickAccount = (id) => {
    setAccount(id);
    /* กดจากเรื่องที่ต้องดู = พาไปที่ใบเสร็จของบัญชีนั้น (โฟกัสก่อน แล้วค่อยเลื่อน — โฟกัสหลังเลื่อนจะตัดการเลื่อนทิ้ง) */
    const head = document.getElementById("bl-receipts-title");
    head?.focus?.({ preventScroll: true });
    head?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };
  const notes = [
    outOfWindow && `ข้อมูลค่าแอดของเดือนนี้ไม่ครบ — ${windowFrom === loadFrom ? `เกินช่วงข้อมูลที่ระบบเก็บไว้ (${FACTS_WINDOW_DAYS} วันล่าสุด ตั้งแต่ ${dayTh(windowFrom)})` : `ระบบมีข้อมูลค่าแอดตั้งแต่ ${dayTh(windowFrom)}`} ตัวเลขค่าแอดจึงไม่แสดง ไม่ได้แปลว่าเดือนนั้นไม่ได้ยิงแอด`,
  ].filter(Boolean);
  /* ข้อความโหลดอยู่ใน live region ที่มองไม่เห็น — เดิมเป็นบรรทัดเหนือการ์ด หายแล้วทุกอย่างกระโดดขึ้น (ตรวจการโหลด 10 ธ.ค. 69)
     ที่ตาเห็น = โครงการ์ดสรุป (SumSkeleton) ขนาดเท่าของจริง */
  const loadingText = [spendState === "loading" && "กำลังโหลดค่าแอด…", remote.status === "loading" && "กำลังโหลดข้อมูลบิล…"].filter(Boolean).join(" ");

  return <main className="aw bl">
    {/* หัวหน้าเดียวกับหน้า Sync / คลัง Creative (รื้อ 10 ธ.ค. 69): ไม่มีกรอบ · ชื่อซ้าย ตัวเลือกเดือนขวา */}
    <section className="aw-toolbar aw-toolbar--bare" aria-label="เลือกรอบบิล">
      <header className="aw-header">
        <div className="bl-title">
          <h1>บิลค่าแอด</h1>
          {/* ตั้งแต่มีค่าแอด Google/ChatGPT ในระบบ ต้องบอกว่าหน้านี้ไม่ได้รวม ไม่งั้นคนอ่านจะนึกว่าครบทั้งบัตร
              เขียนเป็นภาษาคน ไม่พูดถึงวิธีที่ข้อมูลเข้าระบบ — กติกาเดิมของหน้านี้คือห้ามมีศัพท์ระบบ (billingView.component.test.jsx) */}
          <p className="bl-scope">ยอดตัดบัตร · นับเฉพาะ <b>Meta</b> ไม่รวม Google Ads และ <span className="ui-unit">ChatGPT Ads</span><span className="ui-separator"> · </span><span className="ui-line">อัปเดต {DAILY_RUN_LABEL} น.</span></p>
        </div>
        <div className="aw-controls bl-head-actions">
          {!atLatestMonth && <Button onClick={() => setMonth(thisMonth)}>เดือนนี้</Button>}
          <div className="bl-month" role="group" aria-label="เลือกรอบเดือน">
            <button type="button" aria-label="เดือนก่อนหน้า" onClick={() => setMonth((x) => shiftMonth(x, -1))}><ChevronLeft size={16} aria-hidden="true" /></button>
            <b aria-live="polite">{model.rangeLabel}</b>
            <button type="button" aria-label="เดือนถัดไป" disabled={atLatestMonth} title={atLatestMonth ? "เดือนปัจจุบันคือรอบล่าสุด" : undefined}
              onClick={() => setMonth((x) => shiftMonth(x, 1))}><ChevronRight size={16} aria-hidden="true" /></button>
          </div>
        </div>
      </header>
    </section>

    {notes.map((text) => <p key={text} className="aw-key bl-note">{text}</p>)}
    {spendState === "error" && <div className="bl-alert" role="alert">
      <AlertTriangle size={16} aria-hidden="true" />
      <span><b>โหลดค่าแอดไม่สำเร็จ</b></span>
      <button type="button" onClick={() => ads.reload?.()}>ลองใหม่</button>
    </div>}
    {spendState === "mock" && <p className="bl-notice" role="status">กระทบยอดไม่ได้ในโหมดข้อมูลจำลอง</p>}
    {remote.status === "error" && <div className="bl-alert" role="alert">
      <AlertTriangle size={16} aria-hidden="true" />
      <span><b>ยอดค้างและผลตรวจโหลดไม่สำเร็จ</b>{spendKnown ? " — ตัวเลขค่าแอดยังถูกต้อง" : ""}</span>
      <button type="button" onClick={() => setReloadKey((k) => k + 1)}>ลองใหม่</button>
    </div>}
    <p className="ads-sr-only" role="status">{loadingText}</p>
    <p className="bl-saved" role="status" aria-label="ผลการบันทึก">{savedName ? `บันทึกผลตรวจ ${savedName} แล้ว` : ""}</p>

    {/* 1) เดือนนี้จ่ายไปเท่าไหร่ + ปกติไหม — ยอดซ้าย · จังหวะการตัดบัตรรายวันขวา · เรื่องที่ต้องดูต่อท้ายในการ์ดเดียวกัน */}
    {remote.status === "loading" ? <SumSkeleton /> : <section className={`bl-card bl-sum${paid != null ? " has-chart" : ""}`} aria-labelledby="bl-sum-title">
      <h2 id="bl-sum-title" className="ads-sr-only">จ่ายค่าแอด {model.rangeLabel}</h2>
      <div className="bl-sum-top">
        <div className="bl-sum-main">
          <b className="bl-paid">{money(paid)}</b>
          {paid == null ? <p>{remote.status === "error" ? "โหลดไม่สำเร็จ" : `ยังไม่มีรายการตัดบัตร · ดึงทุกเช้า ${DAILY_RUN_LABEL}`}</p>
            : <p>Meta ตัดบัตร {model.rangeLabel} · {allBills.totals.chargedCount} ใบเสร็จ<br />VAT ที่ต้องยื่น ภ.พ.36 ประมาณ <b>{money(allBills.totals.vat36)}</b></p>}
          {ready && paid != null && <div className={`bl-sum-status ${issues.length ? "warn" : "ok"}`} role="status">
            {issues.length ? <AlertTriangle size={15} aria-hidden="true" /> : <CheckCircle2 size={15} aria-hidden="true" />}
            <span>{issues.length ? `มี ${issues.length} เรื่องต้องดู` : "ทุกอย่างปกติ"}</span>
          </div>}
        </div>
        {ready && paid != null && <ChargeDays month={month} items={allBills.items} scope={scope} scopeName={scopeName} today={model.current ? today : null} />}
      </div>
      {/* 2) เรื่องที่ต้องดู — ขึ้นเฉพาะเมื่อมี · ระดับเป็นคำ */}
      {issues.length > 0 && <div className="bl-issues" role="region" aria-label="เรื่องที่ต้องดู">
        <ul>{issues.map((x) => <li key={x.key}>
          <span className={`bl-level ${LEVEL[x.tone]?.[0] ?? "warn"}`}>{LEVEL[x.tone]?.[1] ?? "เตือน"}</span>
          <span className="bl-issue-text">{x.text}</span>
          {x.account ? <Button onClick={() => pickAccount(x.account)}>ดูใบเสร็จ</Button> : <span />}
        </li>)}</ul>
      </div>}
    </section>}

    {/* 3) ใบเสร็จ — รางบัญชีซ้าย (ยอด · จำนวนใบ · กรอง) · รายการขวา · กดแถวดูว่าบิลนั้นจ่ายค่าอะไร */}
    <section className="bl-card bl-receipts" aria-labelledby="bl-receipts-title">
      <header className="bl-card-head">
        <h2 id="bl-receipts-title" tabIndex={-1}>ใบเสร็จ{scopeName && <span> · {scopeName}</span>}</h2>
        <div className="bl-receipts-actions">
          <a className="bl-link" href={scope ? billingHubUrl(scope) : HUB} target="_blank" rel="noreferrer">Billing hub <ExternalLink size={13} aria-hidden="true" /></a>
          <Button disabled={!items.length} onClick={() => downloadText(csvName, billListCsv(items))}>
            <Download size={14} aria-hidden="true" /> ดาวน์โหลด CSV</Button>
        </div>
      </header>
      <div className={`bl-receipts-body${chips.length ? " has-rail" : ""}`}>
        {chips.length > 0 && <AccountRail chips={chips} scope={scope} onPick={setAccount} totals={chargedBy} known={spendKnown}
          markFor={(id, name) => <BrandMark brand={brandFor(id, name)} size={28} />} />}
        <div className="bl-receipts-main">
          {ready ? <ReceiptList key={`${month}|${scope ?? "all"}`} items={items} known={spendKnown} markFor={markFor} onOpen={sheet.show}
            emptyText={scope && allBills.items.length ? `${scopeName} ยังไม่มีบิลใน ${model.rangeLabel} — บัญชีอื่นมี ${allBills.items.length} รายการ` : `เดือนนี้ยังไม่มีรายการตัดบัตร · อัปเดตได้ที่สถานะ Sync`} />
            : <p className="aw-key bl-empty">{remote.status === "error" ? "โหลดรายการใบเสร็จไม่สำเร็จ" : "กำลังโหลดใบเสร็จ…"}</p>}
          {ready && items.length > 0 && <p className="bl-total"><span>รวมที่ตัดสำเร็จ {items.filter((i) => i.kind === "charge").length} ใบ</span><b>{money(listTotal)}</b></p>}
        </div>
      </div>
    </section>

    {/* ของฝ่ายบัญชี — พับไว้ ไม่ต้องเห็นทุกครั้ง (อาร์ตเคาะ 29 ก.ย.) · เปิดแล้ว: ตารางรายบัญชีเต็มกว้าง · สมการ + ผลตรวจคู่กัน */}
    {ready && <details className="bl-card bl-acct">
      <summary><span className="bl-acct-title">เทียบกับค่าแอด และบันทึกผลตรวจ <small>สำหรับฝ่ายบัญชี</small></span><ChevronDown size={16} aria-hidden="true" /></summary>
      <div className="bl-acct-body">
        {spendKnown && model.rows.length > 0 && <div className="aw-table-scroll ui-report" tabIndex={0} role="region" aria-label="ยอดตามบัญชี"><table className="bl-accounts" aria-label="กระทบยอดรายบัญชี">
          <thead><tr><th scope="col">บัญชี</th><th scope="col" className="num">ค่าแอด</th><th scope="col" className="num">ตัดบัตร</th>{model.current && <th scope="col" className="num">ยอดค้างใน Meta</th>}<th scope="col">สถานะ</th></tr></thead>
          <tbody>{model.rows.map((r) => <tr key={r.external_account_id} data-row className={scope === r.external_account_id ? "is-picked" : undefined}>
            <th scope="row">{nameOf(r)}<small>{r.connected ? ` …${r.external_account_id.slice(-4)}` : " ยังไม่ได้เชื่อมเข้าระบบ"}</small></th>
            <td className={`num${r.spend == null ? " zinc" : ""}`}>{r.spend == null ? "ไม่รู้" : money(r.spend)}</td>
            <td className={`num${r.charge ? "" : " zinc"}`}>{r.charge ? money(r.charge.charged) : "—"}</td>
            {model.current && <td className={`num${r.balance == null ? " zinc" : ""}`}>{money(r.balance)}</td>}
            <td data-col="status" className={r.action.tone}><span className={`bl-tone ${r.action.tone}`}>{r.action.text}</span></td>
          </tr>)}</tbody>
        </table></div>}
        {(model.offSystemIdle.length > 0 || model.offSystemUnknown?.length > 0 || (spendThrough && spendThrough < today)) && <div className="bl-acct-notes">
          {model.offSystemIdle.length > 0 && <p className="aw-key">บัญชีนอกระบบที่เดือนนี้ไม่ได้ใช้เงิน {model.offSystemIdle.length} บัญชี · {model.offSystemIdle.map((a) => a.accountName).join(" · ")}</p>}
          {model.offSystemUnknown?.length > 0 && <p className="aw-key">บัญชีนอกระบบที่เดือนนี้ไม่มียอดและไม่ถูกตัดบัตร {model.offSystemUnknown.length} บัญชี · {model.offSystemUnknown.map((a) => a.accountName).join(" · ")}</p>}
          {spendThrough && spendThrough < today && <p className="aw-key">ค่าแอดเดือนนี้นับถึง {dayTh(spendThrough)}</p>}
        </div>}

        <div className="bl-acct-grid">
          {whyOf && whyOf.spend != null && whyOf.charged > 0 && <Why b={whyOf} month={month} current={model.current} />}
          {/* ผลตรวจรายบัญชี (อาร์ตเคาะ 29 ก.ย.) · เลือกบัญชีจากรางบัญชีก่อน · append-only ใช้ผลใหม่สุด */}
          <div className="bl-review">
            <h3>บันทึกผลตรวจ{picked ? ` · ${nameOf(picked)}` : ""}</h3>
            {!picked ? <p className="aw-key">เลือกบัญชีในส่วนใบเสร็จก่อนบันทึกผลตรวจ</p> : <>
              <p className="aw-key">{picked.review ? `ล่าสุด: ${picked.review.verdict === "match" ? "ตรง" : "มีหมายเหตุ"} · ${picked.review.reviewer}` : "ยังไม่ได้ตรวจเดือนนี้"}
                {picked.statement != null && ` · ใบแจ้งยอด ${money(picked.statement)} ${STATUS_TEXT[picked.status] ?? ""}${picked.diff != null ? ` (${signed(picked.diff)} · ${fmtNum((picked.diffPct ?? 0) * 100, 2)}%)` : ""}`}</p>
              <ConfirmForm key={formKey} row={picked} month={month} onCancel={() => setFormKey((k) => k + 1)}
                onSaved={() => { setSavedName(nameOf(picked)); setFormKey((k) => k + 1); setReloadKey((k) => k + 1); }} />
            </>}
          </div>
        </div>
        <p className="aw-key bl-foot">VAT ภ.พ.36 = 7% ของยอดที่จ่าย (ไม่นับบัญชีที่ Meta เก็บ VAT แล้ว) เป็นค่าประมาณ<span className="ui-separator"> · </span>
          <span className="ui-line">ระบบไม่รู้ว่า Meta ตัดบัตรตอนไหนของวัน การแบ่งยอดตามวันจึงเป็นค่าประมาณ</span><span className="ui-separator"> · </span>
          <span className="ui-line">เทียบใบแจ้งยอด <span className="ui-unit">≤ 0.50% ตรงกัน</span> · <span className="ui-unit">≤ 2.00% ต่างเล็กน้อย</span></span><span className="ui-separator"> · </span>
          <span className="ui-line">ผลตรวจแก้ย้อนหลังไม่ได้</span></p>
      </div>
    </details>}

    {sheet.open && <BillSheet item={sheet.open} cards={spendKnown ? ads.cards : []} spendKnown={spendKnown} dataFrom={dataFrom} mark={<BrandMark brand={brandFor(sheet.open.accountId, sheet.open.brandName || sheet.open.accountName)} size={40} />} onClose={sheet.close} />}
  </main>;
}
