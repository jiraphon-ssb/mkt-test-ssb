/* หน้าชิ้นงานในแผงแคมเปญ หน้า Optimize แอด (อาร์ต 11 ธ.ค. "ภาพแรกต่อเลย แนวคิดกับทำ UI ได้")
   เดิม = หน้าต่างครีเอทีฟตัวกลางเด้งทับแผง: กองตัวเลข 3 กลุ่ม + ตาราง "อยู่ใน 1 แคมเปญ" ที่ซ้ำกับแผง
   ใหม่ = เปลี่ยนหน้าในแผงเดิม (มีปุ่มกลับ ไม่ซ้อนหน้าต่าง) ตอบคำถามเดียว: "ชิ้นนี้ในแคมเปญนี้เป็นยังไง"
     ภาพ | คำตัดสิน + เหตุผล + ต้นทุนต่อแชทเทียบแคมเปญ + ไม้บรรทัดเดียวกับแคมเปญ (เข็มชิ้นงาน · ขีดประแคมเปญ)
     สิ่งที่กฎชิ้นงานดู (ส่วนของค่าแอด · แชท · เห็นซ้ำ · CTR ครึ่งแรก → หลัง) · ตัวเลขอื่นพับไว้ */
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Eye, Image as ImageIcon } from "lucide-react";
import { CreativeMedia } from "../creatives/CreativeMedia.jsx";
import { MetaPreviewPane } from "../creatives/CreativePreview.jsx";
import { mediaView } from "../creatives/creativeMedia.js";
import { actionLabel, actionTone } from "../creatives/creativeStatus.js";
import { postLinksOf } from "../ads/metaCreativeContract.js";
import { fmtInt, fmtMoney, fmtPct } from "../dash/charts/theme.js";
import { creativeFocus } from "./optimizeDrawer.js";
import { baht } from "./optimizeFormat.js";
import { Checks, MoreNumbers, Ruler } from "./optimizeUi.jsx";
import "../creatives/creativePreview.css";

export function CreativeFocus({ list, index, onIndex, onBack, row, rules, canPreview = false }) {
  const item = list[index];
  const backRef = useRef(null);
  const [preview, setPreview] = useState(false);   // false | "meta" | "play"
  useEffect(() => { setPreview(false); }, [index]);
  useEffect(() => { backRef.current?.focus(); }, []);
  const f = useMemo(() => creativeFocus(item, row, rules), [item, row, rules]);
  if (!item) return null;

  const links = postLinksOf(item.asset);
  const previewable = Boolean(canPreview && item.asset?.adId && item.asset?.connectionId);
  const isVideo = mediaView(item.asset).kind === "video";
  const playFormat = item.asset?.permalinkUrl || item.asset?.instagramMediaId ? "INSTAGRAM_STORY" : "MOBILE_FEED_STANDARD";
  const money = (v) => (v == null ? null : fmtMoney(v));
  const count = (v) => (v == null ? null : fmtInt(v));

  return <section className="od-crv" aria-labelledby="od-crv-h">
    <nav className="od-crv-nav" aria-label="ชิ้นงานในแคมเปญ">
      <button ref={backRef} type="button" className="od-back" onClick={onBack}><ChevronLeft size={16} aria-hidden="true" />ชิ้นงานทั้งหมด</button>
      {list.length > 1 && <div className="od-step">
        <button type="button" aria-label="ชิ้นก่อนหน้า" disabled={index === 0} onClick={() => onIndex(index - 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
        <span>{index + 1} / {list.length}</span>
        <button type="button" aria-label="ชิ้นถัดไป" disabled={index >= list.length - 1} onClick={() => onIndex(index + 1)}><ChevronRight size={16} aria-hidden="true" /></button>
      </div>}
    </nav>

    <div className="od-crv-grid">
      <div className="od-crv-media">
        <div className="od-crv-frame">{preview && previewable
          ? <MetaPreviewPane key={preview} row={item} initialFormat={preview === "play" ? playFormat : undefined} />
          : <CreativeMedia key={item.key} row={item} full onPreview={previewable && isVideo ? () => setPreview("play") : undefined} openLabel="เล่นวิดีโอ" />}</div>
        {(links.length > 0 || previewable) && <p className="od-crv-links">
          {links.map((l) => <a key={l.key} href={l.url} target="_blank" rel="noopener noreferrer">{l.label}<ExternalLink size={13} aria-hidden="true" /></a>)}
          {previewable && (preview
            ? <button type="button" onClick={() => setPreview(false)}><ImageIcon size={14} aria-hidden="true" />กลับไปดูภาพ</button>
            : <button type="button" onClick={() => setPreview("meta")}><Eye size={14} aria-hidden="true" />ตัวอย่างจาก Meta</button>)}
        </p>}
      </div>

      <div className="od-crv-main">
        <h3 id="od-crv-h">{item.creative}</h3>
        <p className={`od-crv-verdict od-crv-verdict--${actionTone(item)}`}><i aria-hidden="true" />{actionLabel(item)}</p>
        {item.why && <p className="od-crv-why">{item.why}</p>}
        <p className="od-crv-cost"><b>{item.cpl != null ? baht(item.cpl) : "ยังไม่มีแชท"}</b>
          {item.cpl != null && <span>ต่อแชท{row.cpl != null ? ` · แคมเปญ ${baht(row.cpl)}` : ""}</span>}</p>
        <Ruler r={f.ruler} brandCpl={row.brandCpl} subject="ต้นทุนต่อแชทของชิ้นงาน" />
      </div>
    </div>

    <Checks list={f.checks} label="สิ่งที่กฎชิ้นงานดู" />
    <MoreNumbers items={[
      ["CPM", money(item.cpm)], ["CPC", money(item.cpc)], ["การแสดงผล", count(item.impressions)], ["เข้าถึง (รวมรายวัน)", count(item.reach)],
      ["คลิกลิงก์", count(item.linkClicks)], ["CTR ลิงก์", item.linkCtr == null ? null : fmtPct(item.linkCtr, 2)],
      ["การซื้อ (Meta)", count(item.purchases)], ["รายได้ที่ Meta เห็น", money(item.revenue)],
    ]} />
  </section>;
}
