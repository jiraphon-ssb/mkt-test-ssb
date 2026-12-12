import { useState } from "react";
import { Check, ChevronRight, ListFilter, Pin, SlidersHorizontal, X } from "lucide-react";
import { Dropdown } from "../ui/Dropdown.jsx";
import { explorerSettings } from "./campaignSettingsModel.js";
import { nodeWord, statusText } from "./campaignExplorer.js";
import { changeText, isAsset, LEVELS, metricLabels, METRICS, metricText, pctChange, resultName, signedPct } from "./campaignInsights.js";
import { Empty } from "./CampaignAnalysis.jsx";
import { WorkDialog } from "./CampaignControls.jsx";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";

function ComparePicker({ inventory, route, update, close }) {
  const [kind, setKind] = useState(route.kind ?? "campaign");
  const [ids, set] = useState(route.ids ?? []);
  const [q, search] = useState("");
  const [platform, choose] = useState("all");
  const all = [...inventory.index.values()].filter((n) => n.kind === kind);
  const platforms = [...new Set(all.map((n) => n.platform))];
  const items = all.filter((n) =>
    (platform === "all" || n.platform === platform) &&
    [n.campaign.name, n.parent?.name, n.brand, n.externalId, n.name].join(" ").toLowerCase().includes(q.trim().toLowerCase())
  );
  const selected = ids.filter((id) => all.some((n) => n.id === id));
  const toggle = (id) => set(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <WorkDialog
      title="เลือกรายการเปรียบเทียบ"
      subtitle="เลือกระดับเดียวกัน 2–4 รายการ · รายการแรกเป็นฐาน"
      onClose={close}
      footer={
        <>
          <span>{selected.length} / 4</span>
          <span className="cw-fill" />
          <button className="cw-btn" onClick={close}>ยกเลิก</button>
          <button
            className="cw-btn primary"
            disabled={selected.length < 2 || selected.length > 4}
            onClick={() => {
              update({ kind, ids: selected });
              close();
            }}
          >
            <Check size={15} />เปรียบเทียบ
          </button>
        </>
      }
    >
      <div className="cw-row">
        <Dropdown
          ariaLabel="ระดับที่เปรียบเทียบ"
          options={Object.entries(LEVELS)}
          value={kind}
          onChange={(k) => {
            setKind(k);
            set([]);
            choose("all");
          }}
        />
        <Dropdown
          ariaLabel="กรองช่องทาง"
          options={[["all", "ทุกช่องทาง"], ...platforms.map((p) => [p, p])]}
          value={platform}
          onChange={choose}
        />
        <input
          className="cw-input"
          type="search"
          placeholder="ค้นหาชื่อหรือ ID"
          aria-label="ค้นหารายการเปรียบเทียบ"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      <div className="cw-row cw-picked">
        {selected.map((id) => (
          <button
            className="cw-btn"
            key={id}
            onClick={() => toggle(id)}
          >
            {inventory.index.get(id).name}
            <X size={13} />
          </button>
        ))}
      </div>
      <div className="cw-options">
        {items.map((n) => (
          <label key={n.id}>
            <input
              type="checkbox"
              checked={selected.includes(n.id)}
              disabled={!selected.includes(n.id) && selected.length >= 4}
              onChange={() => toggle(n.id)}
            />
            <PlatformIcon channel={n.platform} size={16} />
            <span>
              {n.name}
              <small>{[n.brand, n.platform, n.parent?.name, n.externalId].filter(Boolean).join(" · ")}</small>
            </span>
          </label>
        ))}
        {!items.length && <Empty title="ไม่พบรายการตามตัวกรอง" />}
      </div>
    </WorkDialog>
  );
}

