/* หน้าตั้งค่าเป้า (แท็บ "เป้า" ในหน้าตั้งค่าโฆษณา)
   ตอบสองคำถาม: เดือนนี้ได้เป้าอะไรมาแล้วจากไหน · ยังขาดอะไร — แล้วเติมเองได้ตรงนั้นเลย
   กติกา 18 ก.ย. 69: ค่าที่แก้ที่นี่ชนะค่าที่ดึงมาเสมอ ทีละช่อง ทีละเดือน (ตรรกะอยู่ใน goalOverrides.js)
   เก็บคนละตารางกับเป้าที่ดึงมา ท่อ sync จึงเขียนทับไม่ได้ */
import { Button, IconButton, SaveButton } from "../../../foundation/design/controls.jsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, CircleAlert, CopyPlus, LoaderCircle } from "lucide-react";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { fmtMoney, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { Dropdown } from "../ui/Dropdown.jsx";
import { BrandMark } from "./BrandMark.jsx";
import { adsErrorText } from "./adsSyncMessages.js";
import { GOAL_EDIT_FIELDS, GOAL_FIELD_GROUPS, goalRowFor, mergeGoals, missingGoalFields, parseGoalInput } from "./goalOverrides.js";
import { SALES_BRAND_IDS } from "./syncSources.js";

const THAI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const monthStart = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
const shiftMonth = (month, by) => { const [y, m] = month.split("-").map(Number); return monthStart(new Date(y, m - 1 + by, 1)); };
const monthLabel = (month) => { const [y, m] = month.split("-").map(Number); return `${THAI_MONTHS[m - 1]} ${y + 543}`; };
const SOURCE_TEXT = { sale_goal: "ระบบขาย", sale_target: "ระบบขาย (เป้าแบบเก่า)", tmk_month: "ระบบ TMK", manual: "แก้เองทั้งหมด" };
/* ชื่อสั้นของต้นทาง ใช้ในช่องที่แคบ ("ระบบขาย ฿210,000" ใต้ช่อง) */
const SOURCE_SHORT = { sale_goal: "ระบบขาย", sale_target: "ระบบขาย", tmk_month: "ระบบ TMK" };
const UNIT_TEXT = { money: "บาท", ratio: "เท่า", pct: "%" };
const EXAMPLE = { money: "เช่น 250,000", count: "เช่น 1,500", ratio: "เช่น 6.5", pct: "เช่น 12%" };
const FIELD_BY_KEY = Object.fromEntries(GOAL_EDIT_FIELDS.map((field) => [field.key, field]));

/** ค่าที่โชว์ในช่องกรอก — มีคอมมาให้อ่านง่าย (parseGoalInput ตัดคอมมาให้อยู่แล้ว)
    %Ads เก็บเป็นสัดส่วน แต่คนอ่าน/พิมพ์เป็นเปอร์เซ็นต์ · ระหว่างพิมพ์ใช้ข้อความที่พิมพ์ตรงๆ ไม่จัดรูปแบบทับ */
const group = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const textOf = (value, unit) => {
  if (value == null) return "";
  if (unit === "pct") return `${Number((value * 100).toFixed(4))}%`;
  if (unit === "ratio") return String(value);
  return group.format(value);
};
/** ค่าที่โชว์ใต้ช่อง (ค่าจากระบบขายที่ถูกทับไว้) — ทศนิยมตามกติกา ห้ามปัด */
const displayOf = (value, unit) => {
  if (value == null) return "—";
  if (unit === "money") return fmtMoney(value);
  if (unit === "pct") return fmtPct(value);
  if (unit === "ratio") return `${fmtNum(value, 2)}×`;
  return fmtNum(value, 0);
};

// The sticky label is inside the scrollport. Native focus scrolling alone considers
// an input hidden behind it visible. Align the entire cell, including its error/reset.
function revealGoalCell(event) {
  const box = event.currentTarget;
  if (box.scrollWidth <= box.clientWidth) return;
  const cell = event.target.closest("td");
  const label = cell?.parentElement.querySelector("th[scope=row]");
  if (!label) return;
  const { left, right } = cell.getBoundingClientRect();
  const start = label.getBoundingClientRect().right;
  const end = box.getBoundingClientRect().left + box.clientLeft + box.clientWidth;
  const shift = left < start - 1 ? left - start : right > end + 1 ? right - end : 0;
  if (shift) box.scrollLeft += shift;
}

