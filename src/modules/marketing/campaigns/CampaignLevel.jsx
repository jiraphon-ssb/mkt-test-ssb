/* หน้าแคมเปญเจาะ 3 ชั้น แคมเปญ → ชุดโฆษณา → แอด (สเปก 2026-12-11-campaign-drilldown · อาร์ตอนุมัติ 11 ธ.ค.)
   ชั้นอยู่ในลิงก์ ?c= &s= &a= (แชร์ลิงก์ได้ · Back ย้อนทีละชั้น) · ตัวเลขจาก campaignTree.js
   หน้านี้บอกว่าเงินไปที่ไหนและตั้งไว้ยังไง — ควรทำอะไรอยู่หน้า Optimize แอด */
import { useEffect, useMemo, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { campaignGroupKey } from "../adsCampaigns.js";
import { resultNounOf } from "../ads/glossary.js";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { postLinksOf } from "../ads/metaCreativeContract.js";
import { campaignDeliveryOf, adStatusOf } from "../creatives/creativeStatus.js";
import { Dot } from "../creatives/CreativeViewer.jsx";
import { CreativeMedia } from "../creatives/CreativeMedia.jsx";
import { FORMAT_LABELS } from "../creatives/creativeLibrary.js";
import { fmtMoney, fmtNum, fmtPct } from "../dash/charts/theme.js";
import { costPerNoun } from "../ads/glossary.js";
import { dailyBars } from "../optimize/optimizeDrawer.js";
import { DailyChart } from "../optimize/optimizeUi.jsx";
import { ADSET_SETTING_GROUPS, adKeyOf, adNameOf, campaignSettings, campaignTree, levelLabel, moneyMap, nodeRows, pctWhole } from "./campaignTree.js";
import { LevelHeader, MoneyMap, MoreNumbers, NodeTable, PendingSettings, SettingsList, Stepper } from "./levelParts.jsx";
import "../optimize/optimize.css";
import "./campaignLevel.css";

const daysInMonth = (iso) => { const [y, m] = String(iso).split("-").map(Number); return new Date(y, m, 0).getDate(); };
const thaiDay = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" }) : null);
const span = (n) => (n.firstDay && n.lastDay ? `${thaiDay(n.firstDay)} – ${thaiDay(n.lastDay)}` : null);
const ctaText = (v) => (v ? String(v).toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : null);
const barsOf = (node, perDay = null) => dailyBars({ series: node.series, brandCpl: null, decision: { budgetNow: perDay } });

/** สถานะชุดโฆษณาจากแอดข้างใน: มีแอดเปิดอยู่ = เปิดอยู่ · ไม่รู้ = ไม่แสดง */
function adsetStatus(ads) {
  const known = ads.map((a) => a.asset?.status).filter(Boolean);
  if (!known.length) return null;
  return adStatusOf(known.includes("ACTIVE") ? "ACTIVE" : known[0]);
}

/** หน้าชั้น · คืน null เมื่อไม่ได้เลือกแคมเปญ (ลิงก์ไม่มี c) */
export function CampaignLevel({ v, filters, go, compareLabel, onSeen, onList }) {
  const { c, s, a } = filters;
  const headRef = useRef(null);
  const row = v.rows.find((r) => r.key === c) ?? null;
  const cards = useMemo(() => (row ? v.cards.filter((card) => campaignGroupKey(card) === row.key) : []), [v.cards, row]);
  const tree = useMemo(() => campaignTree(cards, v.range, v.prevRange), [cards, v.range, v.prevRange]);
  const map = useMemo(() => moneyMap(cards, v.range), [cards, v.range]);
  const set = s ? tree.adsets.find((n) => n.key === s) ?? null : null;
  const adsOfSet = useMemo(() => (set ? nodeRows(set.cards, v.range, v.prevRange, adKeyOf, adNameOf) : tree.ads), [set, tree.ads, v.range, v.prevRange]);
  const ad = a ? adsOfSet.find((n) => n.key === a) ?? null : null;
  const level = a ? "ad" : s ? "adset" : "campaign";
  /* เจอชั้นนี้แล้ว → บอกหน้าให้เปิด/ตั้งชื่อ tab (ลิงก์ที่ส่งต่อมาก็ได้ tab เอง) */
  const found = Boolean(row && (!s || set) && (!a || ad));
  const label = found ? (ad ?? set ?? row).name : null;
  useEffect(() => { if (c && label) onSeen?.({ c, s: s ?? "", a: a ?? "", label }); }, [c, s, a, label, onSeen]);

  /* เปลี่ยนชั้น = เลื่อนขึ้นบนสุด + โฟกัสชื่อชั้น (คนใช้ screen reader รู้ว่าย้ายหน้าแล้ว) */
  useEffect(() => {
    if (!c) return;
    window.scrollTo?.({ top: 0 });
    headRef.current?.focus({ preventScroll: true });
  }, [c, s, a]);

  if (!c) return null;
  const setWord = levelLabel(row?.platform);
  const toList = () => go({ c: "", s: "", a: "", tab: "", fc: "", fs: "" });
  const toCampaign = () => go({ c, s: "", a: "" });
  const toSet = (key) => go({ c, s: key, a: "" });
  const toAd = (setKey, key) => go({ c, s: setKey ?? "", a: key });

  /* ไม่พบตามลิงก์ (เปลี่ยนช่วงวันแล้วชั้นนี้ไม่มีค่าแอด) — บอกตรงๆ + ทางกลับชั้นบน */
  const missing = !row ? ["แคมเปญนี้", toList, "กลับรายการแคมเปญ"]
    : s && !set ? [`${setWord}นี้`, toCampaign, "กลับหน้าแคมเปญ"]
    : a && !ad ? ["แอดนี้", s ? () => toSet(s) : toCampaign, s ? `กลับหน้า${setWord}` : "กลับหน้าแคมเปญ"] : null;
  if (missing) {
    return <section className="lv op" aria-labelledby="lv-missing-h">
      <div className="lv-missing"><h2 id="lv-missing-h" ref={headRef} tabIndex={-1}>ไม่มีค่าแอดของ{missing[0]}ในช่วงที่เลือก</h2>
        <p>ลองเปลี่ยนช่วงวันด้านบน หรือ</p><button type="button" className="lv-back" onClick={missing[1]}>{missing[2]}</button></div>
    </section>;
  }

  const noun = resultNounOf(row);
  const siblings = level === "campaign" ? v.rows : level === "adset" ? tree.adsets : adsOfSet;
  const at = siblings.findIndex((n) => n.key === (level === "campaign" ? c : level === "adset" ? s : a));
  const stepTo = (i) => {
    const key = siblings[i].key;
    /* ‹ › เลื่อนพี่น้อง = ใช้ tab เดิม (ไม่เปิดเพิ่มทีละอัน) */
    if (level === "campaign") go({ c: key, s: "", a: "" }, { replace: true });
    else if (level === "adset") go({ c, s: key, a: "" }, { replace: true });
    else go({ c, s, a: key }, { replace: true });
  };
  const stepWord = level === "campaign" ? "แคมเปญ" : level === "adset" ? setWord : "แอด";
  /* บอกชนิด + ต้นทาง แทนแถบเส้นทาง (ระบบ tab · สเปก 2026-12-11-campaign-tabs) — กดชื่อต้นทาง = เปิด tab นั้น */
  const up = (text, onClick) => <button type="button" className="lv-up" onClick={onClick}>{text}</button>;
  const context = level === "campaign" ? <span>แคมเปญ</span>
    : level === "adset" ? <><span>{setWord}ในแคมเปญ</span>{up(row.name, toCampaign)}</>
    : <><span>แอดใน</span>{set ? <>{up(set.name, () => toSet(set.key))}<span>ของ</span></> : <span>แคมเปญ</span>}{up(row.name, toCampaign)}</>;
  const top = <div className="lv-top"><div className="lv-navigation"><button type="button" className="lv-list-back" onClick={onList ?? toList}><ArrowLeft size={15} aria-hidden="true" />กลับรายการ{stepWord}</button><p className="lv-where">{context}</p></div><Stepper word={stepWord} at={at} count={siblings.length} onGo={stepTo} /></div>;
  const where = <><PlatformIcon channel={row.platform} size={14} /><span>{row.brand}</span><span>{row.platform}</span></>;

  if (level === "ad") return <AdLevel {...{ ad, row, set, setWord, noun, compareLabel, top, where, headRef }} />;
  if (level === "adset") return <AdsetLevel {...{ set, ads: adsOfSet, row, setWord, noun, compareLabel, top, where, headRef, onAd: (key) => toAd(set.key, key) }} />;

  /* ---------- ชั้นแคมเปญ ---------- */
  const budget = v.budgetFor(row);
  const perDay = budget?.daily_budget ?? (row.budget != null && row.series.days.length ? row.budget / daysInMonth(row.series.days[0]) : null);
  const node = { ...row, linkCtr: row.linkCtr, delta: row.delta };
  const delivery = campaignDeliveryOf(row);
  const settings = campaignSettings(row, budget, cards);
  return <section className="lv op" aria-labelledby="lv-h">
    {top}
    <LevelHeader id="lv-h" headRef={headRef} name={row.name} noun={noun} compareLabel={compareLabel} node={node}
      meta={<>{where}{delivery.key !== "unknown" && <Dot status={delivery} />}<span>{tree.hasAdsets ? `${tree.adsets.length} ${setWord}` : null}</span><span>{tree.ads.length} แอด</span></>}
      aside={row.platform === "Meta Ads" ? <Link className="lv-aside-link" to="/mkt/campaigns?panel=optimize">วิเคราะห์ใน Optimize แอด</Link> : null} />
    {tree.hasAdsets
      ? <MoneyMap map={map} noun={noun} setWord={setWord} onSet={toSet} onAd={toAd} />
      : <MoneyMap map={[{ key: "_", name: "แอดทั้งหมด", spend: row.spend, share: 1, cells: map.flatMap((m) => m.cells) }]} noun={noun} setWord={setWord} onAd={(_, key) => toAd(null, key)} />}
    <div className="lv-two">
      {tree.hasAdsets
        ? <NodeTable id="lv-sets-h" title={setWord} rows={tree.adsets} noun={noun} onOpen={(r) => toSet(r.key)} showAds />
        : <NodeTable id="lv-ads-h" title="แอด" showMedia rows={tree.ads} noun={noun} onOpen={(r) => toAd(null, r.key)} />}
      <SettingsList id="lv-set-h" title="การตั้งค่าแคมเปญ" items={settings} />
    </div>
    <DailyChart b={barsOf(row, perDay)} title="รายวัน" noun={noun} />
    <MoreNumbers node={row} />
  </section>;
}

/* ---------- ชั้นชุดโฆษณา ---------- */
function AdsetLevel({ set, ads, row, setWord, noun, compareLabel, top, where, headRef, onAd }) {
  const status = adsetStatus(ads);
  const id = set.cards.find((card) => card.ad_group_id)?.ad_group_id ?? null;
  return <section className="lv op" aria-labelledby="lv-h">
    {top}
    <LevelHeader id="lv-h" headRef={headRef} name={set.name} noun={noun} compareLabel={compareLabel} node={set}
      meta={<>{where}{status && <Dot status={status} />}<span>{pctWhole(set.share)} ของค่าแอดแคมเปญ</span><span>{ads.length} แอด</span></>} />
    <section className="lv-ads" aria-labelledby="lv-ads-h">
      <header className="lv-sec-head"><h3 id="lv-ads-h">แอดใน{setWord}นี้ <small>{ads.length}</small></h3></header>
      <ol className="lv-ad-grid">{ads.map((n) => <li key={n.key}><AdTile node={n} noun={noun} onOpen={() => onAd(n.key)} max={ads[0].spend} /></li>)}</ol>
    </section>
    <section className="lv-settings lv-settings--wide" aria-labelledby="lv-sset-h">
      <header className="lv-sec-head"><h3 id="lv-sset-h">การตั้งค่า{setWord}</h3>
        <p>กลุ่มเป้าหมาย การส่งโฆษณา และตำแหน่ง ยังไม่ได้ดึงจาก Meta — จะเติมในรอบถัดไป</p></header>
      <dl className="lv-kv lv-kv--row">
        <div><dt>ชื่อ</dt><dd>{set.name}</dd></div>
        <div><dt>id</dt><dd>{id ?? <span>ยังไม่ได้ดึงจาก Meta</span>}</dd></div>
        <div><dt>ช่วงที่มีค่าแอด</dt><dd>{span(set) ?? "—"}</dd></div>
        <div><dt>แคมเปญ</dt><dd>{row.name}</dd></div>
      </dl>
      <PendingSettings groups={ADSET_SETTING_GROUPS} />
    </section>
    <DailyChart b={barsOf(set)} title="รายวัน" noun={noun} />
    <MoreNumbers node={set} />
  </section>;
}

/** การ์ดแอดในชั้นชุด — ภาพ + ชื่อ + ตัวเลข 3 ช่อง + แถบสัดส่วนค่าแอด (ไม่มีคำตัดสิน) */
function AdTile({ node, noun, onOpen, max }) {
  return <article className="lv-ad" onClick={onOpen}>
    <div onClick={(e) => e.stopPropagation()}><CreativeMedia row={{ ...node, creative: node.name }} onPreview={onOpen} openLabel="เปิดดูแอดนี้" /></div>
    <h4><button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} title={node.name}>{node.name}</button></h4>
    <i className="lv-share" aria-hidden="true"><b style={{ width: `${(node.spend / Math.max(max, 1)) * 100}%` }} /></i>
    <dl>
      <div><dt>ค่าแอด</dt><dd>{fmtMoney(node.spend)}</dd></div>
      <div><dt>{costPerNoun(noun)}</dt><dd>{node.cpl == null ? "—" : fmtMoney(node.cpl)}</dd></div>
      <div><dt>CTR ลิงก์</dt><dd>{node.linkCtr == null ? "—" : fmtPct(node.linkCtr)}</dd></div>
    </dl>
  </article>;
}

