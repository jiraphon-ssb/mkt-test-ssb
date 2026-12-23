import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ChartNoAxesColumn, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Clock3, ExternalLink,
  Eye, Image as ImageIcon, Layers, Maximize2, Minimize2, PanelTop, Repeat2, TrendingDown, X,
} from "lucide-react";
import { BrandMark } from "../ads/BrandMark.jsx";
import { fmtInt, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { postLinksOf } from "../ads/metaCreativeContract.js";
import { mediaView } from "./creativeMedia.js";
import { FORMAT_LABELS, creativeFormatOf } from "./creativeLibrary.js";
import { CreativeMedia } from "./CreativeMedia.jsx";
import { MetaPreviewPane } from "./CreativePreview.jsx";
import { actionLabel, actionTone, adStatusOf, campaignDeliveryOf } from "./creativeStatus.js";
import { RULE_STATUS_TEXT } from "./creativeRules.js";
import { creativeMetrics, creativeMoney, fatigueReasons, resultNoun } from "./creativeMetrics.js";
import { costPerNoun } from "../ads/glossary.js";
import "./creativePreview.css";
import "./creativeViewer.css";
import { useDialogFocus } from "../ui/useDialogFocus.js";

const times = (x) => (x == null ? "—" : `${fmtNum(x, 2)}×`);
const pct = (x) => (x == null ? "—" : fmtPct(x, 2));
const int = (x) => (x == null ? "—" : fmtInt(x));
const when = (iso) => {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t) ? new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }).format(new Date(t)) : null;
};

export function Dot({ status, prefix = "" }) {
  return <span className={`cv-status cv-status--${status.tone}`}><i aria-hidden="true" />{prefix}{status.label}</span>;
}

/* สถานะคอลัมน์เดียว (26 ก.ย. — สองคอลัมน์ทำตารางล้นขวาและพูดซ้ำ): สถานะแคมเปญ
   + "ชิ้นนี้ปิด" เฉพาะกรณีแคมเปญเปิดแต่ชิ้นนี้ไม่ได้วิ่ง ซึ่งเป็นกรณีเดียวที่ให้ข้อมูลเพิ่ม */
function CampaignState({ camp, ad, name }) {
  /* ลำดับเดียวกับหน้าแคมเปญ (26 ก.ย.): สถานะจากโฆษณาในแคมเปญ → สถานะชิ้นนี้ → ท้ายชื่อ "เปิด/CLS" · ไม่รู้ = ว่าง */
  const byName = campaignDeliveryOf({ name, creatives: [] });
  const shown = camp && camp.key !== "unknown" ? camp : ad.key !== "unknown" ? ad : byName;
  if (shown.key === "unknown") return null;
  const extra = shown.on === true && ad.on === false;
  return <span className="cv-camp-state"><Dot status={shown} />{extra && <small>ชิ้นนี้ปิด</small>}</span>;
}

