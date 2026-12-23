/* หน้าต่างครีเอทีฟตัวเดียว — แบบ B ที่อาร์ตเคาะ 25 ก.ย. ("ต้องแสดงข้อมูลละเอียด")
   ซ้าย: รูปทั้งชุดเต็มความสูง (วิดีโอกดเล่นได้ · ตัวอย่างจาก Meta ในกรอบเดียวกัน) · ลิงก์โพสต์
   ขวา: สถานะ · คำแนะนำ · ตัวเลข 3 กลุ่ม (การใช้เงิน · การเข้าถึง · แชทและการซื้อ)
   ล่าง: อยู่ใน N แคมเปญ แยกตัวเลขรายแคมเปญ
   ไม่มีอะไรเด้งซ้อน · ‹ › และลูกศรซ้าย/ขวา = ชิ้นก่อน/ถัดไป · Esc ปิด
   รื้อ 9 ธ.ค. 69 (อาร์ต "ทำดีๆหน่อย ไม่เอา ui slop"): ถอดกล่องซ้อนในหน้าต่างทั้งหมด → แบบเอกสารสเปก
   (ชื่อกลุ่มคอลัมน์ซ้ายแคบ ตัวเลขขวา คั่นเส้นบาง) · ฝั่งรูปติดอยู่ตอนเลื่อน ไม่มีที่ว่างใต้รูป */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, ExternalLink, Eye, Image as ImageIcon, X } from "lucide-react";
import { fmtInt, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { postLinksOf } from "../ads/metaCreativeContract.js";
import { mediaView } from "./creativeMedia.js";
import { FORMAT_LABELS, creativeFormatOf } from "./creativeLibrary.js";
import { CreativeMedia } from "./CreativeMedia.jsx";
import { MetaPreviewPane } from "./CreativePreview.jsx";
import { actionLabel, actionTone, adStatusOf, campaignDeliveryOf } from "./creativeStatus.js";
import { RULE_STATUS_TEXT } from "./creativeRules.js";
import { creativeMoney, resultNoun } from "./creativeMetrics.js";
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
    <dl>{items.map(([k, v, cls]) => <div key={k}><dt>{k}</dt><dd className={cls}>{v}</dd></div>)}</dl>
  </section>;
}

