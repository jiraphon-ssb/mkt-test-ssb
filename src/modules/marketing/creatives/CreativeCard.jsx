/* การ์ดครีเอทีฟตัวเดียว (อาร์ตเคาะ 25 ก.ย.) — หน้าตาแบบการ์ดในแผงแคมเปญเดิมที่อาร์ตชอบ ใช้ทั้งแผงแคมเปญและหน้าคลัง
   รูปใหญ่ · ชื่อ + คำแนะนำ · สถานะ (เฉพาะเมื่อรู้) · ตัวเลข 4 ช่อง · อยู่ใน N แคมเปญ + ลิงก์โพสต์
   26 ก.ย. (สเปก creative-page-hierarchy): 4 ช่องคงที่ ค่าแอด · ต้นทุนต่อแชท (9 ธ.ค. 69 เดิม "ต่อผลลัพธ์") · CTR ลิงก์ · ROAS — แคปชั่นอยู่ในหน้าต่างเท่านั้น
   คลิกที่ไหนก็ได้ = หน้าต่างครีเอทีฟ (CreativeViewer) · ลิงก์ไม่เปิดหน้าต่าง
   รื้อ 9 ธ.ค. 69 (อาร์ต "ทำดีๆหน่อย ไม่เอา ui slop"): ชื่อเต็มแถว · บรรทัดคำตัดสิน + เหตุผล · ตัวเลข 4 ช่องแถวเดียวคั่นเส้นบาง
   · สถานะเปิด/ปิดอยู่ท้ายคู่จำนวนแคมเปญ · ไม่มีเส้นกรอบซ้อนในการ์ด */
