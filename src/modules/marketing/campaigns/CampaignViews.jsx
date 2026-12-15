import { Button, IconButton } from "../../../foundation/design/controls.jsx";
import { useState } from "react";
import {
  Bookmark,
  Check,
  ChevronDown,
  Columns2,
  Copy,
  History,
  LayoutList,
  ListChecks,
  ListTree,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Trash2,
  Wallet,
} from "lucide-react";
import { WorkDialog } from "./CampaignControls.jsx";
import { cleanView, PAGES } from "./campaignPreferences.js";
import { PERIOD_PRESETS } from "../adsScope.js";

const PINS = 3;
const PAGE_ICON = { table: LayoutList, optimize: ListChecks, breakdown: ListTree, compare: Columns2, history: History };
const periodWord = (f) =>
  f.period === "custom" ? `${f.from} – ${f.to}` : PERIOD_PRESETS.find(([k]) => k === f.period)?.[1] ?? "ช่วงที่เลือกไว้";
/* บรรทัดรองตามแบบ: หน้า · ช่องทาง · ช่วงวัน */
const viewLine = (v) =>
  [
    PAGES[v.route.page],
    v.filters.channel === "all" || !v.filters.channel ? "ทุกช่องทาง" : v.filters.channel,
    periodWord(v.filters),
  ].join(" · ");

