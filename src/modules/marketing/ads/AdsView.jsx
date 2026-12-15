import { StatusBadge } from "../../../foundation/design/controls.jsx";
import { useMemo } from "react";
import { useApp } from "../useMkt.jsx";
import { change } from "../adsOverview.js";
import { paceFlag, paceTone, trendPaceState } from "./paceEngine.js";
import { displayedBalance, fmtCompact, fmtInt, fmtMoney, fmtPct, fmtNum } from "../dash/charts/theme.js";
import { PlatformIcon } from "./PlatformIcon.jsx";
import { AdsWorkspace } from "./AdsWorkspace.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import { InfoTip } from "../ui/InfoTip.jsx";
import { PaceGauge } from "./PaceGauge.jsx";
import { StageFlow } from "./StageFlow.jsx";
import { CompareControl } from "../ui/CompareControl.jsx";
import { DateRangePicker } from "../ui/DateRangePicker.jsx";
import { RevenueBasisToggle } from "../ui/RevenueBasisToggle.jsx";
import { factsNeedFrom, isoDay } from "../adsScope.js";
import { useReportFilters } from "../ui/useReportFilters.js";
import { buildOverviewModel } from "./overviewModel.js";
import { useAdsData } from "./useAdsData.js";
import { GoalLine } from "../ui/GoalLine.jsx";
import { METRIC_LABEL, costPerNoun, trendOf } from "./glossary.js";

const fmtRoas = (value) => value == null ? "—" : `${fmtNum(value, 2)}×`;

const fmtMetric = (fmt, v) => {
  if (v == null) return "—";
  if (fmt === "money") return fmtMoney(v);
  if (fmt === "int") return fmtInt(v);
  if (fmt === "compact") return fmtCompact(v);
  if (fmt === "pct2") return fmtPct(v, 2);
  if (fmt === "pct1") return fmtPct(v, 2);
  if (fmt === "roas") return `${fmtNum(v, 2)}×`;
  if (fmt === "freq") return `${fmtNum(v, 2)}×`;
  return String(v);
};

/** การ์ดตัวชี้วัดหนึ่งใบ — สรุปไม่ได้ = ขีด พร้อมเหตุผล ไม่ใช่ศูนย์
    ใบที่มีข้อมูลกดได้ → เปิดกราฟรายวันเต็มตัวใต้กริด */
/* vsLabel = โหมดช่วงที่เลือก (อาร์ต 9 ธ.ค. 69 "ทำไมไม่เอาแบบหน้าแรก"): การ์ดขั้นหน้าตาเดียวกับเดือนนี้
   แต่ช่วงวันไม่มีเป้า → ไม่พูดเรื่องเป้า และเทียบกับ "ช่วงก่อนหน้า" แทน "เดือนก่อน" */
