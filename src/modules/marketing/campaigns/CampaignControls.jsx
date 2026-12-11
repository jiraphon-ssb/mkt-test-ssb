import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Columns3, X } from "lucide-react";
import { useDialogFocus } from "../ui/useDialogFocus.js";
import { columnGroups, columnKeys, columnLabels, presetNames } from "./campaignColumns.js";

export function WorkDialog({ title, subtitle, onClose, children, footer }) {
  const root = useRef(null);
  useDialogFocus(true, root, onClose);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <div
      className="cg-overlay"
      onClick={(e) => {
        if (e.currentTarget === e.target) onClose();
      }}
    >
      <section ref={root} className="cw-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <div>
            <h2>{title}</h2>
            {subtitle && <small>{subtitle}</small>}
          </div>
          <button className="cw-icon" onClick={onClose} aria-label="ปิด">
            <X size={18} />
          </button>
        </header>
        <div className="cw-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </section>
    </div>
  );
}

export function ColumnEditor({ channel, kind, keys, noun, onSave, onClose, showDeltas }) {
  const [deltas, setDeltas] = useState(showDeltas);
  const [draft, set] = useState(keys);
  const [query, search] = useState("");
  const labels = columnLabels(noun);
  const move = (i, step) => {
    const next = [...draft];
    [next[i], next[i + step]] = [next[i + step], next[i]];
    set(next);
  };
  const toggle = (k) => set(draft.includes(k) ? draft.filter((a) => a !== k) : [...draft, k]);
  return (
    <WorkDialog
      title="ปรับคอลัมน์"
      subtitle="จำแยกตามช่องทางและระดับรายการ"
      onClose={onClose}
      footer={
        <>
          <button
            className="cw-link"
            onClick={() => {
              set(columnKeys(channel, kind));
              setDeltas(true);
              search("");
            }}
          >
            คืนค่าเริ่มต้น
          </button>
          <span className="cw-fill" />
          <button className="cw-btn" onClick={onClose}>ยกเลิก</button>
          <button className="cw-btn primary" onClick={() => onSave(draft, deltas)}>
            <Check size={15} />ใช้คอลัมน์
          </button>
        </>
      }
    >
      <label className="cw-check">
        <input type="checkbox" checked={deltas} onChange={(e) => setDeltas(e.target.checked)} />แสดง % เปลี่ยนแปลงใต้ตัวเลข
      </label>
      <div className="cw-presets">
        {Object.entries(presetNames).map(([k, label]) => (
          <button
            key={k}
            className="cw-btn"
            onClick={() => set(columnKeys(channel, kind, null, k))}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="cw-edit">
        <div>
          <input
            className="cw-input"
            placeholder="ค้นหาคอลัมน์"
            aria-label="ค้นหาคอลัมน์"
            type="search"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {Object.entries(columnGroups(channel, kind)).map(([title, list]) => {
            const options = list.filter((k) => labels[k].toLowerCase().includes(query.trim().toLowerCase()));
            return options.length > 0 && (
              <section key={title}>
                <h3>{title}</h3>
                {options.map((k) => (
                  <label key={k}>
                    <input type="checkbox" checked={draft.includes(k)} onChange={() => toggle(k)} />
                    {labels[k]}
                  </label>
                ))}
              </section>
            );
          })}
        </div>
        <div>
          <h3>
            <Columns3 size={15} />แสดง {draft.length + 1} คอลัมน์
          </h3>
          <small>ชื่อรายการตรึงไว้ด้านซ้าย</small>
          {draft.map((k, i) => (
            <div className="cw-order" key={k}>
              <span>{labels[k]}</span>
              <button className="cw-icon" aria-label={`เลื่อน${labels[k]}ขึ้น`} disabled={!i} onClick={() => move(i, -1)}>
                <ArrowUp size={14} />
              </button>
              <button
                className="cw-icon"
                aria-label={`เลื่อน${labels[k]}ลง`}
                disabled={i === draft.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown size={14} />
              </button>
              <button className="cw-icon" aria-label={`ซ่อน${labels[k]}`} onClick={() => toggle(k)}>
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </WorkDialog>
  );
}
