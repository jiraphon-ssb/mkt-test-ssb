import { useState } from "react";
import { ArrowLeftRight, Check, Plus, X } from "lucide-react";
import { Dropdown } from "../ui/Dropdown.jsx";
import { explorerSettings } from "./campaignSettingsModel.js";
import { nodeWord } from "./campaignExplorer.js";
import { isAsset, LEVELS, metricLabels, METRICS, metricText, pctChange, resultName, signedPct } from "./campaignInsights.js";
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
  const add = (title, list) => {
    if (list.length) groups.push({ title, list });
  };
  const different = (cells) => new Set(cells.map((c) => c ?? "—")).size > 1;
  const basic = [["สถานะ", nodes.map((n) => n.status.label)], ["ต้นทาง", nodes.map((n) => n.parent?.name ?? n.brand)], [
    "ผลลัพธ์",
    nodes.map(resultName),
  ], ["สกุลเงิน", nodes.map((n) => n.currency)]];
  if (mode !== "results") add("ข้อมูลทั่วไป", basic.filter(([, cells]) => !route.only || different(cells)));
  const noun = new Set(nodes.map(resultName)).size === 1 ? resultName(nodes[0]) : "ผลลัพธ์";
  if (mode !== "settings") {
    const useAll = nodes.some((n) => ["Google Ads", "ChatGPT Ads"].includes(n.platform));
    const common = useAll ? ["ctr", "cpc"] : ["linkCtr", "linkCpc"];
    const rows = (mode === "summary" ? ["spend", "leads", "cpl", ...common] : METRICS).map((k) => {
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
      return [metricLabels(noun)[k], cells, differences];
    });
    add("ผลงาน", rows.filter(([, cells]) => !route.only || different(cells)));
  }
  if (mode !== "results") {
    const text = (v) => typeof v === "object" && v ? v.text : v;
    const names = [...new Set(settings.flatMap((s) => s.groups.map((g) => g.title)))];
    for (const name of names) {
      const maps = settings.map((s) => new Map(s.groups.find((g) => g.title === name)?.items ?? []));
      const rows = [...new Set(maps.flatMap((m) => [...m.keys()]))].map((key) => [key, maps.map((map) => text(map.get(key)))]);
      add(name, rows.filter(([, cells]) => mode === "summary" ? different(cells) : !route.only || different(cells)));
    }
  }
  function base(n) {
    update({ ids: [n.id, ...nodes.filter((v) => v !== n).map((v) => v.id)] });
  }
  return (
    <>
      <div className="cw-between cw-toolbar">
        <div className="cw-segment">
          {Object.entries({ summary: "ภาพรวม", results: "ผลงาน", settings: "การตั้งค่า" }).map(([k, label]) => (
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
          <label className="cw-check">
            <input type="checkbox" checked={!!route.only} onChange={(e) => update({ only: e.target.checked })} />เฉพาะค่าที่ต่าง
          </label>
          <button className="cw-btn" onClick={() => pick(true)}>
            <Plus size={15} />เลือกรายการ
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
                    <th>{nodeWord(nodes[0])} · {nodes.length}</th>
                    {nodes.map((n, i) => (
                      <th key={n.id}>
                        <div className="cw-between">
                          <span>
                            <PlatformIcon channel={n.platform} size={16} /> {n.platform}
                          </span>
                          {nodes.length > 2 && (
                            <button
                              className="cw-icon"
                              aria-label={`นำ ${n.name} ออก`}
                              onClick={() => update({ ids: nodes.filter((x) => x !== n).map((x) => x.id) })}
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                        <button className="cw-link" onClick={() => onOpen(n)}>{n.name}</button>
                        <small>{n.brand} · {resultName(n)}</small>
                        {i === 0 ? <b>รายการอ้างอิง</b> : (
                          <button className="cw-link" onClick={() => base(n)}>
                            <ArrowLeftRight size={13} />ใช้เป็นฐาน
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
            <div className="cw-between cw-toolbar">
              <small>เปอร์เซ็นต์เทียบกับรายการแรกเฉพาะหน่วยเดียวกัน · — หมายถึงไม่มีข้อมูล</small>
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
      <tr className="cw-section">
        <th colSpan={nodes.length + 1}>{group.title}</th>
      </tr>
      {group.list.map(([name, cells, diffs]) => (
        <tr key={name}>
          <th scope="row">{name}</th>
          {cells.map((value, i) => (
            <td key={nodes[i].id}>{value ?? "—"}{diffs?.[i] != null && <small>{signedPct(diffs[i])}</small>}</td>
          ))}
        </tr>
      ))}
    </>
  );
}