export function SalePipeline({ items, worstKey = null, row = false, title = true, goals = null, gauge = false, vsLabel = null, previousLabel }) {   // export ไว้ให้เทสระดับหน้าจอเรียกตรงได้
  const stages = gauge ? items.filter(item => !item.unsupported) : items;
  const cards = stages.map((it) => {
    const d = it.partial || it.previousPartial ? null : change(it.value, it.before);
    const { good, word: trendWord } = trendOf(d, it.sense === "lower" ? "lower" : "higher");   // < 5% = ทรงตัว (ตรวจรอบ 28 ก.ย.)
    /* ฐานเล็ก (ต่ำกว่า 10) — % แกว่งแรงจากส่วนต่างไม่กี่หน่วย อย่าให้สีตะโกน */
    const tiny = it.fmt === "int" && (it.value ?? 0) < 10 && (it.before ?? 0) < 10;
    const goal = vsLabel ? null : goals?.[it.key] ?? null;
    /* โหมด gauge (หน้า Overview): บนจอเหลือแค่ค่าของขั้น + จังหวะ — บริบทที่เหลือย้ายมาอยู่ในไอคอน i
       (อาร์ต 21 ก.ย. 69: "ข้อมูลไม่จำเป็นเยอะเกิน เอาไปอยู่ในไอคอน i เพื่ออธิบายแทน") */
    if (gauge) {
      // คนทักที่กรอกบางวันยังวัดยอดสะสมเทียบแผนถึงวันตัดยอดได้
      // ใช้แผนเดิมทั้งช่วง แต่ยังไม่ให้สีตัดสินหรือเทียบกับเดือนก่อน
      const hasGoal = it.value != null && goal?.state === "set";
      const preliminary = hasGoal && it.partial && it.key === "inquiries" && goal.expected > 0 && goal.pace != null;
      const showProgress = hasGoal && (!it.partial || preliminary);
      const paceValue = !showProgress ? null : goal.kind === "higher" ? goal.pace : goal.pct;
      const paceState = preliminary ? "unknown" : goal?.paceState;
      /* บริบทที่ไม่ใช้ตัดสินใจ อยู่ในไอคอน i (อาร์ต 21 ก.ย. 69: "ข้อมูลไม่จำเป็นเยอะเกิน") */
      const tip = [
        preliminary ? `ยอดที่กรอก ${fmtInt(it.value)} คน` : null,
        preliminary ? `แผนสะสม ${fmtNum(goal.expected)} คน` : null,
        showProgress && goal.pct != null ? `ทำได้ ${fmtPct(goal.pct)} ของเป้าเดือน` : null,
        it.sub,
      ].filter(Boolean);
      return (
        <div className="aw-metric ads-stage" key={it.key}>
          <div className="aw-metric-head ads-stage-head">
            <b><span className="ads-stage-name">{it.label}</span><InfoTip label={it.label} lines={tip} /></b>
          </div>
          <div className="aw-metric-body">
            <b className="aw-metric-num mono">{fmtMetric(it.fmt, it.value)}
              {goal?.target != null && <small> / {fmtMetric(it.fmt, goal.monthTarget ?? goal.target)}</small>}</b>
            {paceState && paceValue != null && <PaceGauge mini width={108} caption={preliminary ? "จากยอดที่กรอก" : ""} showValue={false} showState={false}
              kind={goal.kind ?? "higher"} title={`จังหวะ ${it.label}`}
              pace={{ value: paceValue, state: paceState, direction: goal.kind ?? "higher" }} />}
          </div>
          <div className="aw-metric-foot">
            {/* ขั้นที่ไม่มีค่าเลย = ประโยคเดียว (รีวิว UX 25 ก.ย.: เดิมไล่ "ยังไม่ตั้งเป้า · เทียบเดือนก่อนไม่ได้" ซ้ำทุกกล่อง) */}
            {it.value == null ? <span className="zinc">ยังไม่มีข้อมูล</span> : <>
            {paceValue != null
              ? <span className={preliminary ? "zinc" : goal.tone}>
                  <span className="sf-phrase">{preliminary ? "จังหวะเบื้องต้น" : "จังหวะ"} <b>{fmtPct(paceValue)}</b></span>
                  {!preliminary && <> <span className="sf-phrase">{goal.text}</span></>}
                </span>
              : vsLabel || it.partial ? null
              : goal?.target === 0 ? <span className="zinc">เป้าเป็นศูนย์ จึงไม่คิดเปอร์เซ็นต์</span>
              : goal?.state === "set" ? <span className="zinc">ยังไม่ถึงช่วงคำนวณจังหวะ</span>
              : <span className="zinc">{goal?.state === "nodata" ? "ยังไม่มีข้อมูล" : "ยังไม่ตั้งเป้า"}</span>}
            {/* ดีขึ้น/แย่ลงเทียบเดือนก่อน (อาร์ตขอ 21 ก.ย. ค่ำ) — ฐานเล็ก/เทียบไม่ได้ = สีจาง ไม่ตะโกน */}
            {/* บอกทิศเป็นคำ แล้วค่อยตัดสิน — แบบเดียวกับกล่อง ROAS/%Ads (อาร์ต 9 ธ.ค. 69) · ฐานเล็ก = คำตัดสินสีจาง */}
            {it.partial ? <span className="zinc">{it.coverage ?? "เฉพาะวันที่มีข้อมูล"}</span>
              : d == null ? <span className="ads-muted">เทียบ{vsLabel ?? "เดือนก่อน"}ไม่ได้</span>
              : <span className="zinc"><span className="sf-phrase">{d === 0 ? "เท่ากับ" : d > 0 ? "สูงกว่า" : "ต่ำกว่า"}{vsLabel ?? "เดือนก่อน"}</span>{" "}
                  <span className="sf-phrase">{fmtNum(Math.abs(d), 2)}%{trendWord && <> · <b className={tiny || good == null ? "ads-muted" : good ? "ads-good" : "ads-over"}>{trendWord}</b></>}</span>
                  {tiny && <span className="sf-phrase"> · ฐานเล็ก</span>}</span>}</>}
          </div>
        </div>
      );
    }
    return (
      <div className="ads-pipe-item" key={it.key}>
        <span className="ads-pipe-label">{it.label}</span>
        <b className="mono">{fmtMetric(it.fmt, it.value)}</b>
        <span className="ads-pipe-delta">
          {d == null ? (
            <span className="ads-muted">เทียบไม่ได้</span>
          ) : (
            <span className={tiny || good == null ? "ads-muted" : good ? "ads-good" : "ads-over"}>
              {d >= 0 ? "▲" : "▼"} {fmtNum(Math.abs(d), 2)}%{trendWord ? ` ${trendWord}` : ""}{tiny ? " · ฐานเล็ก" : ""}
            </span>
          )}
        </span>
        {it.conv != null ? (
          <span className={`ads-pipe-conv ${worstKey === it.key ? "ads-pipe-conv--worst" : ""}`}>
            {fmtPct(it.conv, 0)} จากขั้นก่อน{worstKey === it.key ? " · คอขวด" : ""}
          </span>
        ) : it.convPlaceholder ? (
          <span className="ads-pipe-conv">{it.convPlaceholder}</span>
        ) : null}
        {it.sub && <span className="ads-pipe-sub">{it.sub}</span>}
        {goal && <GoalLine metric={it.key} goal={goal} />}
      </div>
    );
  });
  if (gauge) return <StageFlow items={stages} cards={cards} worstKey={worstKey}
    previousLabel={previousLabel ?? vsLabel ?? "เดือนก่อน"}/>;
  return <div className={`ads-pipe ${row ? "ads-pipe--row" : ""}`}>
    {!row && title && <span className="ads-pipe-title">Sale pipeline</span>}
    {cards}
  </div>;
}

