import { useState } from "react";
import { Bookmark, BookmarkPlus, Check, ChevronDown, Copy, Pencil, Pin, Trash2 } from "lucide-react";
import { WorkDialog } from "./CampaignControls.jsx";
import { cleanView, PAGES } from "./campaignPreferences.js";

const sameName = (a, b) => a.normalize().trim().toLowerCase() === b.normalize().trim().toLowerCase();
export function CampaignViews({ book, patch, current, onLoad, active, setActive, children, todayBudget }) {
  const [draft, set] = useState(null);
  const [undo, backup] = useState(null);
  const saved = book.saved;
  const selected = saved.find((r) => r.id === active);
  const dirty = selected && JSON.stringify(selected.view) !== JSON.stringify(cleanView(current));
  const pins = saved.filter((r) => r.pinned).slice(0, 3);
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
  const duplicate = draft?.name && saved.some((r) => (r.id !== draft.id || draft.mode === "copy") && sameName(r.name, draft.name));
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
      <nav className="cw-views" aria-label="มุมมองแคมเปญ">
        <button className="cw-view-list" onClick={() => set({ mode: "list" })} aria-label="มุมมองของฉัน">
          <Bookmark size={15} />
          <span>มุมมอง</span>
          {saved.length || ""}
          <ChevronDown size={13} />
        </button>
        {children}
        {pins.map((row) => (
          <button className="cw-pin" key={row.id} aria-pressed={active === row.id} onClick={() => load(row)}>
            <Pin size={13} />
            <span>{row.name}</span>
            {active === row.id && dirty && " •"}
          </button>
        ))}
        <button className="cw-save" onClick={() => edit(null, "new")} aria-label="บันทึกมุมมอง">
          <BookmarkPlus size={16} />
          <span>บันทึกมุมมอง</span>
        </button>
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
          <button aria-label="ปิดข้อความ" className="cw-icon" onClick={() => backup(null)}>×</button>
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
                <button className="cw-btn" onClick={close}>ปิด</button>
                <button className="cw-btn primary" onClick={() => edit(null, "new")}>บันทึกมุมมองปัจจุบัน</button>
              </>
            }
          >
            <button
              className="cw-btn"
              onClick={() => {
                close();
                todayBudget();
              }}
            >
              ดูงบวันนี้
            </button>
            {!saved.length && <p>ยังไม่มีมุมมองที่บันทึกไว้ เลือกคอลัมน์และตัวกรองที่ใช้บ่อยแล้วกดบันทึก</p>}
            {[...saved].sort((a, b) => Number(b.pinned) - Number(a.pinned)).map((row) => (
              <div className="cw-saved" key={row.id}>
                <button className="cw-load" onClick={() => load(row)}>
                  {row.name}
                  {active === row.id && <Check size={14} />}
                  <small>
                    {PAGES[row.view.route.page]} · {row.view.filters.channel === "all" ? "ทุกช่องทาง" : row.view.filters.channel}
                  </small>
                </button>
                <button
                  className="cw-icon"
                  aria-pressed={row.pinned}
                  aria-label={`ปักหมุด ${row.name}`}
                  onClick={() => patch({ saved: [{ ...row, pinned: !row.pinned }, ...saved.filter((x) => x.id !== row.id)] })}
                >
                  <Pin size={15} />
                </button>
                <button className="cw-icon" aria-label={`แก้ชื่อ ${row.name}`} onClick={() => edit(row, "rename")}>
                  <Pencil size={15} />
                </button>
                <button className="cw-icon" aria-label={`ทำสำเนา ${row.name}`} onClick={() => edit(row, "copy")}>
                  <Copy size={15} />
                </button>
                <button
                  className="cw-icon"
                  aria-label={`ลบ ${row.name}`}
                  onClick={() => {
                    backup(row);
                    patch({ saved: saved.filter((x) => x.id !== row.id) });
                    if (row.id === active) setActive("");
                    close();
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </WorkDialog>
        )
        : draft && (
          <WorkDialog
            title={draft.mode === "rename" ? "แก้ไขชื่อมุมมอง" : "บันทึกมุมมอง"}
            subtitle="เก็บตัวกรอง ลำดับคอลัมน์ และรายการที่เลือกไว้ในเครื่องนี้"
            onClose={close}
            footer={
              <>
                <button className="cw-btn" onClick={close}>ยกเลิก</button>
                <button className="cw-btn primary" disabled={!draft.name.trim() || duplicate} onClick={commit}>บันทึก</button>
              </>
            }
          >
            {selected && ["new", "update"].includes(draft.mode) && (
              <div className="cw-segment">
                <button aria-pressed={draft.mode === "new"} onClick={() => edit(null, "new")}>สร้างใหม่</button>
                <button aria-pressed={draft.mode === "update"} onClick={() => edit(selected, "update")}>อัปเดต {selected.name}</button>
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
              {PAGES[draft.view.route.page]} · {draft.view.filters.channel === "all" ? "ทุกช่องทาง" : draft.view.filters.channel}
              <small>
                {["review", "breakdown"].includes(draft.view.route.page)
                  ? (draft.view.route.days || 3) + " วันเต็มล่าสุด"
                  : draft.view.filters.period === "custom"
                  ? draft.view.filters.from + " – " + draft.view.filters.to
                  : "เลื่อนวันที่ตามช่วงที่เลือก"} · {1 + (draft.view.keys?.length ?? 0)} คอลัมน์
              </small>
            </div>
            <label className="cw-check">
              <input type="checkbox" checked={draft.pinned} onChange={(e) => set({ ...draft, pinned: e.target.checked })} />ปักหมุดทางลัด
            </label>
          </WorkDialog>
        )}
    </>
  );
}