function GoalColumns({ count, children }) {
  const scroll = useRef(null);
  const [range, setRange] = useState(null);
  useEffect(() => {
    const box = scroll.current;
    const measure = () => {
      const cell = box.querySelector("thead th");
      if (!cell || box.scrollWidth <= box.clientWidth + 1) return setRange(null);
      const width = cell.getBoundingClientRect().width;
      if (!width) return;
      const first = Math.round(box.scrollLeft / width);
      const visible = count - Math.round((box.scrollWidth - box.clientWidth) / width);
      setRange({ first, last: Math.min(first + visible, count), width });
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(box);
    box.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer?.disconnect();
      box.removeEventListener("scroll", measure);
    };
  }, [count]);
  const step = (by) => { scroll.current.scrollLeft = (range.first + by) * range.width; };
  return <>
    {range && <div className="gs-pager">
      <span aria-live="polite">แบรนด์ {range.first + 1}{range.last > range.first + 1 && `–${range.last}`} จาก {count}</span>
      <IconButton label="แบรนด์ก่อนหน้า" disabled={!range.first} onClick={() => step(-1)}><ChevronLeft size={17} /></IconButton>
      <IconButton label="แบรนด์ถัดไป" disabled={range.last >= count} onClick={() => step(1)}><ChevronRight size={17} /></IconButton>
    </div>}
    <div className="gs-scroll" style={{ "--brands": count }} ref={scroll} tabIndex={0}
      onFocus={revealGoalCell} aria-label="ตารางเป้า เลื่อนซ้ายขวาได้">
      {children}
    </div>
  </>;
}

/** actionsSlot = ช่องปุ่มบนหัวหน้าตั้งค่า (มุมขวาบน) — ปุ่มบันทึกของแท็บนี้ไปอยู่ที่เดียวกับแท็บอื่น
    ไม่ส่งมา (ใช้เดี่ยวๆ / ในเทส) = วางปุ่มในแถบเครื่องมือของตัวเอง */
