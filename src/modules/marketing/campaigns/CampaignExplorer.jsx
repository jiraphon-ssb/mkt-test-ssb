import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChartNoAxesColumn, ChevronDown, ChevronRight, ExternalLink, Eye, Film, Image, Images, Layers, Megaphone, Search, SlidersHorizontal, X } from "lucide-react";
import { CreativeMedia } from "../creatives/CreativeMedia.jsx";
import { creativeFormatOf } from "../creatives/creativeLibrary.js";
import { explorerId, filterInventory, nodeWord, statusText } from "./campaignExplorer.js";
import { explorerSettings } from "./campaignSettingsModel.js";
import { isAsset } from "./campaignInsights.js";
import { NodeLinks, AssetHint } from "./CampaignAnalysis.jsx";
import { CampaignReport } from "./CampaignReport.jsx";

function NodeIcon({ node }) {
  const format = node.kind === "ad" ? creativeFormatOf({ asset: node.asset, creative: node.name }) : null;
  const Icon = node.kind === "campaign" ? Megaphone : node.kind === "adset" ? Layers : format === "video" ? Film : format === "carousel" ? Images : Image;
  return <Icon size={15} aria-hidden="true" />;
}
function Status({ status }) {
  return <span className={`cx-status${status.on === true ? " is-on" : ""}`}><i aria-hidden="true" />{statusText({ status })}</span>;
}
function Branch({ node, selectedId, expanded, filtering, toggle, onSelect }) {
  const open = filtering || expanded.has(node.id);
  return <li>
    <div className={`cx-tree-row${node.id === selectedId ? " is-selected" : ""}`}>
      {node.children.length ? <button type="button" className="cx-disclose" aria-label={`${open ? "ย่อ" : "แสดงรายการใน"} ${node.name}`} aria-expanded={open} disabled={filtering} onClick={() => toggle(node.id)}>
        {open ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
      </button> : <span className="cx-leaf-space" />}
      <button type="button" className="cx-tree-label" aria-label={`ดูการตั้งค่า${nodeWord(node)} ${node.name}`} aria-current={node.id === selectedId ? "page" : undefined} onClick={() => onSelect(node)}>
        <NodeIcon node={node} /><span><b>{node.name}</b>{node.kind === "campaign" && <small>{[node.accountId, node.brand, node.platform].filter(Boolean).join(" · ")}</small>}</span>
        {node.children.length > 0 && <small className="cx-child-count">{node.children.length}</small>}
      </button>
    </div>
    {open && node.children.length > 0 && <ul>{node.children.map((child) => <Branch key={child.id} {...{ node: child, selectedId, expanded, filtering, toggle, onSelect }} />)}</ul>}
  </li>;
}

function SettingValue({ value, onSelect }) {
  if (typeof value === "object") {
    if (value.node) return <button type="button" className="cx-link" onClick={() => onSelect(value.node)}>{value.text}</button>;
    if (value.href) return <a href={value.href} target="_blank" rel="noreferrer">{value.text}<ExternalLink size={12} aria-hidden="true" /></a>;
  }
  return value;
}
/* ช่องที่ยังไม่มีค่ารวมเป็นบรรทัดเดียวท้ายหมวด — ไม่ขึ้น "ยังไม่ได้ดึง" ซ้ำทุกแถวจนเป็นกำแพง */
function Fields({ items, missing, onSelect }) {
  const empty = ([, value]) => value == null || value === "";
  const known = items.filter((item) => !empty(item));
  const absent = items.filter(empty).map(([name]) => name);
  return <>
    {known.length > 0 && <dl>{known.map(([name, value, note]) => <div className="cx-field" key={name}><dt>{name}</dt><dd><SettingValue {...{ value, onSelect }} />{note && <small>{note}</small>}</dd></div>)}</dl>}
    {absent.length > 0 && <p className="cx-missing-line">{missing}: {absent.join(" · ")}</p>}
  </>;
}
function Settings({ node, budget, campaignMeta, onSelect, mediaFailed }) {
  const settings = explorerSettings(node, budget, campaignMeta);
  return <>
    <div className="cx-stamp"><span><Eye size={14} aria-hidden="true" />ข้อมูลที่มีล่าสุด · อ่านอย่างเดียว</span>{settings.stamp && <span>{settings.stamp}</span>}</div>
    {settings.note && <p className="cx-settings-note">{settings.note}</p>}
    {settings.groups.map((g) => <section className="cx-read-group" key={g.title} aria-label={g.title}>
      <h3>{g.title}</h3><div>
        {node.kind === "ad" && g.title === "ชิ้นงาน" && <div className="cx-media"><CreativeMedia row={{ asset: node.asset, creative: node.name }} full />{mediaFailed && <p className="cx-settings-note">โหลดภาพไม่สำเร็จ · ข้อความและตัวเลขยังดูได้</p>}</div>}
        <Fields items={g.items} missing={settings.missing} onSelect={onSelect} />
      </div>
    </section>)}
    {node.children.length > 0 && <section className="cx-children" aria-label="รายการข้างใน"><h3>{nodeWord(node.children[0])}ใน{nodeWord(node)}นี้ · {node.children.length}</h3>
      {node.children.map((child) => <button type="button" className="cx-child" key={child.id} aria-label={`เปิดการตั้งค่า ${child.name}`} onClick={() => onSelect(child)}>
        <span className="cx-child-name"><NodeIcon node={child} /><b>{child.name}</b></span>
        <span className="cx-child-meta">{child.children.length > 0 && <small>{child.children.length} {nodeWord(child.children[0])}</small>}<Status status={child.status} /><ChevronRight size={14} aria-hidden="true" /></span>
      </button>)}
    </section>}
    <details className="cx-reference"><summary>ข้อมูลอ้างอิง · ID และแหล่งข้อมูล</summary><Fields items={settings.reference} missing={settings.missing} onSelect={onSelect} /></details>
  </>;
}

export function CampaignExplorer({ inventory, selected, filters, onSelect, onList, onView, onSearch, onDrill, scopeControls, v, budgetFor, campaignMetaFor, reportControls, pendingReport, mediaFailed, go, showList = false }) {
  const [expanded, setExpanded] = useState(new Set());
  const headRef = useRef(null);
  const didMount = useRef(false);
  const searchRef = useRef(null);
  const filtered = useMemo(() => filterInventory(inventory.roots, filters.q, filters.status), [inventory, filters.q, filters.status]);
  const filtering = Boolean(filters.q.trim() || filters.status !== "all");
  const selectedId = selected?.id;
  useEffect(() => {
    if (!selected) return;
    setExpanded((previous) => {
      const next = new Set(previous);
      for (let n = selected; n; n = n.parent) if (n.children.length) next.add(n.id);
      if (selected.kind === "campaign" && selected.children[0]?.kind === "adset") next.add(selected.children[0].id);
      return next;
    });
    if (didMount.current && filters.c) (showList ? searchRef : headRef).current?.focus({ preventScroll: true });
    didMount.current = true;
  // selected object changes with media/report data; navigation follows only identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, filters.c, showList]);
  const toggle = (id) => setExpanded((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const select = (node) => {
    onSelect(node);
    headRef.current?.closest(".cx-inspector")?.scrollTo?.({ top: 0 });
  };
  const ancestors = [];
  for (let n = selected?.parent; n; n = n.parent) ancestors.unshift(n);
  const showDetail = Boolean(filters.c) && !showList;
  return <div className={`cx-workspace${showDetail ? " has-selection" : ""}`}>
    <aside className="cx-sidebar" aria-label="เลือกรายการ">
      <label className="cx-search"><Search size={15} aria-hidden="true" /><input ref={searchRef} type="search" aria-label="ค้นหาแคมเปญ ชุด หรือแอด" placeholder="ค้นหาชื่อหรือ ID" value={filters.q} onChange={(e) => onSearch(e.target.value)} />
        {filters.q && <button type="button" aria-label="ล้างคำค้น" onClick={() => onSearch("")}><X size={14} aria-hidden="true" /></button>}
      </label>
      {scopeControls}
      <div className="cx-sidebar-line"><span>{filtered.length} แคมเปญ{filtering ? "ที่ตรงตัวกรอง" : ""}</span><button type="button" disabled={filtering} onClick={() => setExpanded(expanded.size ? new Set() : new Set([...inventory.index.values()].filter((n) => n.children.length).map((n) => n.id)))}>{expanded.size ? "ย่อทั้งหมด" : "ขยายทั้งหมด"}</button></div>
      <nav aria-label="แคมเปญ ชุดโฆษณา และแอด">{filtered.length ? <ul className="cx-tree">{filtered.map((node) => <Branch key={node.id} node={node} selectedId={selectedId} expanded={expanded} filtering={filtering} toggle={toggle} onSelect={select} />)}</ul>
        : <div className="cx-empty"><b>ไม่พบรายการที่ตรงตัวกรอง</b><p>ลองค้นด้วยชื่อหรือ ID อื่น หรือเปลี่ยนตัวกรอง</p></div>}</nav>
      <p className="cx-tree-hint">กดชื่อเพื่อดูการตั้งค่า<br />กดลูกศรเพื่อแสดงรายการข้างใน</p>
      <p className="cx-tree-hint">รายการจากข้อมูลที่โหลดไว้{v.dataThrough ? ` · ตัวเลขมีถึง ${v.dataThrough}` : ""}</p>
    </aside>
    <section className="cx-inspector" aria-label="รายละเอียดรายการ">
      <button type="button" className="cx-mobile-back" onClick={onList}><ArrowLeft size={15} aria-hidden="true" />เลือกรายการอื่น</button>
      {selected ? <>
        <nav className="cx-crumbs" aria-label="ต้นทาง">
          <span>{selected.brand}</span>
          {selected.accountId && <span>· บัญชี {selected.accountId}</span>}
          {ancestors.map((n) => <span key={n.id}><ChevronRight size={12} aria-hidden="true" /><button type="button" onClick={() => select(n)}>{n.name}</button></span>)}
        </nav>
        <div className="cx-kind"><span>{nodeWord(selected)}</span><span aria-hidden="true">·</span><Status status={selected.status} /></div>
        <h2 id="cx-entity" ref={headRef} tabIndex={-1}>{selected.name}</h2>
        <div className="cx-view-bar">
          <div className="cx-view-tabs" role="tablist" aria-label="มุมมองรายการ">{[["settings", "การตั้งค่า", SlidersHorizontal], ["results", "ผลลัพธ์", ChartNoAxesColumn]].map(([key, label, Icon]) => <button key={key} type="button" id={`cx-${key}-tab`} role="tab" aria-selected={filters.view === key} aria-controls="cx-panel" onClick={() => onView(key)}><Icon size={15} aria-hidden="true" />{label}</button>)}</div>
          {go && !selected.accountOnly && <NodeLinks node={selected} go={go} page="settings"/>}
          {onDrill && selected.children.length > 0 && <button type="button" className="cx-drill" title="เปิดในตาราง" onClick={() => onDrill(selected)}>{selected.children.length} {nodeWord(selected.children[0])}<ChevronRight size={14} aria-hidden="true" /></button>}
        </div>
        <AssetHint node={selected}/>
        <div id="cx-panel" role="tabpanel" aria-labelledby={`cx-${filters.view}-tab`}>
          {filters.view === "results" && isAsset(selected) ? <button className="cw-link" onClick={()=>select(selected.parent)}>ดูกลุ่มชิ้นงาน {selected.parent.name}</button> : filters.view === "results" ? <CampaignReport node={selected} v={v} controls={reportControls} pending={pendingReport} onSelect={select} />
            : <Settings key={explorerId(selected)} node={selected} budget={budgetFor(selected.campaign)} campaignMeta={campaignMetaFor(selected.campaign)} onSelect={select} mediaFailed={mediaFailed} />}
        </div>
      </> : <div className="cx-empty"><h2>ไม่พบรายการนี้ในข้อมูลที่โหลดไว้</h2><p>เลือกจากรายการด้านซ้าย หรือเปลี่ยนแบรนด์และช่องทาง</p><button type="button" className="cx-action" onClick={onList}>กลับรายการแคมเปญ</button></div>}
    </section>
  </div>;
}