import { ExternalLink } from "lucide-react";
import { fmtMoney, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { postLinksOf } from "../ads/metaCreativeContract.js";
import { CreativeMedia } from "./CreativeMedia.jsx";
import { actionLabel, actionTone, adStatusOf } from "./creativeStatus.js";
import { Dot } from "./CreativeViewer.jsx";
import { costPerNoun } from "../ads/glossary.js";
import { metricText } from "../campaigns/campaignInsights.js";
import "./creativeCard.css";

const stop = (event) => event.stopPropagation();

/**
 * @param row         แถวครีเอทีฟ (adsCreativeRows)
 * @param onOpen      () => void — เปิดหน้าต่างครีเอทีฟ
 * @param ruleResult  ผลกฎ { status, text } (หน้าคลัง) — null = ไม่แสดง
 */
export function CreativeCard({ row, onOpen, ruleResult = null, ruleText = {} }) {
  const asset = row.asset;
  const event = row.resultEvents?.[0];
  const chat = event === "messaging_conversation_started_7d" || (!event && row.platform === "Meta Ads" && !row.unverified);
  const noun = chat && !(row.resultEvents?.length > 1) ? "แชท"
    : row.resultLabel && row.resultLabel !== "ผลลัพธ์" ? row.resultLabel : row.platform === "Google Ads" ? "คอนเวอร์ชัน" : "ผลลัพธ์";
  const money = (value) => value == null ? "—" : row.currency === "THB" || row.currency === undefined ? fmtMoney(value) : metricText("spend", value, row.currency);
  const links = postLinksOf(asset);
  /* คำตัดสินเดียวต่อการ์ด (ทดสอบแบบใช้งานจริง 27 ก.ย.): ไม่ผ่านกฎที่ทีมตั้ง = ป้ายบนสุด · นอกนั้นป้ายคือคำแนะนำของระบบ */
  // ระบบบอกควรหยุด (หนักกว่า) = ป้ายควรหยุด แล้วบอกไม่ผ่านกฎในบรรทัดล่างแทน (ตรวจรอบ 27 ก.ย. ดึก)
  const failed = ruleResult?.status === "fail" && row.action !== "Stop";
  const tone = failed ? "rose" : actionTone(row);
  const showRule = ruleResult && ruleResult.status !== "pass";
  /* เหตุผลบนบรรทัดคำตัดสิน: ไม่ผ่านกฎ → เหตุผลอยู่บรรทัดกฎถัดไปแล้ว ไม่เอาเหตุผลของระบบมาปน */
  const why = failed ? null : row.why;
  return <article className={`cc${row.fatigue ? " is-fatigue" : ""}`} onClick={onOpen}>
    {/* คลิกในกรอบรูปจบในกรอบรูป — ปุ่ม ‹ › เลื่อนภาพต้องไม่เปิดหน้าต่าง · ปุ่มทั้งกรอบของรูปเปิดเองครั้งเดียว */}
    <div onClick={stop}><CreativeMedia row={row} onPreview={() => onOpen()} openLabel="เปิดดูชิ้นนี้" /></div>
    <div className="cc-body">
      {/* ชื่อเป็นปุ่มเปิดหน้าต่าง — ทุกใบเปิดด้วยคีย์บอร์ดได้ แม้ไม่มีรูปให้กด (ชุด B ข้อ 16) · ได้เต็มแถว (9 ธ.ค. 69) */}
      <h3 className="cc-title"><button type="button" className="cc-open" aria-label={`ดูรายละเอียด ${row.creative}`} onClick={(e) => { e.stopPropagation(); onOpen?.(); }}><b title={row.creative}>{row.creative}</b></button></h3>
      {/* คำตัดสิน + เหตุผล บรรทัดเดียว (รื้อ 9 ธ.ค. 69 — เดิมป้ายลอยคำเดียวมุมขวา ไม่บอกว่าทำไม) */}
      <p className={`cc-verdict cc-verdict--${tone}`}><i aria-hidden="true" /><span className={`cc-action cc-action--${tone}`}>{failed ? (ruleText.fail ?? "ไม่ผ่านกฎ") : actionLabel(row)}</span>{why && <span className="cc-why" title={why}>{why}</span>}</p>
      {/* ผลกฎสั้น: ผ่าน = ไม่ขึ้น · ไม่ผ่าน = เหตุผลบรรทัดเดียว (คำตัดสินบอกแล้วว่าไม่ผ่าน) · รอ = กฎยังตัดสินไม่ได้ · เหตุผลเต็มอยู่ในหน้าต่าง */}
      {showRule && <p className={`cc-rule cc-rule--${ruleResult.status}`}>{!failed && <b>{ruleText[ruleResult.status] ?? ruleResult.status}</b>}{ruleResult.text && <span title={ruleResult.text}>{ruleResult.text}</span>}</p>}
      {/* 4 ช่องเรียงแถวเดียว คั่นเส้นบาง — ทุกใบอยู่ระดับเดียวกัน ไล่สายตาข้ามการ์ดเทียบกันได้ */}
      <dl className="cc-facts">
        <div><dt>ค่าแอด</dt><dd>{money(row.spend)}</dd></div>
        <div><dt>{costPerNoun(noun)}</dt><dd>{money(row.cpl)}</dd></div>
        <div><dt>CTR ลิงก์</dt><dd>{row.linkCtr == null ? "—" : fmtPct(row.linkCtr)}</dd></div>
        {/* ROAS null = Meta ไม่เห็นยอด (ชิ้นทักแชท) → "—" สีปกติ · แดงเฉพาะมียอดจริงแต่ได้คืนไม่ถึงค่าแอด */}
        <div><dt>ROAS{row.platform ? ` (${row.platform.replace(/ Ads$/, "")})` : ""}</dt><dd className={row.roas != null && row.roas < 1 ? "bad" : undefined}>{row.roas == null ? "—" : `${fmtNum(row.roas, 2)}×`}</dd></div>
      </dl>
      <div className="cc-foot">
        <span className="cc-where">{asset?.status && <Dot status={adStatusOf(asset.status)} />}<span>อยู่ใน {(row.campaigns ?? []).length} แคมเปญ</span></span>
        <span className="cc-links" onClick={stop}>
          {links.map((link) => <a key={link.key} href={link.url} target="_blank" rel="noreferrer" aria-label={`${link.label} ของ ${row.creative}`}>{link.key === "facebook" ? "FB" : "IG"}<ExternalLink size={11} aria-hidden="true" /></a>)}
        </span>
      </div>
    </div>
  </article>;
}
