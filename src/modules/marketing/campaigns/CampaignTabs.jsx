/* ระบบ tab หน้าแคมเปญ (สเปก docs/superpowers/specs/2026-12-11-campaign-tabs-design.md · อาร์ต 11 ธ.ค. "ทำสองอันนี้มาทั้งหมด")
   ซ้าย = tab ระดับแบบ Ads Manager (แคมเปญ · ชุดโฆษณา · แอด) · ขวา = หน้ารายละเอียดที่เปิดค้างไว้ ปิดด้วย ×
   เป็นลิงก์นำทาง (เปลี่ยน URL) ไม่ใช่ tabpanel — ใช้ nav + aria-current */
import { useEffect, useRef } from "react";
import { ArrowLeft, Image as ImageIcon, Layers, Megaphone, X } from "lucide-react";
import { fmtInt } from "../dash/charts/theme.js";
import { kindOf, tabIdOf } from "./campaignTabs.js";
import { NodeTable } from "./levelParts.jsx";
import "./campaignTabs.css";

const KIND_ICON = { campaign: Megaphone, adset: Layers, ad: ImageIcon };
const KIND_WORD = { campaign: "แคมเปญ", adset: "ชุดโฆษณา", ad: "แอด" };

/** levels = [{ key, label, count }] · active = key ของ tab ระดับที่ดูอยู่ (null เมื่อดูหน้ารายละเอียด) */
export function CampaignTabsBar({ levels, active, tabs, activeId, onLevel, onTab, onClose }) {
  /* tab ที่ดูอยู่ต้องเห็นเสมอ (จอแคบ / เปิดไว้เยอะ แถบเลื่อนข้าง) */
  const openRef = useRef(null);
  useEffect(() => { openRef.current?.querySelector("li.is-on")?.scrollIntoView?.({ block: "nearest", inline: "nearest" }); }, [activeId, tabs.length]);
  return <nav className="cpt" aria-label="มุมมองแคมเปญ">
    <ul className="cpt-levels">
      {levels.map((l) => { const Icon = KIND_ICON[l.key]; return <li key={l.key}><button type="button" className="cpt-tab" aria-current={active === l.key ? "page" : undefined} onClick={() => onLevel(l.key)}>
        <Icon size={16} aria-hidden="true" />{l.label}{l.count != null && <small>{fmtInt(l.count)}</small>}</button></li>; })}
    </ul>
    {tabs.length > 0 && <ul className="cpt-open" aria-label="หน้าที่เปิดไว้" ref={openRef}>
      {tabs.map((t) => {
        const id = tabIdOf(t), kind = kindOf(t), Icon = KIND_ICON[kind], on = id === activeId;
        const name = t.label || "…";
        return <li key={id} className={on ? "is-on" : undefined}>
          <button type="button" className="cpt-page" aria-current={on ? "page" : undefined} title={`${KIND_WORD[kind]} ${name}`} onClick={() => onTab(t)}>
            <Icon size={14} aria-hidden="true" /><span className="cpt-sr">{KIND_WORD[kind]}</span>{" "}<span className="cpt-name">{name}</span></button>
          <button type="button" className="cpt-close" aria-label={`ปิด ${name}`} onClick={() => onClose(t)}><X size={13} aria-hidden="true" /></button>
        </li>;
      })}
    </ul>}
  </nav>;
}

/** ชิปกรอง "แคมเปญ: ชื่อ ×" บนหัวรายการ */
function FilterChip({ word, name, onClear }) {
  return <span className="lv-chip"><small>{word}</small><span title={name}>{name}</span>
    <button type="button" aria-label={`เลิกกรอง${word} ${name}`} onClick={onClear}><X size={13} aria-hidden="true" /></button></span>;
}

/**
 * รายการรวมทุกแคมเปญ — tab ชุดโฆษณา (kind "adset") หรือ tab แอด (kind "ad")
 * rows จาก flatAdsets / flatAds · filters = [{ word, name, onClear }] · search = ช่องค้นหาชื่อแคมเปญ (ใช้ร่วม tab แคมเปญ)
 */
export function FlatList({ kind, rows, noun, filters = [], search = null, onOpen, onDetail = null, onBack = null, backLabel = "กลับรายการแคมเปญ" }) {
  const title = KIND_WORD[kind];
  /* ต้นทาง: แบรนด์ · แคมเปญ (· ชุด) — ชื่อแคมเปญซ้ำข้ามแบรนด์ได้ */
  const subOf = (r) => [r.brand, r.campaignName, kind === "ad" ? r.adsetName : null].filter(Boolean).join(" · ");
  return <section className="lv op lv-list" aria-label={`รายการ${title}`}>
    {filters.length > 0 && <div className="lv-list-context">
      {onBack && <button type="button" className="lv-list-back" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" />{backLabel}</button>}
      <div className="lv-list-filters">{filters.map((f) => <FilterChip key={f.word} {...f} />)}</div>
    </div>}
    <NodeTable id={`lv-flat-${kind}-h`} as="h2" title={title} rows={rows} noun={noun} subOf={subOf} paged
      showAds={kind === "adset"} showMedia={kind === "ad"} hint={kind === "adset" ? "เลือกชื่อชุดเพื่อดูแอดข้างใน" : "เลือกชื่อแอดเพื่อดูภาพและผลลัพธ์"} onOpen={onOpen} onDetail={onDetail} detailLabel={`เปิดหน้า${title}`}
      empty={filters.length ? `ไม่มี${title}ที่ตรงตัวกรองในช่วงนี้` : `ไม่มี${title}ในช่วงนี้`}
      tools={search} />
  </section>;
}