/* "พอดีงบ" ใช้เฉพาะเมื่อคาดสิ้นเดือนห่างงบไม่เกิน 5% — เดิมต่ำกว่างบเท่าไรก็ขึ้น "พอดีงบ"
   (ตรวจ 10 พ.ย.: Google คาดใช้ ฿7,426 จากงบ ฿27,300 แต่ขึ้น "คาดพอดีงบ · เหลือ ฿19,873") */
const FIT_BUDGET_BAND = 0.05;
function forecastNote(pace, budget) {
  if (pace.forecastOver == null) return `คาดสิ้นเดือน ${fmtMoney(pace.forecast)}`;
  if (pace.forecastOver > 0) return `คาดเกินงบ ${fmtMoney(pace.forecastOver)}`;
  const fits = budget > 0 && -pace.forecastOver <= budget * FIT_BUDGET_BAND;
  return `${fits ? "คาดพอดีงบ" : "คาดใช้ไม่ถึงงบ"} · เหลือ ${fmtMoney(-pace.forecastOver)}`;
}

/* ประโยคจังหวะต้องพูดสถานะเดียวกับหน้าปัด (ตรวจ 10 ธ.ค. 69: หน้าปัด 103% "ตามแผน" แต่ประโยค "ใช้เร็วกว่าจังหวะ" สีเตือน)
   ในเขตตามแผน (85–110%) = "ตามจังหวะ" + ต่างเท่าไรในวงเล็บ · นอกเขตจึงพูดเร็ว/ช้ากว่าจังหวะ · สีตามโทนหน้าปัด */