function Group({ title, items }) {
  return <section className="cv-group" role="group" aria-label={title}>
    <h3>{title}</h3>
    <dl>{items.map(([k, v, cls]) => <div key={k} className={cls}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  </section>;
}

function Summary({ row, rule }) {
  const tone = actionTone(row);
  const Icon = row.fallingCtr ? TrendingDown : row.highFrequency ? Repeat2 :
    tone === "emerald" ? CircleCheck : tone === "zinc" ? Clock3 : CircleAlert;
  const reasons = fatigueReasons(row);
  if (row.why && (!reasons.length || row.action !== "Fix")) reasons.push(row.why);
  const [spend, cost, ctr, roas] = creativeMetrics(row);
  const peak = Math.max(row.ctrEarly ?? 0, row.ctrLate ?? 0);
  const comparable = row.ctrEarly != null && row.ctrLate != null;
  const RuleIcon = rule?.status === "pass" ? CircleCheck : rule?.status === "fail" ? CircleAlert : Clock3;
  return <>
    <section className={`cv-advice cv-advice--${tone}`} aria-label="คำแนะนำ">
      <Icon size={23} aria-hidden="true" />
      <h3>{actionLabel(row)}</h3>
      {reasons.length > 0 && <p>{reasons.join(" · ")}</p>}
      {row.next && <strong>{row.next}</strong>}
    </section>
    <Group title="ผลลัพธ์หลัก" items={[
      spend, [resultNoun(row), int(row.leads)], cost,
      ctr, ["การซื้อ", int(row.purchases)], roas,
    ]} />
    <section className="cv-trend" aria-label="แนวโน้ม CTR ทั้งหมด">
      <h3>CTR ทั้งหมด</h3>
      {comparable && <div className="cl-chart" data-drop={row.fallingCtr}>
        {[[ "ครึ่งแรก", row.ctrEarly ], [ "ครึ่งหลัง", row.ctrLate ]].map(([label, value]) =>
          <div key={label}><span>{label}</span><i aria-hidden="true"><i style={{ width: `${peak ? value / peak * 100 : 0}%` }} /></i><b>{pct(value)}</b></div>)}
      </div>}
      {(!row.enoughVolume || row.ctrDrop == null) && <p>ข้อมูลยังไม่พอวัดการลดลงของ CTR ทั้งหมด</p>}
      {!row.highFrequency && row.frequency != null && <p>ความถี่เฉลี่ย {fmtNum(row.frequency, 2)} ครั้งต่อคนต่อวัน</p>}
    </section>
    {rule && <section className={`cv-rule cv-rule--${rule.status}`} role="group" aria-label="ผลกฎ">
      <h3><RuleIcon size={17} aria-hidden="true" />{RULE_STATUS_TEXT[rule.status] ?? rule.status}</h3>
      {rule.text && <p>{rule.text}</p>}
    </section>}
  </>;
}

function Results({ row }) {
  const money = (value) => creativeMoney(row, value);
  const noun = resultNoun(row);
  const source = row.platform?.replace(/ Ads$/, "");
  const pctAds = row.revenue > 0 ? row.spend / row.revenue : null;
  return <>
    <Group title="การใช้เงิน" items={[["ค่าแอด", money(row.spend)], ["CPM", money(row.cpm)], ["CPC", money(row.cpc)]]} />
    <Group title="การเข้าถึง" items={[
      ["การแสดงผล", int(row.impressions)], ["เข้าถึง (รวมรายวัน)", int(row.reach)], ["ความถี่", times(row.frequency)],
      ["คลิกลิงก์", int(row.linkClicks)], ["CTR ลิงก์", pct(row.linkCtr)], ["CPC ลิงก์", money(row.linkCpc)],
      ["CTR ทั้งหมด", pct(row.ctr)], ["CTR ทั้งหมด ครึ่งแรก → หลัง", row.ctrEarly == null || row.ctrLate == null ? "—" : `${pct(row.ctrEarly)} → ${pct(row.ctrLate)}`, "cv-wide"],
    ]} />
    <Group title={noun === "แชท" ? "แชทและการซื้อ" : "ผลลัพธ์และการซื้อ"} items={[
      [noun, int(row.leads)], [costPerNoun(noun), money(row.cpl)], [source ? `การซื้อ (${source})` : "การซื้อ", int(row.purchases)],
      ["ต่อการซื้อ", money(row.cpa)], [source ? `รายได้ที่ ${source} เห็น` : "รายได้", money(row.revenue)],
      ["ROAS", times(row.roas), row.roas != null && row.roas < 1 ? "bad" : undefined], ["%Ads", pct(pctAds)],
    ]} />
  </>;
}

function Campaigns({ row, campaignStatus, highlightCampaign, onClose }) {
  const noun = resultNoun(row);
  const per = row.perCampaign ?? [];
  return <section className="cv-campaigns" aria-label={`อยู่ใน ${per.length} แคมเปญ`}>
    <h3>{per.length ? `อยู่ใน ${per.length} แคมเปญ` : "ยังไม่มีข้อมูลแคมเปญในช่วงนี้"}</h3>
    {per.map(p => <article key={p.campaign} className={p.campaign === highlightCampaign ? "is-here" : undefined}>
      <div className="cv-camp-head">
        <Link to={`/mkt/campaigns?open=${encodeURIComponent(p.campaign)}`} onClick={onClose}>{p.campaign}</Link>
        <CampaignState camp={campaignStatus.get(p.campaign)} ad={adStatusOf(p.status)} name={p.campaign} />
      </div>
      {p.adsets?.length > 0 && <p>ชุดโฆษณา · {p.adsets.join(" · ")}</p>}
      <dl>
        {[
          ["ค่าแอด", creativeMoney(row, p.spend)], [noun, int(p.leads)], [costPerNoun(noun), creativeMoney(row, p.cpl)],
          ["ROAS", times(p.roas)], ["การแสดงผล", int(p.impressions)], ["CTR ลิงก์", pct(p.linkCtr)],
          ["การซื้อ", int(p.purchases)], ["ต่อการซื้อ", creativeMoney(row, p.cpa)],
        ].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      </dl>
    </article>)}
  </section>;
}

function ViewerTabs({ id, active, count, onChange }) {
  const tabs = [["summary", "สรุป", PanelTop], ["results", "ตัวเลขทั้งหมด", ChartNoAxesColumn], ["campaigns", "แคมเปญ", Layers]];
  function navigate(event, index) {
    const total = tabs.length;
    const next = { ArrowLeft: (index + total - 1) % total, ArrowRight: (index + 1) % total, Home: 0, End: total - 1 }[event.key];
    if (next == null) return;
    event.preventDefault();
    event.currentTarget.parentElement.children[next].focus();
    onChange(tabs[next][0]);
  }
  return <div className="cv-tabs" role="tablist" aria-label="รายละเอียดชิ้นงาน">
    {tabs.map(([key, name, Icon], i) => <button key={key} type="button" role="tab" id={`${id}-${key}`}
      aria-controls={`${id}-panel`} aria-selected={active === key} tabIndex={active === key ? 0 : -1}
      onClick={() => onChange(key)} onKeyDown={event => navigate(event, i)}>
      <Icon size={17} aria-hidden="true" />{name}{key === "campaigns" && <span>{count}</span>}
    </button>)}
  </div>;
}

export function CreativeViewer({ rows, index, onIndex, onClose, canPreview = false, campaignStatus = new Map(), highlightCampaign = null, ruleOf = null, library = null }) {
  const row = rows[index];
  const id = useId();
  const [tab, setTab] = useState("summary");
  const [expanded, setExpanded] = useState(false);
  const [previewFor, setPreviewFor] = useState(null);
  const preview = previewFor?.key === row?.key ? previewFor?.mode : null;
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const bodyRef = useRef(null);
  const panelRef = useRef(null);
  const mediaRef = useRef(null);
  const previewable = Boolean(canPreview && row?.asset?.adId && row?.asset?.connectionId);
  useDialogFocus(true, dialogRef, () => expanded ? setExpanded(false) : onClose(), closeRef);

  // เก็บแท็บเดิมไว้เทียบชิ้นถัดไป แต่เริ่มดูรูปและตัวเลขจากบนสุดของชิ้นนั้น
  useEffect(() => {
    setPreviewFor(null);
    setExpanded(false);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    if (mediaRef.current) mediaRef.current.scrollTop = 0;
    if (panelRef.current) panelRef.current.scrollTop = 0;
  }, [row?.key]);
  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
        event.target?.closest?.(".cl-media, [role=tablist]")) return;
      if (event.key === "ArrowRight" && index < rows.length - 1) onIndex(index + 1);
      else if (event.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [index, rows.length, onIndex]);
  if (!row) return null;

  const status = adStatusOf(row.asset?.status);
  const statusAt = when(row.asset?.statusAt);
  const links = postLinksOf(row.asset);
  const view = mediaView(row.asset, { full: true });
  const openPreview = mode => {
    setPreviewFor({ key: row.key, mode });
    // The embedded player is taller than the mobile thumbnail.
    if (bodyRef.current.clientWidth === mediaRef.current.clientWidth) setExpanded(true);
  };
  const playFormat = row.asset?.permalinkUrl || row.asset?.instagramMediaId ? "INSTAGRAM_STORY" : "MOBILE_FEED_STANDARD";
  const showStage = view.count > 0 || previewable || links.length > 0 || row.asset?.mediaPending || !!row.recovery;
  const format = view.count ? view.label : FORMAT_LABELS[creativeFormatOf(row)];
  const meta = [row.brand, row.platform, format !== "ไม่ระบุ" && format, !showStage && "ยังไม่มีภาพ"].filter(Boolean);

  return <div className="cl-preview-layer" role="presentation">
    <button type="button" className="cl-preview-backdrop" aria-label="ปิด" onClick={onClose} tabIndex={-1} />
    <section ref={dialogRef} className="cl-preview cv" role="dialog" aria-modal="true" aria-labelledby={id}
      data-expanded={expanded || undefined} data-compact={!showStage || undefined}>
      <header className="cv-head">
        <BrandMark brand={library?.brand ?? { name: row.brand, id: row.brandId }} size={42} />
        <div className="cv-head-text" aria-live="polite">
          <h2 id={id} title={row.creative}>{row.creative}</h2>
          <p>{meta.join(" · ")}</p>
        </div>
        {status.key !== "unknown" && <div className="cv-state">
          <Dot status={status} prefix="โฆษณา" />
          {statusAt && <small>สถานะจาก Meta · {statusAt}</small>}
        </div>}
        <div className="cv-nav">
          <div className="cv-stepper">
            <button type="button" aria-label="ชิ้นก่อนหน้า" disabled={index === 0} onClick={() => onIndex(index - 1)}><ChevronLeft size={19} /></button>
            <span>{index + 1} / {rows.length}</span>
            <button type="button" aria-label="ชิ้นถัดไป" disabled={index >= rows.length - 1} onClick={() => onIndex(index + 1)}><ChevronRight size={19} /></button>
          </div>
          <button ref={closeRef} type="button" className="cv-close" aria-label="ปิด" onClick={onClose}><X size={20} /></button>
        </div>
      </header>
      <div className="cv-body" ref={bodyRef}>
        {showStage && <div className="cv-left">
          <div className="cv-media" ref={mediaRef}>{preview && previewable
            ? <MetaPreviewPane key={row.key} row={row} initialFormat={preview === "play" ? playFormat : undefined} />
            : <CreativeMedia key={row.key} row={row} full onPreview={previewable && view.kind === "video" ? () => openPreview("play") : undefined} openLabel="เล่นวิดีโอ" />}</div>
          <div className="cv-actions">
            {previewable && <button type="button" onClick={() => preview ? setPreviewFor(null) : openPreview("meta")}>
              {preview ? <><ImageIcon size={16} />กลับไปดูภาพ</> : <><Eye size={16} />ตัวอย่างจาก Meta</>}
            </button>}
            {links.map(link => <a key={link.key} href={link.url} target="_blank" rel="noreferrer" aria-label={link.label}>{link.label.replace(/^โพสต์ /, "")} <ExternalLink size={13} aria-hidden="true" /></a>)}
            <button type="button" className="cv-expand" aria-label={expanded ? "ย่อสื่อ" : "ขยายสื่อ"} title={expanded ? "ย่อสื่อ" : "ขยายสื่อ"} onClick={() => setExpanded(!expanded)}>
              {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
          </div>
        </div>}
        {!expanded && <div className="cv-right">
          <ViewerTabs id={id} active={tab} count={row.perCampaign?.length ?? 0} onChange={key => {
            setTab(key);
            const panel = panelRef.current;
            panel.scrollTop = 0;
            // On phones the whole body scrolls. Reset to the sticky tabs when deep in a long panel.
            const body = bodyRef.current;
            const offset = panel.parentElement.getBoundingClientRect().top - body.getBoundingClientRect().top;
            if (offset < 0) body.scrollTop += offset;
          }} />
          <div className="cv-panel" ref={panelRef} role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} tabIndex={0}>
            {tab === "summary" && <Summary row={row} rule={ruleOf?.(row)} />}
            {tab === "results" && <Results row={row} />}
            {tab === "campaigns" && <Campaigns row={row} campaignStatus={campaignStatus} highlightCampaign={highlightCampaign} onClose={onClose} />}
          </div>
        </div>}
      </div>
      {library?.footer}
    </section>
  </div>;
}
