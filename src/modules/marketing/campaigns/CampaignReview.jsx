import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, ChevronRight, History, RotateCcw, SlidersHorizontal, TrendingDown, TrendingUp } from "lucide-react";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import { nodeWord } from "./campaignExplorer.js";
import {
  DAYS,
  dayText,
  DEFAULT_RULES,
  LEVELS,
  metricLabels,
  metricText,
  resultName,
  reviewItems,
  SIGNALS,
  signedPct,
  validRules,
} from "./campaignInsights.js";
import { WorkDialog } from "./CampaignControls.jsx";
import { DayTable, Empty, NodeHead, NodeLinks, PairTable } from "./CampaignAnalysis.jsx";

/* ใช้ไปเปลี่ยนเท่าไร เป็นคำ ไม่ใช่สัญลักษณ์ */
const spendMove = (p) => p == null ? "ยังเทียบไม่ได้" : p === 0 ? "คงเดิม" : (p < 0 ? "ลดลง " : "เพิ่มขึ้น ") + signedPct(p).slice(1);
/* การแก้ไขล่าสุดของรายการนี้หรือชั้นที่อยู่เหนือ · บอกว่าเกิดตอนไหนเทียบกับสองช่วง */
function lastChange(events, node, periods) {
  const e = events.find((x) => [node, node.parent, node.campaign].includes(x.node) && x.day <= periods.to);
  if (!e) return null;
  const when = e.day < periods.prevFrom
    ? "ก่อนช่วงที่เทียบ"
    : e.day <= periods.prevTo
    ? "ในช่วงก่อน"
    : e.day < periods.from
    ? "ระหว่างสองช่วง"
    : "ในช่วงล่าสุด";
  const what = e.note ?? e.changes.map((c) => c.label).join(" · ");
  return { e, text: [dayText(e.day), (e.node === node ? "" : nodeWord(e.node) + " · ") + what, when].join(" · ") };
}

function Rules({ rules, pairs, onSave, close }) {
  const [draft, set] = useState(rules);
  const valid = validRules(draft);
  const update = (key, value) => set({ ...draft, [key]: value });
  return (
    <WorkDialog
      title="ตั้งเกณฑ์การตรวจ"
      subtitle="แสดงรายการที่เข้าเกณฑ์อย่างน้อย 1 ข้อ นับแต่ละรายการครั้งเดียว"
      onClose={close}
      footer={
        <>
          <button className="cw-link" onClick={() => set(DEFAULT_RULES)}>คืนค่าเริ่มต้น</button>
          <span className="cw-fill" />
          <button className="cw-btn" onClick={close}>ยกเลิก</button>
          <button
            className="cw-btn primary"
            disabled={!valid}
            onClick={() => onSave(draft)}
          >
            ใช้เกณฑ์
          </button>
        </>
      }
    >
      {Object.entries({ ...SIGNALS, min: "ผลลัพธ์ขั้นต่ำในช่วงก่อน" }).map(([k, name]) => (
        <div className="cw-between cw-rule" key={k}>
          <label className="cw-check">
            {k !== "min" && (
              <input
                type="checkbox"
                checked={draft[k] !== 0}
                onChange={(e) => update(k, e.target.checked ? DEFAULT_RULES[k] : 0)}
              />
            )}
            <span>
              {name}
              <small>
                {k === "linkCpc"
                  ? "ช่วงก่อนมีอย่างน้อย 30 คลิกลิงก์"
                  : k === "min"
                  ? "ใช้กับต้นทุนต่อผลลัพธ์และจำนวนผลลัพธ์"
                  : "เทียบกับช่วงก่อนหน้าที่ยาวเท่ากัน"}
              </small>
            </span>
          </label>
          <span className="cw-row">
            ≥<input
              type="number"
              aria-label={name}
              min={1}
              max={k === "min" || k === "leads" ? 100 : 500}
              step="1"
              disabled={draft[k] === 0}
              value={draft[k] === 0 ? DEFAULT_RULES[k] : draft[k] ?? ""}
              onChange={(e) => update(k, e.target.value === "" ? null : e.target.valueAsNumber || null)}
            />
            {k === "min" ? "ครั้ง" : "%"}
          </span>
        </div>
      ))}
      {valid
        ? <p className="cw-callout" aria-live="polite">เข้าเกณฑ์ {reviewItems(pairs, draft).length} รายการในขอบเขตนี้</p>
        : <p role="alert">เปิดอย่างน้อย 1 เกณฑ์ และระบุจำนวนเต็มบวกไม่เกิน 100 สำหรับผลลัพธ์ หรือ 500 สำหรับต้นทุน</p>}
      <small>ใช้คัดรายการในหน้านี้เท่านั้น ไม่มีการปรับงบหรือหยุดโฆษณา</small>
    </WorkDialog>
  );
}