function paceSentence(state, vsPace) {
  const amount = fmtMoney(Math.abs(vsPace));
  if (state === "ontrack") return { head: "ตามจังหวะ", detail: vsPace === 0 ? null : `(${vsPace > 0 ? "เร็วกว่า" : "ช้ากว่า"} ${amount})`, cls: "ads-good" };
  const fast = vsPace > 0;
  return { head: `${fast ? "ใช้เร็วกว่าจังหวะ" : "ใช้ช้ากว่าจังหวะ"} ${amount}`, detail: null, cls: fast && (state === "warn" || state === "bad") ? "ads-over" : "" };
}

const thDay = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" });


/* ---------- การ์ดแพลตฟอร์ม (รื้อ 9 ธ.ค. 69 · อาร์ต "รื้อได้เต็มที่ · ไม่เอาดูรายละเอียด · 6 ตัวชี้วัด · 4 แคมเปญ") ----------
   เดิม: หน้าปัดใหญ่ลอยครึ่งขวาที่ว่าง · facts คอลัมน์เดียวยาว · ป้าย/คำสถานะ/ประโยคเงินพูดเรื่องเดียวกันสามที่ · ตัวชี้วัดกับแคมเปญซ่อนในส่วนพับ
   ใหม่ (อ่านบนลงล่าง): ใช้ไป/งบ → แถบงบเต็มความกว้าง (ภาษาเดียวกับการ์ดยอดหัวหน้า: ขีดน้ำเงิน = ควรใช้ถึง) → ประโยคเงินประโยคเดียว
   → facts หลายคอลัมน์ → ตัวชี้วัด 6 ตัวเป็นแถบเดียว · ทุกอย่างเห็นเลย ไม่มีปุ่มกาง
   รอบ 2 (อาร์ต): ลบรายการแคมเปญ (ดูที่หน้าแคมเปญ) · เอาหน้าปัดครึ่งวงกลมกลับ อยู่ขวาของตัวเลข+แถบ ไม่ลอยกลางที่ว่างแบบเดิม */

/** ตัวชี้วัดชุดเดียวกันทั้งสองโหมด — ป้ายบนเลขล่าง แบ่งด้วยเส้นบาง
    ว่างทุกช่อง (ไฟล์ Google มีแค่ค่าแอด) → บรรทัดเดียวแทนขีด "—" 6 ช่อง (ตรวจ 10 ธ.ค. 69) */
function ChannelMetrics({ items, channel, partial }) {
  if (partial) return <p className="ch-note">{channel} มีบางวันที่บันทึกเฉพาะค่าแอด จึงสรุปผลทั้งช่วงไม่ได้</p>;
  if (items.every(([, value]) => value === "—")) return <p className="ch-note">{channel} มีเฉพาะค่าแอด</p>;
  return <dl className="ch-metrics">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="mono">{value}</dd></div>)}</dl>;
}

/* ชื่อผลลัพธ์ของแพลตฟอร์ม — ChatGPT ใช้ชื่อเหตุการณ์ที่ตั้งไว้ (Conversions) ไม่ใช่ "ลีด" */
const resultNameOf = (c) => c.resultLabel === "การสนทนาผ่านข้อความที่เริ่มต้น" ? "แชท" : c.resultLabel || null;