export function CampaignCompare({ inventory, route, update, onOpen, reports, budgetFor, campaignMetaFor, go }) {
  const nodes = (route.ids ?? []).map((id) => inventory.index.get(id)).filter((n) => n && n.kind === route.kind);
  const [picker, pick] = useState(nodes.length < 2);
  const mode = route.mode ?? "summary";
  const settings = nodes.map((n) => explorerSettings(n, budgetFor(n.campaign), campaignMetaFor(n.campaign)));
  const groups = [];
  const add = (title, list, extra = {}) => {
    if (list.length) groups.push({ title, list, ...extra });
  };
  const different = (cells) => new Set(cells.map((c) => c ?? "—")).size > 1;
  const basic = [["สถานะ", nodes.map((n) => statusText(n))], ["ต้นทาง", nodes.map((n) => n.parent?.name ?? n.brand)], [
    "ผลลัพธ์",
    nodes.map(resultName),
  ], ["สกุลเงิน", nodes.map((n) => n.currency)]];
  if (mode === "settings") add("ข้อมูลทั่วไป", basic.filter(([, cells]) => !route.only || different(cells)));
  const noun = new Set(nodes.map(resultName)).size === 1 ? resultName(nodes[0]) : "ผลลัพธ์";
  if (mode !== "settings") {
    const useAll = nodes.some((n) => ["Google Ads", "ChatGPT Ads"].includes(n.platform));
    const common = useAll ? ["ctr", "cpc"] : ["linkCtr", "linkCpc"];
    /* ภาพรวมตามแบบ: ต้นทุนต่อผลลัพธ์เป็นตัวเลขหลัก แล้วตามด้วยผลลัพธ์ ใช้ไป CTR */
    const rows = (mode === "summary" ? ["cpl", "leads", "spend", common[0]] : METRICS).map((k) => {
      const values = nodes.map((n) => isAsset(n) ? null : reports.get(n.id)?.[k]);
      const cells = values.map((v, i) => metricText(k, v, nodes[i].currency));
      const differences = values.map((v, i) => {
        if (
          !i || v == null || values[0] == null ||
          ["leads", "cpl"].includes(k) &&
            (resultName(nodes[0]) !== resultName(nodes[i]) || reports.get(nodes[0].id)?.event !== reports.get(nodes[i].id)?.event)
        ) return null;
        if (["spend", "cpl", "linkCpc", "cpc"].includes(k) && nodes[0].currency !== nodes[i].currency) return null;
        return pctChange(v, values[0]);
      });
      const sameUnit = differences.map((p, i) => i > 0 && p != null);
      const gaps = values.map((v, i) => sameUnit[i] ? changeText(k, v - values[0], nodes[i].currency) : null);
      return [metricLabels(noun)[k], cells, differences, {
        hero: mode === "summary" && k === "cpl",
        sub: mode === "summary" && k === "cpl" ? "ใช้ไป ÷ " + noun : "",
        gaps,
        lower: ["cpl", "cpc", "linkCpc"].includes(k),
      }];
    });
    add("ผลงาน", rows.filter(([, cells]) => !route.only || different(cells)), { bare: mode === "summary" });
  }
  if (mode !== "results") {
    const text = (v) => typeof v === "object" && v ? v.text : v;
    const names = [...new Set(settings.flatMap((s) => s.groups.map((g) => g.title)))];
    const marks = (cells) => ({ marks: cells.map((c, i) => i > 0 && (c ?? "—") !== (cells[0] ?? "—")) });
    const every = [];
    for (const name of names) {
      const maps = settings.map((s) => new Map(s.groups.find((g) => g.title === name)?.items ?? []));
      const rows = [...new Set(maps.flatMap((m) => [...m.keys()]))].map((key) => {
        const cells = maps.map((map) => text(map.get(key)));
        return [key, cells, null, marks(cells)];
      });
      every.push(...rows);
      if (mode === "settings") add(name, rows.filter(([, cells]) => !route.only || different(cells)));
    }
    if (mode === "summary" && every.length) {
      const diff = every.filter(([, cells]) => different(cells));
      groups.push({
        title: "การตั้งค่า",
        meta: diff.length ? `ต่างกัน ${diff.length} จาก ${every.length} ค่า` : `เหมือนกันทั้ง ${every.length} ค่า`,
        more: () => update({ mode: "settings" }),
        list: diff,
      });
    }
  }
  const parents = new Set(nodes.map((n) => n.parent));
  const shared = parents.size === 1 ? nodes[0]?.parent ?? null : null;
  function base(n) {
    update({ ids: [n.id, ...nodes.filter((v) => v !== n).map((v) => v.id)] });
  }
  return (
    <>
      <div className="cw-between cw-toolbar cw-compare-bar">
        <div className="cw-tabs">
          {Object.entries({ summary: "ภาพรวม", results: "ผลลัพธ์", settings: "การตั้งค่า" }).map(([k, label]) => (
            <button
              key={k}
              aria-pressed={mode === k}
              onClick={() => update({ mode: k })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="cw-row">
          {mode !== "summary" && (
            <label className="cw-check cw-switch">
              <input type="checkbox" checked={!!route.only} onChange={(e) => update({ only: e.target.checked })} />เฉพาะค่าที่ต่าง
            </label>
          )}
          <button className="cw-btn primary" onClick={() => pick(true)}>
            <ListFilter size={15} />เลือกรายการ{nodes.length ? ` (${nodes.length})` : ""}
          </button>
        </div>
      </div>
      {nodes.length < 2
        ? (
          <Empty title="เลือกรายการในระดับเดียวกันอย่างน้อย 2 รายการ">
            <button className="cw-btn" onClick={() => pick(true)}>เปิดรายการ</button>
          </Empty>
        )
        : (
          <>
            <div className="cw-scroll">
              <table className="cw-table cw-matrix" aria-label="เปรียบเทียบรายการ">
                <thead>
                  <tr>
                    <th>
                      {shared
                        ? (
                          <>
                            <small>{nodeWord(shared)}</small>
                            <button className="cw-link" onClick={() => onOpen(shared)}>
                              {shared.name}
                              <ChevronRight size={14} />
                            </button>
                          </>
                        )
                        : <>{nodeWord(nodes[0])} · {nodes.length}</>}
                    </th>
                    {nodes.map((n, i) => (
                      <th key={n.id} className={i === 0 ? "is-base" : ""}>
                        <div className="cw-between">
                          <span>
                            <PlatformIcon channel={n.platform} size={15} /> {n.platform}
                          </span>
                          {i === 0
                            ? (
                              <b className="cw-base">
                                <Pin size={13} aria-hidden="true" />อ้างอิง
                              </b>
                            )
                            : (
                              <button className="cw-link" onClick={() => base(n)}>
                                <Pin size={13} aria-hidden="true" />ใช้เป็นฐาน
                              </button>
                            )}
                        </div>
                        <button className="cw-node-name" onClick={() => onOpen(n)} aria-label={`ดูการตั้งค่า ${n.name}`}>
                          {n.name}
                          <SlidersHorizontal size={13} aria-hidden="true" />
                        </button>
                        <small>
                          <span className={`cx-status${n.status.on ? " is-on" : ""}`}>
                            <i />
                            {statusText(n)}
                          </span>
                          <span>{n.brand}</span>
                        </small>
                        {nodes.length > 2 && (
                          <button
                            className="cw-link cw-remove"
                            aria-label={`นำ ${n.name} ออก`}
                            onClick={() => update({ ids: nodes.filter((x) => x !== n).map((x) => x.id) })}
                          >
                            <X size={13} />นำออก
                          </button>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>{groups.map((group) => <CompareRows key={group.title} group={group} nodes={nodes} />)}</tbody>
              </table>
            </div>
            {!groups.length && <Empty title="ไม่มีค่าที่ต่างกันในข้อมูลที่มี" />}
            <div className="cw-between cw-toolbar cw-compare-foot">
              <small>
                <i className="cw-diff-dot" aria-hidden="true" />ค่าที่ต่างจากรายการอ้างอิง · เปอร์เซ็นต์เทียบเฉพาะหน่วยเดียวกัน · — หมายถึงไม่มีข้อมูล
              </small>
              <button className="cw-link" onClick={() => go("history", { ids: nodes.map((n) => n.id) })}>ดูประวัติรายการที่เลือก</button>
            </div>
          </>
        )}
      {picker && <ComparePicker {...{ inventory, route, update }} close={() => pick(false)} />}
    </>
  );
}
function CompareRows({ group, nodes }) {
  return (
    <>
      <tr className="cw-section" hidden={group.bare}>
        <th colSpan={nodes.length + 1}>
          <span>
            {group.title}
            {group.meta && <small>{group.meta}</small>}
          </span>
          {group.more && (
            <button className="cw-link" aria-label="ดูการตั้งค่าทั้งหมด" onClick={group.more}>
              ดูทั้งหมด<ChevronRight size={14} />
            </button>
          )}
        </th>
      </tr>
      {group.list.map(([name, cells, diffs, extra]) => (
        <tr key={name} className={extra?.hero ? "cw-hero" : ""}>
          <th scope="row">
            {name}
            {extra?.sub && <small>{extra.sub}</small>}
          </th>
          {cells.map((value, i) => {
            const tone = extra?.hero && diffs?.[i] != null && diffs[i] !== 0
              ? (diffs[i] < 0) === !!extra.lower ? " is-better" : " is-worse"
              : "";
            return (
              <td key={nodes[i].id} className={extra?.marks?.[i] ? "cw-diff" : ""}>
                {extra?.marks?.[i] && <i className="cw-diff-dot" aria-label="ต่างจากรายการอ้างอิง" />}
                {value ?? "—"}
                {diffs?.[i] != null && (extra?.hero && extra.gaps?.[i]
                  ? <em className={"cw-gap" + tone}>{extra.gaps[i]} ({signedPct(diffs[i])})</em>
                  : <small>{signedPct(diffs[i])}</small>)}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