export function CampaignReview({ pairs, periods, route, update, go, onOpen, seen, setSeen, rules, saveRules, events = [], slots = {} }) {
  const [editing, edit] = useState(false);
  const [undo, remember] = useState(null);
  const scope = useMemo(() => [...pairs.values()].filter((x) => !route.level || x.node.kind === route.level), [pairs, route.level]);
  const reason = rules[route.reason] ? route.reason : "all";
  const items = reviewItems(scope, rules, seen, reason);
  const waiting = items.filter((x) => !x.done), done = items.filter((x) => x.done);
  const list = route.done ? done : waiting;
  const row = list.find((x) => x.node.id === route.item) ?? list[0];
  const i = list.indexOf(row);
  const labels = metricLabels(resultName(row?.node));
  const clusters = new Map();
  for (const r of list) {
    const key = r.node.c;
    if (!clusters.has(key)) clusters.set(key, []);
    clusters.get(key).push(r);
  }
  function choose(next) {
    update({ item: next.node.id, detail: true });
  }
  function mark() {
    const id = row.node.id, before = seen[id] ?? [];
    const next = row.done ? before.filter((k) => !row.hits.includes(k)) : [...new Set([...before, ...row.hits])];
    setSeen({ ...seen, [id]: next });
    remember({ id, value: before, done: row.done, name: row.node.name, day: periods.from });
    const sibling = list[i + 1] ?? list[i - 1];
    update({ item: sibling?.node.id, detail: !!sibling });
  }
  const tabs = (
    <div className="cw-tabs">
      {[false, true].map((flag) => (
        <button
          key={String(flag)}
          aria-pressed={!!route.done === flag}
          onClick={() => update({ done: flag, detail: false, item: "" })}
        >
          {flag ? "ตรวจแล้ว" : "รอตรวจ"} <b>{(flag ? done : waiting).length}</b>
        </button>
      ))}
    </div>
  );
  const change = row && lastChange(events, row.node, periods);
  const filters = (
    <>
      <Dropdown
        ariaLabel="ระดับที่ตรวจ"
        value={route.level || "all"}
        options={[["all", "ทุกระดับ"], ...Object.entries(LEVELS)]}
        onChange={(v) => update({ level: v === "all" ? "" : v, detail: false })}
      />
      <Dropdown
        ariaLabel="กรองตามเกณฑ์"
        options={[["all", "ทุกเกณฑ์"], ...Object.entries(SIGNALS).filter(([k]) => rules[k])]}
        value={reason}
        onChange={(v) => update({ reason: v, detail: false })}
      />
    </>
  );
  const head = (
    <>
      <button className="cw-btn" onClick={() => edit(true)}>
        <SlidersHorizontal size={14} aria-hidden="true" />ตั้งเกณฑ์
      </button>
      <Dropdown
        ariaLabel="จำนวนวันต่อช่วง"
        value={periods.days}
        options={DAYS.map((n) => [n, n + " วันเต็ม"])}
        align="end"
        onChange={(days) => update({ days, detail: false, done: false, mode: "tree" })}
      />
    </>
  );
  return (
    <>
      {slots.head && createPortal(head, slots.head)}
      {slots.filters && createPortal(filters, slots.filters)}
      {undo && undo.day === periods.from && (
        <div className="cw-feedback" role="status">
          {undo.name} · {undo.done ? "ย้ายไปรอตรวจแล้ว" : "ตรวจแล้ว"}
          <button
            className="cw-link"
            onClick={() => {
              setSeen({ ...seen, [undo.id]: undo.value });
              update({ done: undo.done, item: undo.id, detail: true });
              remember(null);
            }}
          >
            <RotateCcw size={14} />ย้อนกลับ
          </button>
        </div>
      )}
      {!row
        ? (
          <>
            {tabs}
            <Empty
              title={route.done
                ? "ยังไม่มีรายการที่ตรวจแล้ว"
                : done.length
                ? "ตรวจครบ " + done.length + " รายการแล้ว"
                : "ไม่พบรายการที่เข้าเกณฑ์ในช่วงนี้"}
            >
              <p>ใช้เฉพาะรายการที่เปิดอยู่และมีตัวเลขพอสำหรับเปรียบเทียบ</p>
              <button className="cw-link" onClick={() => edit(true)}>ปรับเกณฑ์</button>
            </Empty>
          </>
        )
        : (
          <div className={`cw-split ${route.detail ? "is-reading" : ""}`}>
            <aside>
              {tabs}
              <div className="cw-feed">
                {[...clusters].map(([key, group]) => (
                  <section key={key}>
                    <h3>
                      <PlatformIcon channel={group[0].node.platform} size={16} />
                      {group[0].node.campaign.name}
                      <small>{group.length}</small>
                    </h3>
                    {group.map((r) => (
                      <button
                        key={r.node.id}
                        className="cw-entry"
                        aria-pressed={r === row}
                        onClick={() => choose(r)}
                      >
                        <span>
                          {r.node.kind === "campaign" ? "ทั้งแคมเปญ" : r.node.name}
                          <small>
                            {nodeWord(r.node)} · {metricLabels(resultName(r.node))[r.lead]}
                            {r.hits.length > 1 ? " +" + (r.hits.length - 1) + " ข้อ" : ""}
                          </small>
                        </span>
                        <b>{signedPct(r.pct[r.lead])}</b>
                      </button>
                    ))}
                  </section>
                ))}
              </div>
            </aside>
            <article>
              <NodeHead node={row.node} onOpen={onOpen} back={() => update({ detail: false })} />
              <div className="cw-callout cw-review-callout">
                <span className="cw-signal" aria-hidden="true">
                  {row.lead === "leads" ? <TrendingDown size={17} /> : <TrendingUp size={17} />}
                </span>
                <div>
                  <strong>{labels[row.lead]}{row.lead === "leads" ? "ลดลง" : "สูงขึ้น"} {signedPct(row.pct[row.lead]).slice(1)}</strong>
                  <small>
                    {resultName(row.node)} {metricText("leads", row.before.leads)} → {metricText("leads", row.now.leads)} · ใช้ไป
                    {spendMove(row.pct.spend)}
                  </small>
                </div>
                <button className="cw-link" onClick={() => edit(true)}>
                  เข้าเกณฑ์ {row.hits.length} ข้อ<ChevronRight size={13} />
                </button>
              </div>
              <PairTable
                pair={row}
                periods={periods}
                highlight={row.hits}
                mark="เข้าเกณฑ์"
                tone
                subtitles={["ช่วงก่อน", "ล่าสุด"]}
                diffTitle="เปลี่ยนแปลง"
              />
              <DayTable key={row.node.id} node={row.node} periods={periods} />
              {change && (
                <button className="cw-link cw-last-change" onClick={() => go("history", { item: row.node.id, event: change.e.id })}>
                  <History size={15} aria-hidden="true" />
                  <span>
                    ประวัติการแก้ไข <small>{change.text}</small>
                  </span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              )}
              <NodeLinks node={row.node} go={go} page="review" />
              <div className="cw-between cw-toolbar">
                <div className="cw-row">
                  <button className="cw-icon" disabled={i === 0} onClick={() => choose(list[i - 1])} aria-label="รายการก่อนหน้า">
                    <ChevronLeft size={16} />
                  </button>
                  {i + 1} / {list.length}
                  <button
                    className="cw-icon"
                    disabled={i === list.length - 1}
                    onClick={() => choose(list[i + 1])}
                    aria-label="รายการถัดไป"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
                <button className="cw-btn primary" onClick={mark}>
                  <Check size={16} />
                  {row.done ? "ย้ายกลับไปรอตรวจ" : list.length > 1 ? "ตรวจแล้ว ดูรายการถัดไป" : "ตรวจแล้ว"}
                </button>
              </div>
            </article>
          </div>
        )}
      <p className="cw-caption">นับแยกตามระดับ · สถานะตรวจจำในเบราว์เซอร์นี้ตามช่วงวันและเกณฑ์ ไม่มีผลกับโฆษณา</p>
      {editing && (
        <Rules
          rules={rules}
          pairs={scope}
          close={() => edit(false)}
          onSave={(v) => {
            saveRules(v);
            remember(null);
            update({ reason: "all", done: false, detail: false });
            edit(false);
          }}
        />
      )}
    </>
  );
}