const deliveryMetrics = (c) => {
  const d = c.delivery ?? {};
  /* ROAS (Meta) = รายได้ที่ Meta เห็น — ใช้กับการ์ด Meta เท่านั้น · แพลตฟอร์มอื่นขึ้นเมื่อแพลตฟอร์มส่งรายได้มา
     (ตรวจ 10 ธ.ค. 69: การ์ด Google / ChatGPT ขึ้น "ROAS (Meta) —") */
  const roas = c.key === "Meta Ads" ? [[METRIC_LABEL.roasMeta, fmtRoas(c.roas)]]
    : c.roas != null ? [[`ROAS (${c.key.replace(/ Ads$/, "")})`, fmtRoas(c.roas)]] : [];
  const result = resultNameOf(c);
  return [
    ...roas,
    [result ? costPerNoun(result) : "CPL", c.cpl != null ? fmtMoney(c.cpl) : "—"],
    [METRIC_LABEL.ctrAll, d.ctr != null ? fmtPct(d.ctr, 2) : "—"],
    ["CPC", d.cpc != null ? fmtMoney(d.cpc) : "—"],
    ["CPM", d.cpm != null ? fmtMoney(d.cpm) : "—"],
    ["ความถี่", d.frequency != null ? `${fmtNum(d.frequency, 2)}×` : "—"],
  ];
};

function ChannelHead({ c, flag }) {
  return (
    <div className="ads-chan-head">
      <span className="ads-chan-name"><PlatformIcon channel={c.key} size={15} /><b>{c.key}</b></span>
      {flag}
    </div>
  );
}

/* การ์ดแพลตฟอร์มโหมด "ช่วงที่เลือก": ยอดของช่วงล้วน ไม่มีงบ/จังหวะรายเดือน (ไม่มีความหมายกับช่วงสั้น) — โครงเดียวกับโหมดเดือน */
function ChannelCardRange({ c, real = false }) {
  const metrics = [["ยอดขาย", c.revenue == null ? "—" : fmtMoney(c.revenue)], [resultNameOf(c) ?? METRIC_LABEL.result, c.leads == null ? "—" : fmtInt(c.leads)], ...deliveryMetrics(c)];
  if (!real) metrics.push(["%Ads (Meta)", c.pctAds != null ? fmtPct(c.pctAds, 2) : "—"]);
  return (
    <div className="ads-chan-card ch-card">
      <ChannelHead c={c} flag={<span className="ads-badge ads-badge--zinc">ช่วงที่เลือก</span>} />
      <div className="ch-hero">
        <span className="ch-hero-label">ค่าแอดในช่วงนี้</span>
        <b className="aw-metric-num mono">{c.spend == null ? "—" : fmtMoney(c.spend)}</b>
      </div>
      <ChannelMetrics items={metrics} channel={c.key} partial={c.partialDelivery} />
      <p className="ch-note">ดูงบและจังหวะได้ในช่วง “เดือนนี้”</p>
    </div>
  );
}