const sameName = (a, b) => a.normalize().trim().toLowerCase() === b.normalize().trim().toLowerCase();
export function CampaignViews({ book, patch, current, onLoad, active, setActive, todayBudget, quickBudget, history }) {
  const [draft, set] = useState(null);
  const [undo, backup] = useState(null);
  const saved = book.saved;
  const selected = saved.find((r) => r.id === active);
  const dirty = selected && JSON.stringify(selected.view) !== JSON.stringify(cleanView(current));
  const pins = saved.filter((r) => r.pinned).slice(0, PINS);
  const close = () => set(null);
  const load = (row) => {
    close();
    onLoad(row);
  };
  const edit = (row, mode) =>
    set({
      id: row?.id,
      mode,
      name: mode === "copy" ? row.name + " สำเนา" : row?.name ?? "",
      pinned: row?.pinned ?? true,
      view: mode === "rename" || mode === "copy" ? row.view : current,
    });
  const duplicate = draft?.name &&
    saved.some((r) => (r.id !== draft.id || draft.mode === "copy") && sameName(r.name, draft.name));
  const commit = () => {
    if (!draft.name.trim() || duplicate) return;
    const id = draft.id && draft.mode !== "copy" ? draft.id : crypto.randomUUID();
    const row = { id, name: draft.name.trim(), pinned: draft.pinned, view: cleanView(draft.view) };
    backup(null);
    patch({ saved: [row, ...saved.filter((r) => r.id !== id)] });
    if (draft.mode === "new" || draft.mode === "update") setActive(id);
    close();
  };
  return (
    <>
      <nav className="cd-views" aria-label="เครื่องมือแคมเปญ">
        <Button
          className="cw-btn cw-view-list"
          aria-label="มุมมอง"
          onClick={() => set({ mode: "list" })}
          aria-haspopup="dialog"
        >
          <Bookmark size={15} aria-hidden="true" />
          <span>มุมมอง</span>
          {saved.length > 0 && <b>{saved.length}</b>}
          <ChevronDown size={13} aria-hidden="true" />
        </Button>
        {pins.map((row) => (
          <button
            className="cw-link cw-pin"
            key={row.id}
            aria-pressed={active === row.id}
            onClick={() => load(row)}
          >
            <Pin size={13} aria-hidden="true" />
            <span>{row.name}</span>
            {active === row.id && dirty && " •"}
          </button>
        ))}
      </nav>
      {undo && (
        <div className="cw-feedback" role="status">
          ลบมุมมอง {undo.name} แล้ว<button
            className="cw-link"
            onClick={() => {
              patch({ saved: [undo, ...saved] });
              backup(null);
            }}
          >
            ย้อนกลับ
          </button>
          <IconButton label="ปิดข้อความ" className="cw-icon" onClick={() => backup(null)}>×</IconButton>
        </div>
      )}
      {draft?.mode === "list"
        ? (
          <WorkDialog
            title="มุมมองของฉัน"
            subtitle="บันทึกเฉพาะในเบราว์เซอร์และผู้ใช้นี้"
            onClose={close}
            footer={
              <>
                <small className="cw-views-note">แถบบนแสดงได้ {PINS} มุมมอง</small>
                <span className="cw-fill" />
                <Button variant="primary" className="cw-btn" onClick={() => edit(null, "new")}>
                  <Plus size={15} aria-hidden="true" />บันทึกมุมมองปัจจุบัน
                </Button>
              </>
            }
          >
            <div className="cw-row cd-quick">
              <Button
                className="cw-btn"
                aria-pressed={quickBudget}
                onClick={() => {
                  close();
                  todayBudget();
                }}
              >
                <Wallet size={16} />
                {quickBudget ? "กลับมุมมองเดิม" : "ดูการใช้งบวันนี้"}
              </Button>
              {history && (
                <Button
                  className="cw-btn"
                  onClick={() => {
                    close();
                    history();
                  }}
                >
                  <History size={16} />ประวัติ
                </Button>
              )}
            </div>
            {!saved.length && <p>ยังไม่มีมุมมองที่บันทึกไว้ เลือกคอลัมน์และตัวกรองที่ใช้บ่อยแล้วกดบันทึก</p>}
            {[["ปักหมุด", saved.filter((r) => r.pinned)], ["มุมมองอื่น", saved.filter((r) => !r.pinned)]].map(([title, rows]) =>
              rows.length > 0 && (
                <section className="cw-vgroup" key={title}>
                  <h3 aria-hidden="true">
                    {title}
                    <b>{rows.length}</b>
                  </h3>
                  <ul aria-label={`${title} ${rows.length}`}>
                    {rows.map((row) => (
                      <SavedRow
                        key={row.id}
                        row={row}
                        on={active === row.id}
                        load={() => load(row)}
                        pin={() =>
                          patch({ saved: [{ ...row, pinned: !row.pinned }, ...saved.filter((x) => x.id !== row.id)] })}
                        rename={() => edit(row, "rename")}
                        copy={() => edit(row, "copy")}
                        remove={() => {
                          backup(row);
                          patch({ saved: saved.filter((x) => x.id !== row.id) });
                          if (row.id === active) setActive("");
                          close();
                        }}
                      />
                    ))}
                  </ul>
                </section>
              )
            )}
          </WorkDialog>
        )
        : draft && (
          <WorkDialog
            title={draft.mode === "rename" ? "แก้ไขชื่อมุมมอง" : "บันทึกมุมมอง"}
            subtitle={draft.mode === "rename" ? null : "เก็บตัวกรอง ลำดับคอลัมน์ และรายการที่เลือกในเครื่องนี้"}
            onClose={close}
            footer={
              <>
                <Button className="cw-btn" onClick={close}>ยกเลิก</Button>
                <Button variant="primary" className="cw-btn" disabled={!draft.name.trim() || duplicate} onClick={commit}>บันทึก</Button>
              </>
            }
          >
            {selected && ["new", "update"].includes(draft.mode) && (
              <div className="cw-segment">
                <button aria-pressed={draft.mode === "new"} onClick={() => edit(null, "new")}>สร้างใหม่</button>
                <button aria-pressed={draft.mode === "update"} onClick={() => edit(selected, "update")}>
                  อัปเดต {selected.name}
                </button>
              </div>
            )}
            <label className="cw-field">
              ชื่อมุมมอง<input
                className="cw-input"
                aria-label="ชื่อมุมมอง"
                maxLength={52}
                value={draft.name}
                onChange={(e) => set({ ...draft, name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) commit();
                }}
              />
            </label>
            {duplicate && <p role="alert">มีชื่อมุมมองนี้แล้ว</p>}
            <div className="cw-callout">
              {PAGES[draft.view.route.page]} ·{" "}
              {draft.view.filters.channel === "all" || !draft.view.filters.channel ? "ทุกช่องทาง" : draft.view.filters.channel}
              <small>
                {["review", "breakdown"].includes(draft.view.route.page)
                  ? (draft.view.route.days || 3) + " วันเต็มล่าสุด"
                  : draft.view.filters.period === "custom"
                  ? draft.view.filters.from + " – " + draft.view.filters.to
                  : "เลื่อนวันที่ตามช่วงที่เลือก"} · {1 + (draft.view.keys?.length ?? 0)} คอลัมน์
              </small>
            </div>
            <label className="cw-check">
              <input
                type="checkbox"
                checked={draft.pinned}
                onChange={(e) => set({ ...draft, pinned: e.target.checked })}
              />ปักหมุดทางลัด
            </label>
          </WorkDialog>
        )}
    </>
  );
}
function SavedRow({ row, on, load, pin, rename, copy, remove }) {
  const [open, toggle] = useState(false);
  const Icon = PAGE_ICON[row.view.route.page] ?? LayoutList;
  return (
    <li className={`cw-saved${on ? " is-on" : ""}`}>
      <span className="cw-saved-icon" aria-hidden="true">
        <Icon size={15} />
      </span>
      <button className="cw-load" onClick={load} aria-current={on || undefined}>
        <span>
          {row.name}
          {on && <Check size={14} aria-label="ใช้อยู่" />}
        </span>
        <small>{viewLine(row.view)}</small>
      </button>
      <IconButton className="cw-icon cw-pin-toggle" aria-pressed={row.pinned} label={`ปักหมุด ${row.name}`} onClick={pin}>
        <Pin size={15} />
      </IconButton>
      <IconButton className="cw-icon" label={`จัดการ ${row.name}`} aria-expanded={open} onClick={() => toggle(!open)}>
        <MoreHorizontal size={16} />
      </IconButton>
      {open && (
        <div className="cw-saved-menu" role="group" aria-label={`คำสั่งของ ${row.name}`}>
          <button className="cw-link" aria-label={`แก้ชื่อ ${row.name}`} onClick={rename}>
            <Pencil size={14} aria-hidden="true" />แก้ชื่อ
          </button>
          <button className="cw-link" aria-label={`ทำสำเนา ${row.name}`} onClick={copy}>
            <Copy size={14} aria-hidden="true" />ทำสำเนา
          </button>
          <button className="cw-link cw-danger" aria-label={`ลบ ${row.name}`} onClick={remove}>
            <Trash2 size={14} aria-hidden="true" />ลบ
          </button>
        </div>
      )}
    </li>
  );
}