export function GoalSettingsPanel({ brands = [], isLead = false, toast, actionsSlot = null }) {
  const [month, setMonth] = useState(() => monthStart(new Date()));
  const [state, setState] = useState({ status: "loading", goals: [], overrides: [], error: null });
  const [draft, setDraft] = useState({});        // { brandId: { field: ข้อความที่พิมพ์ } }
  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState(null);
  const latestLoad = useRef(0);

  const canEdit = isLead && !state.overrideError;
  const sourceBrands = useMemo(() => brands.filter((brand) => SALES_BRAND_IDS.includes(brand.id)), [brands]);
  const waitingBrands = useMemo(() => brands.filter((brand) => !SALES_BRAND_IDS.includes(brand.id)), [brands]);

  const load = useCallback(async (target) => {
    const request = ++latestLoad.current;
    setState((prev) => ({ ...prev, status: "loading", error: null }));
    let overrideError = null;
    try {
      /* อ่านค่าที่แก้เองไม่ได้ (ตารางยังไม่ถูกสร้าง / สิทธิ์) ไม่ควรทำให้ทั้งหน้าพัง —
         ครึ่งหนึ่งของงานหน้านี้คือ "ดูว่าได้เป้าอะไรมาแล้ว" ซึ่งยังทำได้ · แค่แก้ไม่ได้ชั่วคราว */
      const [goals, overrides] = await Promise.all([
        apiClient.ads.salesGoals(target),
        apiClient.ads.goalOverrides({ months: [target] }).catch((error) => { overrideError = error; return []; }),
      ]);
      if (request !== latestLoad.current) return;
      setState({ status: "ready", goals: goals ?? [], overrides: overrides ?? [], error: null, overrideError });
    } catch (error) {
      if (request !== latestLoad.current) return;
      setState({ status: "error", goals: [], overrides: [], error, overrideError });
    }
  }, []);
  useEffect(() => {
    setDraft({});
    setSaveResult(null);
    load(month);
  }, [load, month]);

  const merged = useMemo(() => mergeGoals(state.goals, state.overrides), [state.goals, state.overrides]);
  const rowOf = useCallback((brandId) => goalRowFor(merged, brandId, month), [merged, month]);

  /* ค่าที่อยู่ในช่อง = สิ่งที่พิมพ์ไว้ (ถ้ามี) ไม่งั้นคือค่าที่ใช้จริงตอนนี้ */
  const valueText = (brandId, field) => draft[brandId]?.[field.key] ?? textOf(rowOf(brandId)?.[field.key], field.unit);
  const setValue = (brandId, key, text) => {
    setSaveResult(null);
    setDraft((prev) => ({ ...prev, [brandId]: { ...prev[brandId], [key]: text } }));
  };

  /* แปลงฟอร์มทั้งแบรนด์เป็นค่าที่จะบันทึก — เขียน override เฉพาะช่องที่ต่างจากค่าต้นทางจริงๆ
     (พิมพ์เลขเดิมซ้ำ = ไม่สร้าง override ที่ไม่มีความหมาย) */
  const valuesOf = (brandId) => {
    const row = rowOf(brandId);
    const out = {};
    let invalid = null;
    for (const field of GOAL_EDIT_FIELDS) {
      const typed = draft[brandId]?.[field.key];
      if (typed === undefined) {                                   // ไม่ได้แตะช่องนี้ → คงสถานะเดิมไว้
        out[field.key] = row?.sources?.[field.key] === "manual" ? row[field.key] : null;
        continue;
      }
      const parsed = parseGoalInput(typed, field.unit);
      if (parsed === undefined) { invalid = invalid ?? field; continue; }
      const synced = row?.synced?.[field.key] ?? null;
      out[field.key] = parsed === null || parsed === synced ? null : parsed;
    }
    return { values: out, invalid };
  };

  const fieldError = (brandId, field) => {
    const typed = draft[brandId]?.[field.key];
    return typed !== undefined && parseGoalInput(typed, field.unit) === undefined;
  };
  const dirty = Object.values(draft).some((brand) => Object.keys(brand ?? {}).length > 0);
  /* พิมพ์ผิดที่แบรนด์หนึ่งต้องไม่ล็อกการบันทึกของแบรนด์อื่น — save() ข้ามแบรนด์ที่กรอกไม่ถูกและรายงานชื่อไว้แล้ว
     ปุ่มกดไม่ได้ก็ต่อเมื่อทุกแบรนด์ที่แก้ไว้กรอกผิดหมด (กดไปก็ไม่มีอะไรบันทึกได้) */
  const dirtyBrands = sourceBrands.filter((brand) => Object.keys(draft[brand.id] ?? {}).length > 0);
  const anyInvalid = dirtyBrands.length > 0 && dirtyBrands.every((brand) => GOAL_EDIT_FIELDS.some((field) => fieldError(brand.id, field)));

  const save = async () => {
    if (!canEdit || saving || !dirty || state.status !== "ready") return;
    setSaving(true);
    const failed = [];
    const remaining = { ...draft };
    try {
      for (const brand of sourceBrands) {
        if (!draft[brand.id] || !Object.keys(draft[brand.id]).length) continue;
        const { values, invalid } = valuesOf(brand.id);
        if (invalid) { failed.push(`${brand.name} (${invalid.label} กรอกไม่ถูก)`); continue; }
        const hasAny = Object.values(values).some((value) => value != null);
        try {
          if (hasAny) await apiClient.ads.saveGoalOverride({ brandId: brand.id, month, values });
          else await apiClient.ads.clearGoalOverride(brand.id, month);
          delete remaining[brand.id];
        } catch (error) { failed.push(`${brand.name} (${adsErrorText(error, "บันทึกไม่สำเร็จ")})`); }
      }
      // Refresh successful brands, keeping only the unsaved inputs for correction or retry.
      setDraft(remaining);
      setSaveResult(failed.length ? "failed" : "saved");
      await load(month);
      toast?.(failed.length ? `บันทึกไม่ครบ — ${failed.join(" · ")}` : `บันทึกเป้าเดือน ${monthLabel(month)} แล้ว`, failed.length ? "bad" : "ok");
    } finally {
      setSaving(false);
    }
  };

  /** คัดลอกจากเดือนก่อน — เติมเฉพาะช่องที่เดือนนี้ยังว่าง ไม่ทับของที่ตั้งไว้แล้ว */
  const copyPrev = async () => {
    if (!canEdit) return;
    const request = latestLoad.current;
    const prev = shiftMonth(month, -1);
    try {
      const [goals, overrides] = await Promise.all([
        apiClient.ads.salesGoals(prev),
        apiClient.ads.goalOverrides({ months: [prev] }),
      ]);
      if (request !== latestLoad.current) return;
      const prevMerged = mergeGoals(goals ?? [], overrides ?? []);
      const next = { ...draft };
      let filled = 0;
      for (const brand of sourceBrands) {
        const from = goalRowFor(prevMerged, brand.id, prev);
        const now = rowOf(brand.id);
        if (!from) continue;
        for (const field of GOAL_EDIT_FIELDS) {
          const already = draft[brand.id]?.[field.key] ?? textOf(now?.[field.key], field.unit);
          if (already !== "" || from[field.key] == null) continue;
          next[brand.id] = { ...next[brand.id], [field.key]: textOf(from[field.key], field.unit) };
          filled += 1;
        }
      }
      if (filled) setSaveResult(null);
      setDraft(next);
      toast?.(filled ? `เติมจากเดือน ${monthLabel(prev)} ให้ ${filled} ช่อง — ตรวจแล้วกดบันทึก` : `เดือน ${monthLabel(prev)} ไม่มีช่องที่เติมให้ได้`, filled ? "ok" : "warn");
    } catch (error) {
      toast?.(adsErrorText(error, "อ่านเป้าเดือนก่อนไม่สำเร็จ"), "bad");
    }
  };

  /* เดือนที่เลือกได้ — ล่วงหน้า 6 เดือน (ตั้งเป้าล่วงหน้าได้) ถึงย้อนหลัง 8 เดือน
     เดือนข้างหน้าติดป้ายไว้ ไม่งั้นเผลอตั้งเป้าผิดเดือนแล้วไม่รู้ตัว */
  const monthOptions = useMemo(() => {
    const now = monthStart(new Date());
    const offsets = [];
    for (let by = 6; by >= -8; by -= 1) offsets.push(by);
    return offsets.map((by) => {
      const value = shiftMonth(now, by);
      return [value, by > 0 ? `${monthLabel(value)} · ล่วงหน้า` : monthLabel(value)];
    });
  }, []);

  /* ต่อแบรนด์: มาจากไหน · แก้เองกี่ช่อง · ว่างกี่ช่อง — อยู่บนหัวคอลัมน์ของแบรนด์นั้น
     (เดิมเป็นย่อหน้าสีเหลือง 3 บรรทัดไล่ชื่อช่อง "เป้ายอดลูกค้าใหม่ (JUNTAKARN) · …" ทั้งที่ช่องว่างเห็นในตารางอยู่แล้ว) */
  const columns = useMemo(() => sourceBrands.map((brand) => {
    const row = rowOf(brand.id);
    const manual = Object.values(row?.sources ?? {}).filter((from) => from === "manual").length;
    return { brand, row, missing: missingGoalFields(row).length, manual, source: row?.goal_source ? SOURCE_TEXT[row.goal_source] ?? row.goal_source : null };
  }), [sourceBrands, rowOf]);
  const emptyCount = columns.reduce((sum, col) => sum + col.missing, 0);
  const editedCount = Object.values(draft).reduce((sum, brand) => sum + Object.keys(brand ?? {}).length, 0);
  const updatedText = (value) => new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

  const actions = <>
        {canEdit
          ? <SaveButton className="acc-save" onClick={save} dirty={dirty} saved={saveResult === "saved"}
              failed={saveResult === "failed" && !anyInvalid} busy={saving} disabled={anyInvalid || state.status !== "ready"}
              title={anyInvalid ? "มีช่องที่กรอกไม่ถูก" : !dirty ? "ยังไม่มีอะไรเปลี่ยน" : undefined}>
              {dirty ? "บันทึกเป้าเดือนนี้ · " + editedCount + " ช่อง" : "บันทึก"}
            </SaveButton>
          : <span className="gs-readonly">{isLead ? "อ่านอย่างเดียวชั่วคราว" : "เฉพาะหัวหน้าทีมแก้เป้าได้"}</span>}
  </>;

  if (state.status === "error") {
    return <section className="gs" aria-label="ตั้งค่าเป้า">
      <p className="gs-error" role="alert"><CircleAlert size={15} aria-hidden="true" /> โหลดเป้าไม่สำเร็จ — {adsErrorText(state.error, "ลองใหม่อีกครั้ง")}
        <button type="button" onClick={() => load(month)}>ลองใหม่</button></p>
    </section>;
  }

  return <section className="gs" aria-label="ตั้งค่าเป้า">
    {actionsSlot && createPortal(actions, actionsSlot)}
    <header className="gs-bar">
      <Dropdown label="เดือน" ariaLabel="เดือนของเป้า" options={monthOptions} value={month} onChange={setMonth} disabled={saving} active />
      {canEdit && <Button size="compact" onClick={copyPrev} disabled={saving || state.status !== "ready"}><CopyPlus size={14} aria-hidden="true" /> คัดลอกจากเดือนก่อน</Button>}
      {!actionsSlot && <span className="gs-bar-end">{actions}</span>}
    </header>

    {state.overrideError && <p className="gs-alert" role="alert">
      <CircleAlert size={15} aria-hidden="true" /> ยังแก้เป้าเองไม่ได้ — {adsErrorText(state.overrideError, "โหลดค่าที่แก้เองไม่สำเร็จ")} · ตอนนี้แสดงเฉพาะเป้าที่ดึงมา
    </p>}
    {state.status === "loading"
      ? <p className="gs-loading" role="status"><LoaderCircle size={14} className="spin" aria-hidden="true" /> กำลังโหลดเป้าเดือน {monthLabel(month)}…</p>
      : <>
        {/* ตารางเดียว: แถว = เป้า · คอลัมน์ = แบรนด์ — เทียบแบรนด์กันได้ในแถวเดียว ช่องว่างเห็นเป็นรูในตาราง
            (เดิมการ์ดแบรนด์ละใบ 4 ใบไล่ลงยาว 1,800px อ่านเทียบกันไม่ได้) */}
        <GoalColumns count={columns.length}>
          <table className="gs-table">
            <caption><span>เป้าเดือน {monthLabel(month)}{emptyCount ? <span className="gs-cap-gap"> · ว่าง {emptyCount} ช่อง</span> : " · ครบทุกช่อง"}</span></caption>
            <colgroup><col className="gs-col-label" />{columns.map(({ brand }) => <col key={brand.id} />)}</colgroup>
            <thead><tr>
              <td />
              {columns.map(({ brand, row, missing, manual, source }) => <th key={brand.id} scope="col" title={row?.updated_at ? `แก้ล่าสุด ${updatedText(row.updated_at)}` : undefined}>
                <span className="gs-col-brand"><span aria-hidden="true"><BrandMark brand={brand} size={22} /></span>{brand.name}</span>
                <span className="gs-col-meta">
                  {source ? <span>{source}</span> : <span className="gs-warn">ยังไม่ตั้งเป้า</span>}
                  {manual > 0 && row?.goal_source !== "manual" && <span>แก้เอง {manual} ช่อง</span>}
                  {source && missing > 0 && <span className="gs-warn">ว่าง {missing} ช่อง</span>}
                </span>
              </th>)}
            </tr></thead>
            {GOAL_FIELD_GROUPS.map((group) => <tbody key={group.key}>
              <tr className="gs-group"><th scope="colgroup" colSpan={columns.length + 1}><span>{group.label}</span></th></tr>
              {group.fields.map((key) => {
                const field = FIELD_BY_KEY[key];
                return <tr key={key}>
                  <th scope="row" title={field.hint}>{field.label}{UNIT_TEXT[field.unit] && <small> {UNIT_TEXT[field.unit]}</small>}</th>
                  {columns.map(({ brand, row }) => {
                    const manual = row?.sources?.[key] === "manual";
                    const synced = row?.synced?.[key] ?? null;
                    const bad = fieldError(brand.id, field);
                    const edited = draft[brand.id]?.[key] !== undefined;
                    const from = SOURCE_SHORT[row?.goal_source] ?? "ระบบขาย";
                    /* ใต้ช่องเขียนเฉพาะตอนไม่ปกติ: พิมพ์ผิด · หรือแก้เองทับค่าที่ดึงมา (บอกค่าต้นทาง + ปุ่มกลับไปใช้) */
                    const note = bad ? "bad" : manual && synced != null && !edited ? "manual" : null;
                    const noteId = note ? `gs-${brand.id}-${key}` : undefined;
                    return <td key={brand.id} className={`${manual ? "is-manual" : ""}${edited ? " is-edited" : ""}${bad ? " is-bad" : ""}`.trim() || undefined}>
                      <input type="text" inputMode="decimal" autoComplete="off" disabled={!canEdit || saving}
                        aria-label={`${field.label} · ${brand.name}`} aria-invalid={bad || undefined} aria-describedby={noteId}
                        value={valueText(brand.id, field)} placeholder="—"
                        onChange={(event) => setValue(brand.id, key, event.target.value)} />
                      {note && <span className="gs-under" id={noteId}>
                        {note === "bad"
                          ? <span className="gs-bad">ใส่เป็นตัวเลข {EXAMPLE[field.unit]}</span>
                          : <><span>{from} {displayOf(synced, field.unit)}</span>
                            {canEdit && <button type="button" onClick={() => setValue(brand.id, key, textOf(synced, field.unit))}>ใช้ค่า{from}</button>}</>}
                      </span>}
                    </td>;
                  })}
                </tr>;
              })}
            </tbody>)}
          </table>
        </GoalColumns>

        <p className="gs-foot">ล้างช่องให้ว่าง = กลับไปใช้ค่าที่ดึงมา
          {waitingBrands.length > 0 && <> · {waitingBrands.map((brand) => brand.name).join(" · ")}: ยังไม่มีแหล่งยอดขาย จึงยังไม่มีเป้าให้ตั้ง</>}</p>
      </>}
  </section>;
}