/** real = ข้อมูลจริง: ไม่แสดง %Ads (Meta) — Meta แทบไม่เห็นยอดขายของธุรกิจทักแชท ตัวเลขนี้ขึ้น 130% ข้าง %Ads จริง 24% ทำคนงง (ทดสอบแบบผู้ใช้จริง 27 ก.ย.) */
export function ChannelCard({ c, monthView = true, real = false, asOfText: pageAsOf = "วันนี้" }) {    // export ให้เทสระดับหน้าจอเรียกตรงได้
  if (!monthView) return <ChannelCardRange c={c} real={real} />;
  const ratio = c.pace.used != null && c.pace.expected > 0 ? c.pace.used / c.pace.expected : null;
  const state = trendPaceState({ ratio, direction: "spend", overTarget: c.pace.remaining != null && c.pace.remaining < 0 });
  const tone = paceTone(state);
  const flag = paceFlag(state, "spend");
  /* ข้อมูลจากไฟล์ค้าง → จังหวะคิดถึงวันที่ไฟล์มี ป้ายวันที่ต้องตรงกับเลขที่ใช้คิด (ตรวจ 10 พ.ย.) */
  const asOfText = c.dataThrough ? thDay(c.dataThrough) : pageAsOf;
  const shouldLabel = asOfText === "วันนี้" ? "ควรใช้วันนี้" : `ควรใช้ถึง ${asOfText}`;
  const hasBudget = c.budget != null && c.pace.used != null;
  const balance = c.pace.remaining == null ? null : displayedBalance(c.budget, c.spend);
  return (
    <div className="ads-chan-card ch-card">
      {/* ป้ายข้อมูลค้างอยู่ในหัวการ์ด — เดิมเป็นบรรทัดใต้หัว ดันการ์ด Google ต่ำกว่าใบข้าง ๆ (ตรวจ 10 ธ.ค. 69) · เหตุผลเต็มอยู่ใน title + ปุ่ม i ของงบ */}
      <ChannelHead c={c} flag={<>
        {c.dataThrough && <span className="ads-chan-stale" title={`ยังไม่ได้อัปโหลดไฟล์วันหลัง ${thDay(c.dataThrough)}`}>ข้อมูลถึง {thDay(c.dataThrough)}</span>}
        {flag && <StatusBadge className="aw-flag" tone={flag.tone}>{flag.text}</StatusBadge>}
      </>} />

      <div className="ch-top">
      <div className="ch-top-main">
      <div className="ch-hero">
        <span className="ads-chan-num">
          <b className="aw-metric-num mono">{c.spend == null ? "—" : fmtMoney(c.spend)}{c.budget != null && <small> / {fmtMoney(c.budget)}</small>}</b>
          {/* ข้อมูลจริง: งบมาจากเป้าเดือนของระบบขาย ตั้งรายแพลตฟอร์ม (หรือ % ของงบโฆษณา) · ข้อมูลสาธิต: แบ่งจากงบแบรนด์ตามสัดส่วนเดิม */}
          <InfoTip label={`งบ ${c.key}`} lines={[
            real
              ? (c.budget != null ? `งบที่ตั้งให้ ${c.key} ในเป้าเดือนของระบบขาย` : `ยังไม่ได้ตั้งงบ ${c.key} ในเป้าเดือนของระบบขาย`)
              : (c.budget != null ? "งบแพลตฟอร์ม = แบ่งจากงบของแบรนด์ตามสัดส่วนแผนก่อนหน้า ไม่ใช่งบที่ตั้งรายแพลตฟอร์ม" : "ยังไม่ตั้งงบแบรนด์ จึงยังแบ่งงบให้แพลตฟอร์มนี้ไม่ได้"),
            c.pace.used != null ? `ใช้ไป ${fmtPct(c.pace.used)} ของงบ` : null,
            c.dataThrough ? `ข้อมูลจากไฟล์มีถึง ${thDay(c.dataThrough)} · คิดจังหวะถึงวันนั้น` : null,
          ]}/>
        </span>
      </div>

      {/* แถบงบเอาออก 10 ธ.ค. 69 — พูดเรื่องเดียวกับหน้าปัด (อาร์ต "แก้ตามที่เสนอทั้งหมด") · หน้าปัดอยู่ต่อตามที่อาร์ตขอคืน 9 ธ.ค. */}
      {!hasBudget && <p className="ch-note">ยังไม่ตั้งงบช่องทางนี้</p>}

      {/* ประโยคเงินประโยคเดียว: สถานะเดียวกับหน้าปัด · คาดสิ้นเดือน */}
      {hasBudget && c.pace.vsPace != null && (() => {
        const say = paceSentence(state, c.pace.vsPace);
        return <p className={`aw-decide aw-decide--left ch-decide ${tone}`}>
          <b className={say.cls}>{say.head}</b>{say.detail && <span className="ch-decide-detail"> {say.detail}</span>}
          <span className="ch-decide-sep"> · </span><span className="ch-decide-note">{forecastNote(c.pace, c.budget)}</span>
        </p>;
      })()}
      </div>
      {/* หน้าปัดครึ่งวงกลมแบบเดิม (อาร์ตขอคืน) — % ของงบที่ควรใช้ พูดที่นี่ที่เดียว */}
      {hasBudget && ratio != null && state !== "unknown" && (
        <div className="ch-gauge">
          <PaceGauge width={178} kind="spend" title="จังหวะใช้งบ" caption={`ของงบที่ควรใช้ถึง${asOfText === "วันนี้" ? "" : " "}${asOfText}`}
            pace={{ value: ratio, state, direction: "spend" }}/>
        </div>
      )}
      </div>

      {hasBudget && (
        <dl className="aw-facts ch-facts">
          <div><dt>{shouldLabel}</dt><dd>{fmtMoney(c.pace.expectedSpend)}</dd></div>
          {/* ติดลบ = ใช้เกินงบ — เดิมขึ้น "งบคงเหลือ ฿-7,780.32" (ชุด C ข้อ 13) */}
          <div><dt>{balance < 0 ? "ใช้เกินงบ" : "งบคงเหลือ"}</dt><dd>{balance != null ? fmtMoney(Math.abs(balance)) : "—"}</dd></div>
          <div><dt>คาดใช้สิ้นเดือน</dt><dd>{c.pace.forecast != null ? fmtMoney(c.pace.forecast) : "—"}</dd></div>
          <div><dt>เฉลี่ย/วัน</dt><dd>{c.pace.average != null ? fmtMoney(c.pace.average) : "—"}</dd></div>
          <div><dt>เหลือเวลา</dt><dd>{c.pace.daysLeft != null ? `${c.pace.daysLeft} วัน` : "—"}</dd></div>
          {!real && <div><dt>%Ads (Meta)</dt><dd>{c.pctAds != null ? fmtPct(c.pctAds, 2) : "—"}</dd></div>}
        </dl>
      )}

      <ChannelMetrics items={deliveryMetrics(c)} channel={c.key} partial={c.partialDelivery} />
    </div>
  );
}