/** ruleOf: (row) => ผลกฎ (หน้าคลังที่เปิดกฎอยู่) — เหตุผลเต็มอยู่ที่นี่ การ์ดเหลือบรรทัดเดียว */
export function CreativeViewer({ rows, index, onIndex, onClose, canPreview = false, campaignStatus = new Map(), highlightCampaign = null, ruleOf = null, library = null }) {
  const row = rows[index];
  const [preview, setPreview] = useState(false);   // false | "meta" (ปุ่มตัวอย่าง) | "play" (กดเล่นวิดีโอ)
  const closeRef = useRef(null);
  const nav = useRef({ index, count: rows.length, onIndex, onClose });
  nav.current = { index, count: rows.length, onIndex, onClose };
  const previewable = Boolean(canPreview && row?.asset?.adId && row?.asset?.connectionId);

  const bodyRef = useRef(null);
  useEffect(() => {
    setPreview(false);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [index, row?.key]);
  /* focus เข้าหน้าต่าง · Tab วน · Esc ปิด · ปิดแล้วคืน focus ให้ตัวที่เปิด (ชุด B ข้อ 16) */
  const dialogRef = useRef(null);
  useDialogFocus(true, dialogRef, () => nav.current.onClose(), closeRef);
  useEffect(() => {
    const onKey = (event) => {
      const { index: i, count, onIndex: go } = nav.current;
      // ลูกศรในกรอบรูปใช้เลื่อนภาพ (CreativeMedia จัดการเอง) — เลื่อนชิ้นเฉพาะเมื่อโฟกัสไม่อยู่ในกรอบรูป
      if (event.target?.closest?.(".cl-media")) return;
      if (event.key === "ArrowRight" && i < count - 1) go(i + 1);
      if (event.key === "ArrowLeft" && i > 0) go(i - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  if (!row) return null;

  const money = (value) => creativeMoney(row, value);
  const noun = resultNoun(row);
  const costLabel = costPerNoun(noun);
  const label = (name) => row.platform && row.platform !== "Meta Ads" ? name.replaceAll("Meta", row.platform) : name;
  const status = adStatusOf(row.asset?.status);
  const rule = ruleOf?.(row) ?? null;
  const statusAt = when(row.asset?.statusAt);
  const links = postLinksOf(row.asset);
  const per = row.perCampaign ?? [];
  const view = mediaView(row.asset);
  const pctAds = row.revenue > 0 ? row.spend / row.revenue : null;
  const tone = actionTone(row);
  /* วิดีโอ: กดรูปแล้วเล่นในหน้าต่างเลย (อาร์ต 10 ธ.ค. 69 "กดเล่นได้จริง แสดงความสูงมาเต็มๆ")
     ตอนนี้เล่นผ่านตัวอย่างจาก Meta · มี Instagram = สตอรี่ (แนวตั้งเต็มจอ ไม่มีแคปชัน) · ไม่มี = ฟีดมือถือ */
  const isVideo = view.kind === "video";
  const hasInstagram = Boolean(row.asset?.permalinkUrl || row.asset?.instagramMediaId);
  const playFormat = hasInstagram ? "INSTAGRAM_STORY" : "MOBILE_FEED_STANDARD";
  const meta = [row.brand, row.platform, FORMAT_LABELS[creativeFormatOf(row)] + (view.count > 1 ? ` ${view.count} ภาพ` : "")].filter(Boolean);

  return <div className="cl-preview-layer" role="presentation">
    <button type="button" className="cl-preview-backdrop" aria-label="ปิด" onClick={onClose} tabIndex={-1} />
    <section ref={dialogRef} className="cl-preview cv" role="dialog" aria-modal="true" aria-labelledby="cv-title">
      <header className="cv-head">
        <div className="cv-head-text">
          <span>{library?.heading}{meta.map((item, i) => (
            <span key={i} className="cv-meta-part">{i > 0 && <span className="cv-meta-divider"> · </span>}{item}</span>
          ))}</span>
          <h2 id="cv-title">{row.creative}</h2>
        </div>
        <div className="cv-nav">
          <div className="cv-stepper">
            <button type="button" aria-label="ชิ้นก่อนหน้า" disabled={index === 0} onClick={() => onIndex(index - 1)}><ChevronLeft size={16} /></button>
            <span>{index + 1} / {rows.length}</span>
            <button type="button" aria-label="ชิ้นถัดไป" disabled={index >= rows.length - 1} onClick={() => onIndex(index + 1)}><ChevronRight size={16} /></button>
          </div>
          <button ref={closeRef} type="button" className="cv-close" aria-label="ปิด" onClick={onClose}><X size={16} /></button>
        </div>
      </header>

      <div className="cv-body" ref={bodyRef}>
        <div className="cv-left">
          <div className="cv-media">{preview && previewable
            ? <MetaPreviewPane key={preview} row={row} initialFormat={preview === "play" ? playFormat : undefined} />
            : <CreativeMedia key={row.key} row={row} full onPreview={previewable && isVideo ? () => setPreview("play") : undefined} openLabel="เล่นวิดีโอ" />}</div>
          <div className="cv-actions">
            {links.map((link) => <a key={link.key} href={link.url} target="_blank" rel="noreferrer">{link.label} <ExternalLink size={12} aria-hidden="true" /></a>)}
            {previewable && (preview
              ? <button type="button" onClick={() => setPreview(false)}><ImageIcon size={13} aria-hidden="true" />กลับไปดูภาพ</button>
              : <button type="button" onClick={() => setPreview("meta")}><Eye size={13} aria-hidden="true" />ตัวอย่างจาก Meta</button>)}
          </div>
          {/* ข้อความโฆษณา/ปุ่ม/หน้าปลายทางเอาออก (อาร์ต 10 ธ.ค. 69 "ไม่ต้องเอาแคปชั่นหรืออะไรมาใส่ เอาลิงก์โพสต์คงไว้พอ") */}
        </div>

        <div className="cv-right">
          {library?.report ?? <p className={`cv-advice cv-advice--${tone}`}><i aria-hidden="true" /><b>{actionLabel(row)}</b>{row.why && <span>{row.why}</span>}</p>}
          {/* ไม่รู้สถานะ = ไม่ขึ้นป้ายและไม่ขึ้นบรรทัดเทคนิค (สเปก 2026-09-26) */}
          {status.key !== "unknown" && <div className="cv-state"><span className={`cv-pill cv-pill--${status.tone}`}><i aria-hidden="true" />โฆษณา{status.label}</span>
            {statusAt && <small>สถานะจาก Meta · {statusAt}</small>}</div>}
          {rule && <section className={`cv-rule cv-rule--${rule.status}`} role="group" aria-label="ผลกฎ"><b>{RULE_STATUS_TEXT[rule.status] ?? rule.status}</b>{rule.text && <span>{rule.text}</span>}</section>}
          <Group title="การใช้เงิน" items={[["ค่าแอด", money(row.spend)], ["CPM", row.cpm == null ? "—" : money(row.cpm)], ["CPC", row.cpc == null ? "—" : money(row.cpc)]]} />
          {/* คลิกลิงก์ก่อน (สเปก 2026-09-26) · CTR ทั้งหมดยังอยู่เพราะเป็นฐานของกฎเริ่มล้าและกฎคัดครีเอทีฟ */}
          <Group title="การเข้าถึง" items={[
            ["การแสดงผล", int(row.impressions)], ["เข้าถึง (รวมรายวัน)", int(row.reach)], ["ความถี่", times(row.frequency)],
            ["คลิกลิงก์", int(row.linkClicks)], ["CTR ลิงก์", pct(row.linkCtr)], ["CPC ลิงก์", row.linkCpc == null ? "—" : money(row.linkCpc)],
            ["CTR ทั้งหมด", pct(row.ctr)], ["CTR ทั้งหมด ครึ่งแรก → หลัง", row.ctrEarly == null || row.ctrLate == null ? "—" : `${fmtPct(row.ctrEarly, 2)} → ${fmtPct(row.ctrLate, 2)}`],
          ]} />
          {/* อาร์ต 9 ธ.ค. 69 "ผลลัพธ์คืออะไร" → "เอาเป็นต้นทุนต่อแชท": ผลลัพธ์ Meta ของธุรกิจทักแชท = เริ่มแชท · ชื่อเดียวกับหน้าแคมเปญ */}
          <Group title={noun === "แชท" ? "แชทและการซื้อ" : "ผลลัพธ์และการซื้อ"} items={[
            [noun, int(row.leads)], [costLabel, row.cpl == null ? "—" : money(row.cpl)], [label("การซื้อ (Meta)"), int(row.purchases)],
            ["ต่อการซื้อ", row.cpa == null ? "—" : money(row.cpa)], [label("รายได้ที่ Meta เห็น"), row.revenue == null ? "—" : money(row.revenue)],
            [label("ROAS (Meta) · %Ads (Meta)"), `${times(row.roas)} · ${pct(pctAds)}`, row.roas != null && row.roas < 1 ? "bad" : undefined],
          ]} />
        </div>

        {per.length > 0 && <section className="cv-campaigns" aria-label={`อยู่ใน ${per.length} แคมเปญ`}>
          <h3>อยู่ใน {per.length} แคมเปญ</h3>
          <div className="cv-campaigns-scroll ui-report" tabIndex={0} role="region" aria-label="แคมเปญของชิ้นงาน"><table>
            <thead><tr><th>แคมเปญ</th><th>สถานะ</th><th className="num">ค่าแอด</th><th className="num">การแสดงผล</th><th className="num">CTR ลิงก์</th><th className="num">{noun}</th><th className="num">{costLabel}</th><th className="num">{label("ซื้อ (Meta)")}</th><th className="num">{label("ROAS (Meta)")}</th></tr></thead>
            <tbody>{per.map((p) => <tr key={p.campaign} className={p.campaign === highlightCampaign ? "is-here" : undefined}>
              <th title={p.campaign}><Link to={`/mkt/campaigns?open=${encodeURIComponent(p.campaign)}`} onClick={onClose}>{p.campaign}</Link>
                {p.adsets?.length > 0 && <small className="cv-adsets" title={`ชุดโฆษณา: ${p.adsets.join(" · ")}`}>{p.adsets.join(" · ")}</small>}</th>
              <td><CampaignState camp={campaignStatus.get(p.campaign) ?? null} ad={adStatusOf(p.status)} name={p.campaign} /></td>
              <td className="num">{money(p.spend)}</td>
              <td className="num">{int(p.impressions)}</td>
              <td className="num">{pct(p.linkCtr)}</td>
              <td className="num">{int(p.leads)}</td>
              <td className="num">{p.cpl == null ? "—" : money(p.cpl)}</td>
              <td className="num">{int(p.purchases)}</td>
              <td className={`num${p.roas != null && p.roas < 1 ? " bad" : ""}`}>{times(p.roas)}</td>
            </tr>)}</tbody>
          </table></div>
        </section>}
      </div>
      {library?.footer}
    </section>
  </div>;
}