/* ---------- ชั้นแอด ---------- */
function AdLevel({ ad, row, set, setWord, noun, compareLabel, top, where, headRef }) {
  const asset = ad.asset;
  const copy = asset?.copy ?? {};
  const links = postLinksOf(asset);
  const status = asset?.status ? adStatusOf(asset.status) : null;
  const format = asset?.format && asset.format !== "unknown" ? FORMAT_LABELS[asset.format] ?? asset.format : null;
  const info = [
    ["ข้อความโฆษณา", copy.primaryText ?? null],
    ["หัวข้อ", copy.headline ?? null],
    ["คำอธิบาย", copy.description ?? null],
    ["ปุ่ม", ctaText(copy.callToAction)],
    ["ลิงก์ปลายทาง", asset?.destinationUrl ? { href: asset.destinationUrl, text: asset.destinationUrl.replace(/^https?:\/\//, "") } : null],
    ...links.map((l) => [l.label, { href: l.url, text: "เปิดโพสต์" }]),
    ["รูปแบบ", format],
    ["id แอด", asset?.adId ?? (ad.cards.find((card) => card.ad_id)?.ad_id || null)],
    ["id ครีเอทีฟ", asset?.creativeId ?? null],
    ["ช่วงที่มีค่าแอด", span(ad)],
  ];
  const s = ad.series;
  return <section className="lv op" aria-labelledby="lv-h">
    {top}
    <LevelHeader id="lv-h" headRef={headRef} name={ad.name} noun={noun} compareLabel={compareLabel} node={ad}
      meta={<>{where}{status && <Dot status={status} />}{set && <span>{setWord} {set.name}</span>}<span>{pctWhole(ad.share)} ของค่าแอด{set ? setWord : "แคมเปญ"}</span></>} />
    <div className="lv-ad-split">
      <div className="lv-ad-media"><CreativeMedia row={{ ...ad, creative: ad.name }} full /></div>
      {/* ช่องที่ไม่มีค่ารวมเป็นบรรทัดเดียว — ไม่ขึ้น "ไม่มีข้อมูล" ทีละแถวจนเป็นกำแพง */}
      <SettingsList id="lv-adset-h" title="ตัวแอด" items={info.filter(([, v]) => v != null)}
        note={info.some(([, v]) => v == null) ? `ยังไม่มีจาก Meta: ${info.filter(([, v]) => v == null).map(([k]) => k).join(" · ")}` : null} />
    </div>
    <section className="lv-wear" aria-labelledby="lv-wear-h">
      <header className="lv-sec-head"><h3 id="lv-wear-h">ความถี่และ CTR รายวัน</h3><p>คนเดิมเห็นซ้ำแค่ไหน และยังคลิกอยู่ไหม</p></header>
      <Trend label="ความถี่" values={s.frequency} days={s.days} fmt={(n) => `${fmtNum(n, 2)}×`} />
      <Trend label="CTR" values={s.ctr} days={s.days} fmt={(n) => fmtPct(n)} />
    </section>
    <DailyChart b={barsOf(ad)} title="รายวัน" noun={noun} />
    <MoreNumbers node={ad} />
    <p className="lv-foot">อยู่ในแคมเปญ {row.name}</p>
  </section>;
}

/** แถวรายวันแบบแท่งเตี้ย + ค่าแรก → ค่าล่าสุด (ข้อเท็จจริง ไม่ระบายสีคำตัดสิน) */
function Trend({ label, values, days, fmt }) {
  const known = values.map((n, i) => [n, days[i]]).filter(([n]) => n != null);
  if (known.length < 2) return <div className="lv-trend"><b>{label}</b><span className="lv-trend-none">ข้อมูลไม่พอ</span></div>;
  /* สเกลระหว่างต่ำสุด–สูงสุด (ไม่เริ่มที่ 0) — ความถี่ 1.3 → 1.5 ต้องเห็นว่าขึ้น ไม่ใช่แท่งสูงเท่ากันหมด */
  const lo = Math.min(...known.map(([n]) => n)), hi = Math.max(...known.map(([n]) => n));
  const h = (n) => (hi > lo ? 20 + ((n - lo) / (hi - lo)) * 80 : 60);
  return <div className="lv-trend">
    <b>{label}</b>
    <span className="lv-trend-bars" aria-hidden="true">{values.map((n, i) => <i key={days[i]} style={{ height: n == null ? 0 : `${h(n)}%` }} title={n == null ? undefined : `${thaiDay(days[i])} · ${fmt(n)}`} />)}</span>
    <span className="lv-trend-ends">{fmt(known[0][0])} → <b>{fmt(known[known.length - 1][0])}</b></span>
  </div>;
}