export function AdsView() {
  const { data, inBrandScope, brandFilter, updateAdsControl, toast } = useApp();
  const todayLocal = isoDay(new Date());
  /* ตัวกรองอยู่ในลิงก์และใช้ร่วมกับหน้าแคมเปญ/Creative (useReportFilters) */
  const [filters, setFilters] = useReportFilters();
  const ads = useAdsData({ needFrom: factsNeedFrom(filters, todayLocal) });   // โหลดเท่าช่วงที่เลือก + ช่วงเทียบ
  const { period, compare, channel, basis: revenueBasis } = filters;
  const setCompare = (next) => setFilters({ compare: next });
  const setChannel = (next) => setFilters({ channel: next });
  const setRevenueBasis = (next) => setFilters({ basis: next });

  const v = useMemo(() => buildOverviewModel({ data, ads, inBrandScope, brandFilter, filters }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, ads.cards, ads.mockFallback, ads.source, ads.pilot?.summary, ads.sales, ads.salesGoals, inBrandScope, brandFilter, filters]);

  const shownFrom = isoDay(new Date(v.range.start));
  const shownTo = v.range.end > v.range.start ? isoDay(new Date(new Date(v.range.end).getTime() - 1)) : shownFrom;   // ช่วงว่าง = วันเริ่ม
  const changeRange = ({ period: nextPeriod, from, to }) => setFilters({ period: nextPeriod, from, to });

  return <AdsWorkspace v={v} ads={ads} todayOnly={period === "today"} selected={filters.brand === "all" ? null : filters.brand} onSelect={(id) => setFilters({ brand: id ?? "all" })} ChannelCard={ChannelCard} SalePipeline={SalePipeline} settings={data.settings} updateAdsControl={updateAdsControl} toast={toast} controls={<>
    <RevenueBasisToggle value={revenueBasis} onChange={setRevenueBasis} />
    <Dropdown size="roomy" label="ช่องทาง" options={[["all", "ทั้งหมด"], ...v.channelList.map((item) => [item, item])]} value={channel} onChange={setChannel} />
    <CompareControl size="roomy" period={period} value={compare} onChange={setCompare} />
    {/* ช่วงวันอยู่ท้ายแถว — ตัวกรองชิดขวา ตัวที่ใช้บ่อยสุดอยู่ริมสุด (อาร์ต 9 ธ.ค. 69) */}
    <DateRangePicker size="roomy" period={period} from={shownFrom} to={shownTo} max={todayLocal} through={v.cutoff} onChange={changeRange} />
  </>} />;
}
