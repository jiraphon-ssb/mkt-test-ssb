import { StatusBadge } from "../../../foundation/design/controls.jsx";
import { isoDay } from '../adsScope.js';
import { useId, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowDown, ChartNoAxesCombined, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Gauge, Info, ListChecks, Target, Wallet } from 'lucide-react';
import { BrandMark } from './BrandMark.jsx';
import { displayedBalance, fmtMoney, fmtPct, fmtNum } from '../dash/charts/theme.js';
import { change, share, spendBasisNote, spendBasisTitle } from '../adsOverview.js';
import './adsWorkspace.css';
import { WorkspaceTrends } from './WorkspaceTrends.jsx';
import { AdsControlCenter } from './AdsControlCenter.jsx';
import { fmtTarget } from '../ui/GoalLine.jsx';
import { AdsSourceNotice } from './AdsSourceControl.jsx';
import { adsErrorText } from './adsSyncMessages.js';
import { PaceGauge } from './PaceGauge.jsx';
import { RevenueTrace } from './RevenueTrace.jsx';
import { useMediaQuery } from '../ui/useMediaQuery.js';
import { paceFlag, paceLabel, paceReason, paceTone } from './paceEngine.js';
import { byUrgency, decideLine } from './overviewActions.js';
import { DataPending, isDataPending } from './DataPending.jsx';
import { costPerNoun, trendOf } from './glossary.js';
import { metricText } from '../campaigns/campaignInsights.js';
import { REVENUE_LABEL } from './salesOverview.js';

/* ป้ายมุมการ์ด — ระบบเดียวทั้งหน้า (hero · งบ · กล่องตัวชี้วัด) ตระกูลเดียวกับ "หล่นแรงสุด" ของ funnel */
const Flag = ({ flag }) => flag ? <StatusBadge className="aw-flag" tone={flag.tone}>{flag.text}</StatusBadge> : null;

const money = n => n == null ? '—' : fmtMoney(n);
const pct = n => n == null ? '—' : fmtPct(n, 2);

const pace = n => n == null ? '—' : `${fmtNum(n * 100, 2)}%`;
/* หน้าปัด (รื้อ UI 9 ธ.ค. 69 · mockup ที่อาร์ตอนุมัติ): หน้าปัดใหญ่มีอันเดียว = จังหวะทำยอด (คำถามแรกของหน้า)
   ที่เหลือ (ROAS · %Ads · งบ · funnel) เป็นหน้าปัดเล็กขนาดเท่ากันทุกอัน — ไม่มีอันไหนแย่งความสนใจกันเอง */
const GAUGE_W = 340;
const MINI_W = 108;   // เท่ากับหน้าปัดของขั้น funnel — หน้าปัดเล็กทั้งหน้าขนาดเดียว

/* จังหวะแบบย่อในฝั่งซ้าย — 1 บรรทัดต่อ 1 เรื่อง (ยอด · ค่าแอด) ดูปราดเดียวว่าเรื่องไหนหลุด
   ใช้ Pace Engine ตัวเดียวกับการ์ดยอดขายและตารางแบรนด์ คำกับสีจึงตรงกันทั้งหน้า */
/* กล่องตัวชี้วัดของการ์ดประสิทธิภาพ — ตัวเลขกับเป้าอยู่ซ้าย หน้าปัดอยู่ขวาเสมอ
   หน้าปัดเป็นเจ้าของ "ทำได้กี่ %" และคำสถานะแต่ผู้เดียว บรรทัดซ้ายบอกแค่เป้า (เดิมพูดซ้ำสามรอบ
   และหน้าปัดสองอันลอยคนละระดับเพราะข้อความข้างบนยาวไม่เท่ากัน) */
/* item = แถวจาก pipeline (มี value/before/sense) ไว้บอกดีขึ้น/แย่ลงเทียบเดือนก่อน (อาร์ตขอ 21 ก.ย. ค่ำ)
   sense "lower" = ยิ่งน้อยยิ่งดี (%Ads) — ลูกศรลงต้องแปลว่าดีขึ้น ไม่ใช่แย่ลง */
/* ฐานยอดขาย 3 แบบ (ปุ่ม ยอดขาย · รวม/ลูกค้าใหม่/ลูกค้าเก่า) — ชื่อเดียวกันทั้งหน้า */
const TARGET_LABEL = { total: 'เป้าทั้งเดือน', new: 'เป้าลูกค้าใหม่', old: 'เป้าลูกค้าเก่า' };
const funnelLabel = (real, basis) => real && (basis === 'new' || basis === 'old')
  ? <><span className="ui-separator"> · </span><span className="ui-line">{basis === 'new' ? 'ลูกค้าใหม่' : 'ลูกค้าเก่า'} ยกเว้นคนทัก</span></> : null;

/* ยอดขายยังไม่มา = บอกเหตุผล ไม่ใช่ขีดเปล่า — ใช้ทั้งเดือนนี้และช่วงที่เลือก */
const noSales = (row) => row?.splitIncomplete ? 'ข้อมูลยอดขายแยกกลุ่มไม่ครบ' : row?.incomplete ? 'ข้อมูลยอดขายไม่ครบ' : row?.salesSource === 'waiting' ? 'รอเชื่อมแหล่งข้อมูล' : row?.salesSource === 'none' ? 'ยังไม่มีข้อมูลยอดขาย' : null;

/* vsLabel = โหมดช่วงที่เลือก: ไม่มีเป้า → ไม่พูดเรื่องเป้า · เทียบกับช่วงก่อนหน้าแทนเดือนก่อน */
function ScopeNote({ head, month = false }) {
  const result = head.selectedChannel;
  const messages = [];
  if (head.splitIncomplete) messages.push(`${head.splitExcluded?.join(' · ') || head.name} มีข้อมูลลูกค้าใหม่และเก่าไม่ครบ ดูยอดทั้งหมดได้ที่ “รวม”`);
  if (head.excludedNoData?.length) messages.push(`ข้อมูลยอดขายไม่ครบสำหรับ ${head.excludedNoData.join(' · ')} จึงยังไม่สรุปยอดรวมและผลตอบแทน`);
  else if (head.incomplete) messages.push(`ข้อมูลยอดขายไม่ครบสำหรับ ${head.name} จึงยังไม่สรุปยอดรวมและผลตอบแทน`);
  if (!month && head.excludedWaiting?.length) messages.push(`ยอดขายและผลตอบแทนยังไม่รวม ${head.excludedWaiting.join(' · ')} ที่รอเชื่อมระบบขาย`);
  if (head.incompleteAds) messages.push('ค่าแอดบางบัญชียังไม่ครบ จึงงดคำนวณผลตอบแทนและการใช้จ่ายเทียบงบ');
  if (head.foreignCurrency) messages.push('ค่าแอดมีสกุลอื่น จึงเทียบกับยอดขายสกุลบาทไม่ได้');
  if (month && head.targetExcluded?.length) messages.push(head.partialTarget
    ? `ยอดขายรวมทุกแบรนด์ แต่การเทียบเป้าและจังหวะยอดไม่รวม ${head.targetExcluded.join(' · ')} เพราะยังไม่มีเป้ากลุ่มนี้`
    : `ยังไม่มีเป้ายอดขายกลุ่มนี้ของ ${head.targetExcluded.join(' · ')}`);
  if (month && head.budgetExcluded?.length) messages.push(`งบไม่ครบสำหรับ ${head.budgetExcluded.join(' · ')}`);
  if (!result && !messages.length) return null;
  return <section className={`aw-panel aw-scope${result ? '' : ' aw-scope-note'}`} aria-label="ขอบเขตตัวเลข">
    {result && <>
      <h2 className="aw-section-label">{result.channel}</h2>
      <dl>
        <div><dt>ค่าแอด</dt><dd>{metricText('spend', result.spend, result.currency)}</dd></div>
        <div><dt>{result.label}</dt><dd>{metricText('leads', result.leads)}</dd></div>
        <div><dt>{costPerNoun(result.label)}</dt><dd>{metricText('cpl', result.cpl, result.currency)}</dd></div>
      </dl>
      {result.mixedCurrency && <p>มีหลายสกุลเงิน จึงไม่รวมค่าแอด</p>}
      {(result.unverified || result.mixedEvents) && <p>ประเภทผลลัพธ์ต่างกันหรือยังยืนยันไม่ได้ จึงไม่รวมจำนวนและต้นทุนต่อผลลัพธ์</p>}
      <p>ยอดขาย งบ ROAS และ %Ads รวมทุกช่องทาง</p>
    </>}
    {messages.map((text) => <p key={text}><Info size={16} aria-hidden="true"/>{text}</p>)}
  </section>;
}

/* separateGoal = เป้าตั้งบนฐานธุรกิจคนละฐานกับตัวเลขใหญ่ (เช่น ดู "รวม" แต่เป้า TEAMDEE เป็นลูกค้าใหม่)
   goal ที่ส่งมาตอนนั้นเป็นจังหวะของฐานธุรกิจ — หน้าปัดกับบรรทัด pace ต้องบอกฐานเสมอ และตัวเลขใหญ่ไม่ติด "/ เป้า" */
function Metric({ name, sub, value, goal, metric, empty, item, vsLabel = null, separateGoal = false, goalBasis = null, goalValue = null }) {
  const kind = goal?.kind ?? (metric === 'pctAds' ? 'rate_lower' : 'rate_higher');
  const tone = paceTone(goal?.paceState);
  const d = item ? change(item.value, item.before) : null;
  const { good, word: trendWord } = trendOf(d, item?.sense ?? (metric === 'pctAds' ? 'lower' : 'higher'));   // < 5% = ทรงตัว (ตรวจรอบ 28 ก.ย.)
  const flag = empty ? null : paceFlag(goal?.paceState, kind);
  return <div className="aw-metric">
    <div className="aw-metric-head">
      <div><b>{name}</b>{sub && <small>{sub}</small>}</div>
      {flag && <Flag flag={flag}/>}
    </div>
    <div className="aw-metric-body">
      {/* ค่าจริง / เป้า แบบเดียวกับ funnel (อาร์ตเคาะ 21 ก.ย. ค่ำ) — คง ≥/≤ ไว้ ไม่งั้น %Ads ที่เป็นเพดานจะอ่านกลับทาง */}
      <b className="aw-metric-num">{value}{!empty && !separateGoal && goal?.target != null && <small> / {kind === 'rate_lower' ? '≤' : '≥'} {fmtTarget(metric, goal.target)}</small>}</b>
      {!empty && goal?.paceState && <PaceGauge mini width={MINI_W} caption="" kind={kind} showValue={false} showState={false}
        pace={{ value: goal.pct, state: goal.paceState, direction: kind }} title={separateGoal ? `${name} เกณฑ์${goalBasis} เทียบ${kind === 'rate_lower' ? 'เพดาน' : 'เป้า'}` : `${name} เทียบเป้า`}/>}
    </div>
    {/* สองประโยคเต็ม มีประธานครบ (direct-labeling) — เป้าย้ายขึ้นตัวเลขใหญ่แล้ว บรรทัดนี้ไม่พูดซ้ำ */}
    <div className="aw-metric-foot">
      {empty ? <span className="ads-muted">{empty}</span> : <>
        {vsLabel ? null : separateGoal
          ? <>
            {item?.before != null && <span className="zinc">เดือนก่อน <b>{fmtTarget(metric, item.before)}</b></span>}
            {goal?.pct != null && <span className="aw-business-pace">
              <span className="zinc">เกณฑ์{goalBasis} </span><b>{fmtTarget(metric, goalValue)}</b>
              <span className="zinc"> · {kind !== 'rate_lower' && 'ทำได้ '}</span><b className={tone}>{pace(goal.pct)}</b> <span className="zinc">{kind === 'rate_lower' ? 'ของเพดาน' : 'ของเป้า'}</span>
              <span className="aw-verdict"><span className="zinc"> · </span><span className={tone}>{paceLabel(goal.paceState, kind, goal.pace)}</span></span>
            </span>}
          </>
          : goal?.pct == null
          ? <span className="zinc">{goal?.target === 0 ? 'เป้าเป็นศูนย์ จึงเทียบไม่ได้' : goal?.target != null ? 'ข้อมูลยังไม่ครบ' : 'ยังไม่ตั้งเป้า'}</span>
          : <span>
            {kind !== 'rate_lower' && <span className="zinc">ทำได้ </span>}
            <b className={tone}>{pace(goal.pct)}</b> <span className="zinc">{kind === 'rate_lower' ? 'ของเพดาน' : 'ของเป้า'}</span>
            <span className="aw-verdict"><span className="zinc"> · </span><span className={tone}>{paceLabel(goal.paceState, kind, goal.pace)}</span></span>
          </span>}
        {d == null ? <span className="ads-muted">เทียบ{vsLabel ?? 'เดือนก่อน'}ไม่ได้</span>
          : <span className="zinc">
            {d === 0 ? 'เท่ากับ' : d > 0 ? 'สูงกว่า' : 'ต่ำกว่า'}{vsLabel ?? 'เดือนก่อน'} <span className="ui-unit">{fmtNum(Math.abs(d), 2)}%</span>
            {trendWord && <span className="aw-verdict"><span> · </span><b className={good == null ? 'ads-muted' : good ? 'ads-good' : 'ads-over'}>{trendWord}</b></span>}
          </span>}
      </>}
    </div>
  </div>;
}

/* ตัวเลขหลักยึดกลุ่มที่เลือก เกณฑ์ของแบรนด์จะแสดงแยกเฉพาะเมื่อใช้ยอดคนละกลุ่ม */
function BusinessRates({ head, business, month }) {
  if (!business || !head.businessRates || head.incomplete || head.splitIncomplete) return null;
  const { roas, pctAds } = head.businessRates;
  const mixed = business.basis === 'mixed';
  return <aside className="aw-business" aria-label="เกณฑ์ธุรกิจ">
    <div>
      <strong>เกณฑ์ธุรกิจ</strong>
      <span>{mixed ? 'ยอดลูกค้าใหม่' : REVENUE_LABEL[business.basis]}</span>
      {mixed && <span>JUNTAKARN ใช้ยอดรวม</span>}
    </div>
    {head.adsBase == null ? <span>ข้อมูลยอดขายแยกกลุ่มไม่ครบ</span> : <>
      <div><span>ROAS <b>{fmtTarget('roas', roas)}</b></span>
        {month && business.roas != null && <span>เป้า ≥ {fmtTarget('roas', business.roas)}</span>}</div>
      <div><span>%Ads <b>{pct(pctAds)}</b></span>
        {month && business.pctAds != null && <span>เพดาน ≤ {pct(business.pctAds)}</span>}</div>
    </>}
  </aside>;
}

function Efficiency({ v, head, pipeline, goals, real, partialFrom }) {
  const label = REVENUE_LABEL[v.revenueBasis] ?? REVENUE_LABEL.total;
  const blocked = partialFrom || ((head.incompleteAds || head.foreignCurrency) && head.includedSpend == null);
  const missing = partialFrom || head.incompleteAds ? 'ค่าแอดในช่วงนี้ไม่ครบ'
    : head.foreignCurrency ? 'ค่าแอดต่างสกุลเงิน' : noSales(head);
  const month = v.monthView;
  const separate = Boolean(goals?.business);
  const businessLabel = separate ? (goals.business.basis === 'mixed' ? 'ยอดลูกค้าใหม่' : REVENUE_LABEL[goals.business.basis]) : null;
  return <>
    <section className="aw-panel aw-efficiency">
      <h2 className="aw-section-label">{month && <ChartNoAxesCombined size={17} aria-hidden="true"/>}ประสิทธิภาพ
        {real && <span className="zinc">{spendBasisNote(head)}{['new','old'].includes(v.revenueBasis) && <span className="ui-unit"> · ทุกกลุ่มลูกค้า</span>}</span>}
      </h2>
      <div className="aw-metrics">
        {['roas', 'pctAds'].map(metric => {
          const item = pipeline?.items.find(i => i.key === metric);
          const isAds = metric === 'pctAds';
          const actual = blocked ? null : isAds ? head.pctAds : item?.value;
          const sub = real ? (isAds ? `ต่อ${label}` : label) : month ? null : v.rangeLabel;
          const reason = isAds && head.revenue != null && head.revenue <= 0 ? 'ยอดขายไม่เป็นบวก'
            : !isAds && (head.includedSpend ?? head.spend) === 0 ? 'ไม่มีค่าแอด' : 'ข้อมูลยังไม่ครบ';
          return <Metric key={metric} name={isAds ? '%Ads' : 'ROAS'} sub={sub} metric={metric}
            value={fmtTarget(metric, actual)} empty={actual == null ? missing ?? reason : null}
            item={blocked ? null : item} goal={month && !blocked ? (separate ? goals.business.progress?.[metric] : goals?.[metric]) ?? null : null}
            separateGoal={separate} goalBasis={businessLabel} goalValue={head.businessRates?.[metric] ?? null}
            vsLabel={month ? null : v.compareLabel}/>;
        })}
      </div>
    </section>
    {!blocked && <BusinessRates head={head} business={goals?.business} month={month}/>}
  </>;
}

/* แถบเป้า (bullet bar) — ขีดคือจังหวะที่ควรถึงวันนี้ ไม่ใช่เส้นตกแต่ง */
function Track({ value, expected, label, tone, asOfText = 'วันนี้' }) {
  if (!Number.isFinite(value)) return null;
  return <div className="aw-track" role="img" aria-label={`${label}: ${pct(value)} · จังหวะถึง${asOfText === 'วันนี้' ? '' : ' '}${asOfText} ${pct(expected)}`}><i className={tone} style={{width:`${Math.max(0,Math.min(100,value*100))}%`}} />{expected != null && <em style={{left:`${Math.min(100,expected*100)}%`}} />}</div>;
}

function BrandPace({ metric, direction = "higher", compact }) {
  const { state, value } = metric ?? {};
  const label = paceLabel(state, direction, value);
  if (!compact) return <span className={paceTone(state)}>{pace(value)} {label}</span>;
  return <span className={`aw-brand-pace ${paceTone(state)}`}>
    {pace(value)} <span className="ui-unit">{label}</span>
  </span>;
}

/* ช่วงที่ไม่ใช่เดือนนี้ต้องพูดด้วยภาษาของ “ช่วงที่เลือก” เท่านั้น
   ไม่มีเป้ารายเดือน หน้าปัด pace หรือคาดปิดเดือน เพราะจะเอายอด 1/7/30 วันไปเทียบเป้าทั้งเดือนไม่ได้ */
/* ยังไม่มีตัวเลขจริงให้แสดง (กำลังโหลด / โหลดพัง) — ห้ามโชว์ ฿0.00 · "ยังไม่ตั้งเป้า" · หน้าปัด 0 (ชุด A ข้อ 5)
   แถบที่มาด้านบนบอกสถานะอยู่แล้ว · ตอนพังใส่ปุ่มลองใหม่ตรงที่คนกำลังมองด้วย */
/* ยอดขาย/เป้าโหลดพัง = ภาพรวมที่เหลือจะอ่านผิด ("ยังไม่ตั้งเป้า") → ขึ้นกล่องแจ้งแทนทั้งหน้า (ทดสอบละเอียดรอบ 2 · 27 ก.ย.)
   หน้าแคมเปญ/Creative ใช้แค่ค่าแอด Meta จึงยังดูได้ */
const salesBroken = (ads) => ads.source === 'meta_pilot' && ads.pilot?.status === 'ready' && (ads.pilot?.salesFailed || ads.pilot?.goalsFailed);
const notReady = (ads) => (ads.source === 'meta_pilot' && ['idle', 'loading', 'error'].includes(ads.pilot?.status)) || salesBroken(ads);
/* ช่วงที่เลือกเริ่มก่อนวันแรกที่ระบบมีค่าแอด (ทดสอบละเอียดรอบ 2: 1–30 มิ.ย. แต่ค่าแอดเริ่ม 18 มิ.ย. → ROAS 32.35× สูงเกินจริง ไม่มีคำเตือน)
   → บอกชัด และไม่แสดงตัวที่หารด้วยค่าแอด (ROAS · %Ads) เพราะยอดขายนับทั้งช่วงแต่ค่าแอดนับไม่ครบ */
const thDay = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
const spendFrom = (v, ads) => { const from = ads.source === 'meta_pilot' ? ads.pilot?.summary?.from : null; return from && v.range?.start && isoDay(v.range.start) < from ? from : null; };
function SpendStartNote({ from }) {
  const label = new Date(`${from}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
  return <p className="aw-partial-spend" role="alert"><span><b>ระบบมีข้อมูลค่าแอดตั้งแต่ {label}</b> · ค่าแอดไม่ครบช่วง จึงไม่แสดง ROAS และ %Ads</span></p>;
}
function LoadBlock({ ads }) {
  if (salesBroken(ads)) return <div className="aw-load-failed" role="alert">
    <p><b>โหลดยอดขายและเป้าไม่สำเร็จ</b> · ยังดูแคมเปญและ Creative ได้</p>
    <button type="button" onClick={() => ads.reload?.()}>ลองใหม่</button>
  </div>;
  if (ads.pilot?.status === 'error') return <div className="aw-load-failed" role="alert">
    <p><b>โหลดตัวเลขไม่สำเร็จ{(r => r ? ` · ${r}` : '')(adsErrorText(ads.pilot.error, null))}</b></p>
    <button type="button" onClick={() => ads.reload?.()}>ลองใหม่</button>
  </div>;
  // แถบบนเงียบตอนโหลดแล้ว (ไม่ซ้อนสองที่) — กล่องนี้ต้องบอกเองว่ากำลังโหลด
  return <div role="status"><p className="aw-key">กำลังโหลดตัวเลขจริง…</p><div className="aw-loading" aria-hidden="true"><i/><i/><i/></div></div>;
}

function BrandReview({ brands, accounts, select }) {
  const id = useId();
  const compact = useMediaQuery('(max-width: 760px)');
  const [expanded, setExpanded] = useState(false);
  const stale = new Set(accounts?.filter((a) => a.problem).map((a) => a.brandId));
  const review = byUrgency(brands).flatMap((brand) => {
    const pace = brand.pace2;
    const gap = pace?.rev?.gap;
    const missing = noSales(brand) || (brand.incompleteAds || stale.has(brand.id) ? 'ข้อมูลค่าแอดไม่ครบ' : null)
      || (brand.foreignCurrency ? 'ตรวจสกุลเงินค่าแอด' : null);
    const reason = missing || (pace?.advice?.overBudget ? 'ใช้เกินงบเดือนแล้ว'
      : gap < 0 ? `ยอดต่ำกว่าแผน ${money(-gap)}` : null);
    return reason ? [{ brand, reason, missing: !!missing }] : [];
  }).sort((a, b) => Number(b.missing) - Number(a.missing));
  if (!review.length) return null;
  const visible = !compact || expanded;
  const title = <><ListChecks size={18} aria-hidden="true"/>ควรตรวจ {review.length} แบรนด์</>;
  return <section className="aw-review" aria-label="แบรนด์ที่ควรตรวจ">
    <div className="aw-review-head">
      {compact ? <button type="button" className="aw-review-toggle" aria-expanded={visible} aria-controls={id}
        onClick={() => setExpanded(!expanded)}>{title}<ChevronDown size={16} aria-hidden="true"/></button>
        : <strong>{title}</strong>}
      <button type="button" className="aw-review-jump" onClick={() => {
        const target = document.getElementById('aw-brands-title');
        target?.focus({ preventScroll:true });
        target?.scrollIntoView?.({ block:'start' });
      }}>ดูตารางทุกแบรนด์ <ArrowDown size={14} aria-hidden="true"/></button>
    </div>
    <div id={id} className="aw-review-items" hidden={!visible}>{review.map(({ brand, reason, missing }) =>
      <button type="button" key={brand.id} onClick={() => select(brand.id)}>
        <span aria-hidden="true"><BrandMark brand={brand} size={32}/></span>
        <span className="aw-review-text"><b>{brand.name}</b><span>{missing && <CircleAlert size={13} aria-hidden="true"/>}{reason}</span></span>
        <ChevronRight size={16} aria-hidden="true"/>
      </button>)}</div>
  </section>;
}

function SalesJourney({ v, pipeline, real, overview, SalePipeline, goals = null }) {
  const stages = (pipeline?.items ?? []).slice(0, 4);
  const previous = v.beforeLabel ?? (v.monthView ? "เดือนก่อน" : v.compareLabel);
  return <section className="aw-panel aw-journey">
    <h2 className="aw-section-label">จากความสนใจ สู่ยอดขาย
      <span className="aw-journey-period"><span className="ui-unit">{v.rangeLabel}</span>{" "}
        <span className="ui-unit">เทียบ {previous}</span>{funnelLabel(real, v.revenueBasis)}</span>
      {real && overview && pipeline?.excluded?.length > 0 && <span className="aw-chip">ไม่รวม {pipeline.excluded.join(' · ')}</span>}
    </h2>
    <SalePipeline row gauge items={stages} worstKey={pipeline?.worstKey} goals={goals}
      previousLabel={previous} vsLabel={v.monthView ? null : v.compareLabel}/>
  </section>;
}

function RangeWorkspace({ v, ads, controls, setSelected, picked, head, goals, ChannelCard, SalePipeline, todayOnly = false }) {
  const overview = !picked;
  const s = v.summary;
  const real = ads.source === 'meta_pilot';
  const revenueLabel = REVENUE_LABEL[v.revenueBasis] ?? 'ยอดรวม';
  const pipeline = overview ? v.overallPipeline : v.pipelines[picked.id];
  const partialFrom = spendFrom(v, ads);
  const deltaText = (value) => value == null ? `เทียบ${v.compareLabel}ไม่ได้` : `${value >= 0 ? '▲' : '▼'} ${fmtNum(Math.abs(value), 2)}% เทียบ${v.compareLabel}`;
  const deltaTone = (value, lower = false) => value == null || value === 0 ? 'zinc' : (lower ? value < 0 : value > 0) ? 'emerald' : 'rose';
  const todayPending = isDataPending({ real, range: v.range, dataThrough: v.dataThrough, hasData: s.spend > 0 || s.revenue > 0 });

  return <main className="aw aw--range">
    <section className="aw-toolbar aw-toolbar--bare" aria-label="ตัวกรองรายงาน">
      {/* หัวแบบเดียวกับเดือนนี้ (รื้อ 9 ธ.ค. 69) — ช่วงอยู่บนตัวเลือกช่วงแล้ว ไม่พูดซ้ำใต้ชื่อ */}
      <header className="aw-header"><div className="aw-title">{!overview && <BrandMark brand={head} size={30}/>}<h1>{head.name}</h1></div>
        <div className="aw-controls">{controls}</div></header>
      {/* กล่องรอข้อมูลวันนี้บอกเรื่องเดียวกับธงบนแถบแล้ว — ไม่พูดซ้ำสองที่ */}
      {!salesBroken(ads) && <AdsSourceNotice ads={ads} todayOnly={todayOnly && !todayPending}/>}
    </section>

    {notReady(ads) ? <LoadBlock ads={ads}/> : todayPending ? <DataPending label={v.rangeLabel} through={v.dataThrough}/> :
    <div className="aw-layout">
      {/* รางแบรนด์ซ้ายเอาออก (รื้อ UI 9 ธ.ค. 69) — เลือกแบรนด์จากเมนูลอยมุมขวาล่าง หรือกดแถวตาราง */}
      <div className="aw-content">
        <ScopeNote head={head}/>
        {partialFrom && <SpendStartNote from={partialFrom}/>}
        <section className="aw-hero">
          <div className="aw-hero-top"><span className="aw-status">ช่วงที่เลือก</span></div>
          <div className="aw-hero-grid">
            <div>
              <span className="aw-eyebrow">{revenueLabel} · {v.rangeLabel}{real ? ' · จากระบบขาย' : ''}</span>
              <div className="aw-revenue">{money(head.revenue)}</div>
              <p className={deltaTone(head.revChangePct)}>{deltaText(head.revChangePct)}</p>
              <dl className="aw-facts">
                <div><dt>{revenueLabel}{v.compareLabel}</dt><dd>{money(head.prevRevenue)}</dd></div>
                <div><dt>สัดส่วนของยอดรวม</dt><dd>{overview ? '100%' : pct(head.revShare)}</dd></div>
              </dl>
            </div>
            <div className="aw-forecast">
              <span>ค่าแอดในช่วงนี้{head.selectedChannel ? ' · ทุกช่องทาง' : ''}</span><p className="aw-forecast-num">{money(head.spend)}</p>
              <strong className={deltaTone(head.spendChangePct, true)}>{deltaText(head.spendChangePct)}</strong>
              <small>ค่าแอด{v.compareLabel} {money(head.prevSpend)}</small>
            </div>
          </div>
        </section>

        {/* แบบเดียวกับเดือนนี้ (อาร์ต 9 ธ.ค. 69 "ทำไมไม่เอาแบบหน้าแรก") — ยอดขาย/ค่าแอดอยู่บนการ์ดยอดแล้ว ไม่พูดซ้ำ · สูตรเอาออก */}
        <Efficiency {...{ v, head, pipeline, goals, real, partialFrom }}/>

        <SalesJourney {...{ v, pipeline, real, overview, SalePipeline }}/>

        {overview && <section className="aw-panel" aria-labelledby="aw-range-brands-title">
          <h2 className="aw-section-label" id="aw-range-brands-title">เทียบแบรนด์ <span>{v.rangeLabel}</span></h2>
          <div className="aw-table-scroll"><table className="aw-comparison aw-brandtable"><thead><tr><th>แบรนด์</th><th>{revenueLabel}</th><th>ค่าแอด</th><th>ROAS</th><th>เทียบ{v.compareLabel}</th></tr></thead>
            <tbody>{v.brands.map(x => { const r = v.pipelines[x.id]?.items.find(i => i.key === 'roas')?.value; return <tr key={x.id} className="aw-row" onClick={() => setSelected(x.id)}>
              <th><button type="button" onClick={(e) => { e.stopPropagation(); setSelected(x.id); }}><BrandMark brand={x}/>{x.name}</button></th>
              <td data-label={revenueLabel}>{money(x.revenue)}<small>{pct(x.revShare)} ของยอดรวม</small></td><td data-label="ค่าแอด">{money(x.spend)}</td><td data-label="ROAS">{r == null || partialFrom ? '—' : `${fmtNum(r, 2)}×`}</td>
              <td data-label={`เทียบ${v.compareLabel}`} className={deltaTone(x.revChangePct)}>{deltaText(x.revChangePct)}</td></tr>; })}</tbody>
          </table></div>
        </section>}

        <WorkspaceTrends v={v} brandId={overview ? null : picked.id} sales={real ? ads.sales : null} spendFrom={partialFrom}/>

        {!overview && <section className="aw-panel aw-detail"><div className="aw-section-label">แพลตฟอร์ม <span>{head.channels.length}</span></div>
          <div className="aw-channel-grid">{head.channels.length ? head.channels.map(c => <ChannelCard key={c.key} c={c} monthView={false} real={real}/>) : <p>ไม่มีแพลตฟอร์มในตัวกรองนี้</p>}</div>
        </section>}
      </div>
    </div>}
  </main>;
}

/* หน้า Overview รื้อใหม่ 21 ก.ย. 69 (สเปก docs/superpowers/specs/2026-09-21-overview-redesign.md)
   ตอบ 3 คำถามตามลำดับ: ตอนนี้เป็นยังไง · ต้องระวังอะไร · ควรทำอะไรต่อ
   เดือนนี้แสดง pace/เป้า · ช่วงอื่นแสดงผลของช่วงและฐานเทียบ โดยไม่ปนเป้ารายเดือน
   กราฟมีที่เดียวคือบล็อกแนวโน้มซึ่งพับไว้ · หน้าปัดมีอันเดียวคือจังหวะยอดขาย */
export function AdsWorkspace({ v, ads, controls, ChannelCard, SalePipeline, settings, updateAdsControl, toast, selected: selectedProp, onSelect, todayOnly = false }) {
  const { search } = useLocation();
  const [localSelected, setLocalSelected] = useState(null);
  const compactBrands = useMediaQuery("(max-width: 900px)");
  const selected = onSelect ? selectedProp : localSelected;
  const setSelected = onSelect ?? setLocalSelected;
  const picked = v.brands.find(x => x.id === selected);
  const overview = !picked;
  const s = v.summary;
  const real = ads.source === 'meta_pilot';
  const revenueLabel = REVENUE_LABEL[v.revenueBasis] ?? 'ยอดรวม';
  const targetText = (value, brandId) => value == null
    ? brandId === 'b_jt' && real && ['new', 'old'].includes(v.revenueBasis) ? 'ไม่มีเป้าแยกจาก TMK' : real ? 'ยังไม่ตั้งเป้า' : '—'
    : money(value);

  const head = picked ?? (v.brands.length ? {
    ...s, id: 'overview', name: 'ภาพรวมทุกแบรนด์',
    pctAds: s.pctAds !== undefined ? s.pctAds : share(s.spend, s.revenue), channels: [],
  } : null);
  const p2 = picked ? picked.pace2 : v.overallPace;
  /* ช่องทางที่ข้อมูลจากไฟล์ยังไม่ถึงวันที่ใช้คิดจังหวะ (ตรวจ 10 พ.ย.) — การ์ดแพลตฟอร์มคิดถึงวันที่ไฟล์มีแล้ว
     แต่งบรวมของแบรนด์ยังนับถึงเมื่อวาน ต้องบอกว่ายอดรวมขาดวันไหน · ภาพรวม = รวมทุกแบรนด์ที่เห็น */
  const fileStale = (picked ? [picked] : v.brands).flatMap((b) => b.channels ?? []).filter((c) => c.dataThrough);
  const fileStaleNames = [...new Set(fileStale.map((c) => c.key))];
  const fileStaleThrough = fileStale.map((c) => c.dataThrough).sort()[0] ?? null;
  const pipeline = overview ? v.overallPipeline : v.pipelines[picked.id];
  const goals = overview ? v.goals?.overall : v.goals?.byBrand?.[picked?.id];

  if (new URLSearchParams(search).get('panel') === 'settings') {
    return <AdsControlCenter brands={v.brands} saved={settings?.ads_control} onSave={updateAdsControl} toast={toast} ads={ads}/>;
  }
  if (!head) return <main className="aw"><section className="aw-panel">ไม่มีแบรนด์ในขอบเขตที่เลือก</section></main>;
  if (!v.monthView) return <RangeWorkspace v={v} ads={ads} controls={controls} todayOnly={todayOnly} setSelected={setSelected}
    picked={picked} head={head} goals={goals} ChannelCard={ChannelCard} SalePipeline={SalePipeline}/>

  /* วันที่ 1 (หรือวันที่ 2 ก่อน 09:00) ยังไม่มีวันไหนของเดือนนี้ที่ข้อมูลครบ — ช่วงว่าง ขึ้นกล่องข้อมูลยังไม่เข้า แทน ฿0.00 · ทำได้ 0% (รีวิวโค้ด 28 ก.ย.) */
  const monthPending = isDataPending({ real, range: v.range, dataThrough: v.dataThrough, hasData: s.spend > 0 || s.revenue > 0 });
  /* จังหวะคิดถึงวันสุดท้ายที่ข้อมูลครบ (เมื่อวาน) ไม่ใช่วันนี้ — ยอดวันนี้ยังไม่เข้า ป้ายต้องบอกวันที่ใช้คิด */
  const asOfText = v.asOf ? thDay(v.asOf) : 'วันนี้';
  const asOfGap = v.asOf ? ' ' : '';
  /* ประโยคตัดสินใจใต้การ์ดยอด — บอกว่าต้องเร่งเป็นเท่าไรต่อวัน ไม่ใช่แค่บอกว่าช้า */
  const partial = head.partialTarget;
  const coverage = partial ? `${partial.count}/${partial.total} แบรนด์` : null;
  const rawPace = partial ? v.partialPace : p2?.rev;
  const zeroTarget = (partial?.target ?? head.revTarget) === 0;
  const noSegment = !partial && head.revTarget == null && real && ['new', 'old'].includes(v.revenueBasis);
  const rev = zeroTarget || noSegment ? { ...rawPace, reason: zeroTarget ? 'zero_target' : 'no_segment' } : rawPace;
  const decide = noSales(head) || head?.targetExcluded?.length || zeroTarget || noSegment ? null : decideLine(rev);

  const budgetPace = p2?.budget;
  const balance = budgetPace?.remaining == null ? null : displayedBalance(head.budget, head.spend);
  return <main className="aw aw-month-view">
    <section className="aw-toolbar aw-toolbar--bare" aria-label="ตัวกรองรายงาน">
      {/* h1 = สิ่งที่กำลังดู (ภาพรวมทุกแบรนด์ / ชื่อแบรนด์) — ชื่อหน้าอยู่บนปุ่มเมนูลอยแล้ว ไม่ต้องพูดซ้ำ */}
      {/* รื้อหัวหน้า 9 ธ.ค. 69 (อาร์ต "ไม่เอาข้อมูลซ้ำ"): ชื่อ (ซ้าย) · ตัวกรอง (ชิดขวา) แถวเดียว · ตั้งค่าอยู่ในปุ่มเมนูแล้ว
          บรรทัดวันที่เดิม (1–9 ธ.ค. · วันที่ 8 จาก 31) ซ้ำกับตัวเลือกช่วงและ "เหลือเวลา" ใน hero → เอาออก */}
      <header className="aw-header">
        <div className="aw-title">{!overview && <BrandMark brand={head} size={30}/>}<h1>{head.name}</h1>
          {/* รางแบรนด์ซ้ายเอาออกแล้ว — ดูแบรนด์เดียวอยู่ต้องมีทางกลับในหน้า · รีวิวท้าย branch 9 ธ.ค. */}
          {!overview && <button type="button" className="aw-back" onClick={() => setSelected(null)}><ChevronLeft size={15} aria-hidden="true"/>ภาพรวมทุกแบรนด์</button>}</div>
        <div className="aw-controls">{controls}</div>
      </header>
      {!salesBroken(ads) && <AdsSourceNotice ads={ads} todayOnly={todayOnly}/>}
    </section>

    {notReady(ads) ? <LoadBlock ads={ads}/> : monthPending ? <DataPending label={v.rangeLabel} through={v.dataThrough}/> :
    <div className="aw-layout">
    {/* รางแบรนด์ซ้ายเอาออก (รื้อ UI 9 ธ.ค. 69) — ตัวเลือกแบรนด์อยู่ในเมนูลอยมุมขวาล่าง · ตารางข้างล่างเทียบรายแบรนด์ */}
    <div className="aw-content">
      {overview && <BrandReview brands={v.brands} accounts={ads.pilot?.summary?.accountHealth} select={setSelected}/>}
      <ScopeNote head={head} month/>
      {spendFrom(v, ads) && <SpendStartNote from={spendFrom(v, ads)}/>}
      {/* hero ซ้าย = ยอดเทียบเป้าเดือน · ขวา = จังหวะทำยอด (หน้าปัดใหญ่อันเดียวของหน้า) + แล้วต้องทำยังไง */}
      <section className="aw-hero aw-hero--split">
        <div className="aw-hero-main">
          <div className="aw-headline">
            <div className="aw-hero-top">
              <span className="aw-eyebrow"><Target size={17} aria-hidden="true"/>{revenueLabel}เดือนนี้{real ? ' · จากระบบขาย' : ''}{overview && real && s.excludedWaiting?.length > 0 && <span className="aw-chip">ยอดขายและผลตอบแทนไม่รวม {s.excludedWaiting.join(' · ')}</span>}</span>
              {!partial && <Flag flag={paceFlag(rev?.state)}/>}
            </div>
            {/* ค่าจริง / เป้า ในตัวเลขใหญ่ (อาร์ตขอ 21 ก.ย. ค่ำ) */}
            <div className="aw-revenue">{money(head.revenue)}{head.revTarget != null && <>{" "}<small>/ {money(head.revTarget)}</small></>}</div>
            {partial ? <>
              <p className="aw-hero-sub">{noSales(head) ?? 'ยอดทุกแบรนด์ที่เชื่อมระบบขาย'}</p>
              <div className="aw-partial-target">
                <b>{TARGET_LABEL[v.revenueBasis] ?? 'เป้าทั้งเดือน'} · {coverage}</b>
                <span>เป้ารวม <b>{money(partial.target)}</b></span>
                <span>{partial.revenue == null ? 'ยอดจริงของกลุ่มนี้ยังไม่ครบ' : <>ยอดจริงกลุ่มเดียวกัน <b>{money(partial.revenue)}</b>
                  {partial.target > 0 ? <> · <span>ทำได้ <b>{pace(share(partial.revenue, partial.target))}</b></span></> : ' · เป้าเป็นศูนย์'}</>}</span>
              </div>
            </> : <p className="aw-hero-sub">{noSales(head) ? <b>{noSales(head)}</b>
              : head.revTarget === 0 ? 'เป้าเดือนนี้เป็นศูนย์ จึงเทียบไม่ได้'
              : head.revTarget == null && head.id === 'b_jt' && real && ['new', 'old'].includes(v.revenueBasis) ? 'TMK ยังไม่ส่งเป้าแยกกลุ่มนี้สำหรับ Facebook + LINE'
              : head.revTarget == null ? 'ยังไม่มีเป้ากลุ่มนี้ในเดือนนี้'
              : <>ทำได้ <b>{pace(share(head.revenue, head.revTarget))}</b> ของ{TARGET_LABEL[v.revenueBasis] ?? 'เป้าทั้งเดือน'}</>}</p>}
          </div>
          <RevenueTrace v={v} ads={ads} brand={picked} head={head}/>
          {/* 3×2: แถวบน = วันนี้ควรได้ · คาดปิด · คาดเหนือ/ต่ำกว่าเป้า · แถวล่าง = ที่เหลือ · เทียบเดือนก่อน · เวลา
              (สองตัวแรกย้ายมาจากใต้หน้าปัด — อาร์ต 9 ธ.ค. 69 ส่วนนี้โล่ง/ซ้ำ) */}
          {partial ? <dl className="aw-facts" aria-label={`เฉพาะ ${coverage} ที่มีเป้า`}>
            <div><dt>ควรได้ถึง{asOfGap}{asOfText}</dt><dd>{money(rev?.expectedToDate)}</dd></div>
            <div><dt>ที่เหลือถึงเป้า</dt><dd>{money(rev?.remaining == null ? null : Math.max(0, rev.remaining))}</dd></div>
            <div><dt>เหลือเวลา</dt><dd>{v.clock?.daysLeft == null ? '—' : `${v.clock.daysLeft} วัน`}</dd></div>
          </dl> : <dl className="aw-facts">
            <div><dt>ถึง{asOfGap}{asOfText}{asOfGap}ควรได้</dt><dd>{money(rev?.expectedToDate)}</dd></div>
            <div><dt>คาดปิดเดือน</dt><dd>{money(rev?.forecast)}</dd></div>
            <div><dt>{rev?.forecastGap == null ? 'เทียบเป้า' : rev.forecastGap < 0 ? 'คาดต่ำกว่าเป้า' : 'คาดเหนือเป้า'}</dt><dd>{rev?.forecastGap == null ? '—' : money(Math.abs(rev.forecastGap))}</dd></div>
            <div><dt>ที่เหลือถึงเป้า</dt><dd>{money(rev?.remaining == null ? null : Math.max(0, rev.remaining))}</dd></div>
            <div><dt title="เทียบวันเดียวกันของเดือนก่อน">เทียบเดือนก่อน</dt><dd>{head.revChangePct == null ? '—' : `${head.revChangePct >= 0 ? '+' : ''}${fmtNum(head.revChangePct, 2)}%`}</dd></div>
            <div><dt>เหลือเวลา</dt><dd>{v.clock?.daysLeft == null ? '—' : `${v.clock.daysLeft} วัน`}</dd></div>
          </dl>}
        </div>
        {/* คอลัมน์ pace: หน้าปัด + ประโยคตัดสินใจอยู่ด้วยกัน (อาร์ตเคาะ 21 ก.ย. ค่ำ) — คำตอบ "แล้วต้องทำไง" อยู่ติดกับสิ่งที่มันอธิบาย */}
        <div className="aw-hero-side">
          <h2><Gauge size={18} aria-hidden="true"/>จังหวะทำยอด{partial && <span>เฉพาะ {coverage} ที่มีเป้า</span>}</h2>
          <div className="aw-hero-gauge"><PaceGauge pace={rev} width={GAUGE_W} caption={`ของที่ควรได้ถึง${asOfGap}${asOfText}`}/></div>
          <div className="aw-hero-read">
            {decide && <p className={`aw-decide ${rev?.state === 'warn' ? paceTone(rev.state) : decide.tone}`}><b>{decide.text}</b>{decide.more && <span>{decide.more}</span>}</p>}
          </div>
        </div>
      </section>

      {/* แถบเดียว 3 ช่อง: ROAS · %Ads · ค่าแอดเทียบงบ — หน้าปัดเล็กขนาดเท่ากันทุกช่อง */}
      <div className="aw-middle aw-middle--strip">
        <Efficiency {...{ v, head, pipeline, goals, real }} partialFrom={spendFrom(v, ads)}/>

        <section className="aw-panel aw-budget">
          <h2 className="aw-section-label">
            <Wallet size={17} aria-hidden="true"/>{real ? spendBasisTitle(head) : 'งบโฆษณา'}
            {budgetPace?.reason !== 'stale' && v.spendThrough && v.spendThrough < isoDay(new Date()) &&
              <span className="aw-through">ค่าแอดถึง {thDay(v.spendThrough)}</span>}
          </h2>
          {/* โครงเดียวกับกล่อง ROAS/%Ads (อาร์ต 10 ธ.ค. 69 "สะเปะสะปะ"): หัวกล่อง → ตัวเลข/เป้า + หน้าปัด → เส้นคั่น → สถานะ
              สถานะและตัวเลขประกอบอยู่ในแถวเดียวกันเมื่อมีพื้นที่พอ */}
          <div className="aw-metric">
            <div className="aw-metric-head">
              <div><b>ค่าแอด</b><small>เทียบงบเดือน</small></div>
              {head.budget == null && real ? <span className="aw-metric-aside">{head.budgetExcluded?.length ? 'ยังตั้งงบไม่ครบ' : 'ยังไม่ตั้งเป้างบ'}</span> : <Flag flag={paceFlag(budgetPace?.state, 'spend')}/>}
            </div>
            <div className="aw-metric-body">
              <b className="aw-metric-num">{money(head.spend)}<small> / {targetText(head.budget)}</small></b>
              {budgetPace?.state && budgetPace.state !== 'unknown' && <PaceGauge mini width={MINI_W} caption="" kind="spend" showValue={false} showState={false}
                pace={budgetPace} title="ค่าแอดเทียบที่ควรใช้"/>}
            </div>
            <div className="aw-metric-foot aw-budget-foot">
              <div className="aw-budget-state">
                {budgetPace?.state && budgetPace.state !== 'unknown' ? <>
                  <span className={paceTone(budgetPace.state)}>{paceLabel(budgetPace.state, 'spend')}</span>
                  <span className="zinc">ใช้ไป <b>{pace(budgetPace.value)}</b> ของที่ควรใช้ถึง{asOfGap}{asOfText}</span>
                </> : <span className="zinc">{paceReason(budgetPace?.reason) ?? 'ยังตัดสินจังหวะงบไม่ได้'}</span>}
                {budgetPace?.reason === 'stale' && <span className="aw-key">ค่าแอดมีถึง {thDay(v.spendThrough)} — ยังตัดสินจังหวะงบไม่ได้</span>}
              </div>
              <dl className="aw-facts">
                <div><dt>ควรใช้ถึง{asOfGap}{asOfText}</dt><dd>{money(budgetPace?.expectedToDate)}</dd></div>
                <div><dt>{balance < 0 ? 'ใช้เกินงบ' : 'งบคงเหลือ'}</dt><dd>{money(balance == null ? null : Math.abs(balance))}</dd></div>
                <div><dt>คาดใช้สิ้นเดือน</dt><dd>{money(budgetPace?.forecast)}</dd></div>
              </dl>
              {fileStaleThrough && <p className="aw-file-stale">{fileStaleNames.join(' · ')} ข้อมูลจากไฟล์มีถึง {thDay(fileStaleThrough)} · จังหวะงบรวมอาจต่ำกว่าจริงจนกว่าจะอัปโหลดครบ</p>}
            </div>
          </div>
        </section>
      </div>

      <SalesJourney {...{ v, pipeline, real, overview, SalePipeline, goals }}/>

      {/* ตารางแบรนด์เป็นของภาพรวม (อาร์ตเคาะ 21 ก.ย. ค่ำ) — ในแบรนด์ใช้ตัวเลือกแบรนด์ในเมนูลอย หรือปุ่มกลับภาพรวมบนหัว ไม่ต้องซ้ำ */}
      {overview && <section className="aw-panel" aria-labelledby="aw-brands-title">
        <h2 className="aw-section-label" id="aw-brands-title" tabIndex={-1}>แบรนด์ <span>{v.brands.length}</span></h2>
        <div className="aw-table-scroll"><table className="aw-comparison aw-brandtable">
          <thead><tr><th>แบรนด์</th><th>{revenueLabel} / เป้า</th>{v.cash && <th>เงินเข้า</th>}<th>จังหวะยอด</th><th>จังหวะงบ</th><th>ROAS</th><th>คาดปิดเดือน</th><th>ควรทำ</th></tr></thead>
          <tbody>
            <tr className={`aw-row ${overview ? 'selected' : ''}`} onClick={() => setSelected(null)}><th><button type="button" onClick={(e) => { e.stopPropagation(); setSelected(null); }}>ภาพรวมทุกแบรนด์</button></th>
              <td data-label={`${revenueLabel} / เป้า`}>{money(s.revenue)}{partial
                ? <small className="aw-target-subset">เป้า {coverage} · {money(partial.target)}<br/>ยอดกลุ่มนี้ {money(partial.revenue)}</small>
                : <small> / {targetText(s.revTarget)}</small>}</td>
              {v.cash && <td data-label="เงินเข้า">{money(v.cash.overall?.cash)}</td>}
              <td data-label="จังหวะยอด">
                {rev?.value != null && <Track value={partial ? share(partial.revenue, partial.target) : share(s.revenue, s.revTarget)}
                  expected={v.clock?.elapsed} asOfText={asOfText} label={partial ? `จังหวะยอด ${coverage}` : "จังหวะยอด"} tone={paceTone(rev.state)}/>}
                <BrandPace compact={compactBrands} metric={rev} />
                {partial && <small className="aw-target-subset">เฉพาะ {coverage}</small>}
              </td>
              <td data-label="จังหวะงบ"><Track value={share(s.spend, s.budget)} expected={v.clock?.elapsed} asOfText={asOfText} label="จังหวะงบ" tone={paceTone(v.overallPace?.budget?.state)}/><BrandPace compact={compactBrands} metric={v.overallPace?.budget} direction="spend" /></td>
              <td data-label="ROAS">{(() => { const r = v.overallPipeline?.items.find(i => i.key === 'roas')?.value; return r == null || spendFrom(v, ads) ? '—' : `${fmtNum(r, 2)}×`; })()}</td>
              <td data-label="คาดปิดเดือน">{money(v.overallPace?.rev?.forecast)}</td>
              <td data-label="ควรทำ" className={v.overallPace?.advice?.tone}>{v.overallPace?.advice?.action}{v.overallPace?.advice?.overBudget && <small> · เกินงบแล้ว</small>}</td></tr>
            {byUrgency(v.brands).map(x => { const r = v.pipelines[x.id]?.items.find(i => i.key === 'roas')?.value; const a = x.pace2?.advice; return (
              /* ทั้งแถวกดได้ตามที่คำอธิบายใต้ตารางบอก — ปุ่มที่ชื่อยังอยู่เพื่อให้ไล่ด้วยคีย์บอร์ดได้ */
              <tr key={x.id} className={`aw-row ${x.id === picked?.id ? 'selected' : ''}`} onClick={() => setSelected(x.id)}>
                <th><button type="button" onClick={(e) => { e.stopPropagation(); setSelected(x.id); }}><BrandMark brand={x}/>{x.name}</button></th>
                <td data-label={`${revenueLabel} / เป้า`}>{money(x.revenue)}<small> / {targetText(x.revTarget, x.id)}</small></td>
                {v.cash && <td data-label="เงินเข้า">{money(v.cash.byBrand?.[x.id]?.cash)}</td>}
                <td data-label="จังหวะยอด"><Track value={share(x.revenue, x.revTarget)} expected={v.clock?.elapsed} asOfText={asOfText} label="จังหวะยอด" tone={paceTone(x.pace2?.rev?.state)}/><BrandPace compact={compactBrands} metric={x.pace2?.rev} /></td>
                <td data-label="จังหวะงบ"><Track value={share(x.spend, x.budget)} expected={v.clock?.elapsed} asOfText={asOfText} label="จังหวะงบ" tone={paceTone(x.pace2?.budget?.state)}/><BrandPace compact={compactBrands} metric={x.pace2?.budget} direction="spend" /></td>
                <td data-label="ROAS">{r == null || spendFrom(v, ads) ? '—' : `${fmtNum(r, 2)}×`}</td>
                <td data-label="คาดปิดเดือน">{money(x.pace2?.rev?.forecast)}</td>
                <td data-label="ควรทำ" className={a?.tone}>{noSales(x) ?? <>{a?.action}{a?.overBudget && <small> · เกินงบแล้ว</small>}</>}</td>
              </tr>); })}
          </tbody>
        </table></div>
      </section>}

      {/* กางตลอด (อาร์ตเคาะ 21 ก.ย. ค่ำ) — WorkspaceTrends มีหัวการ์ดของตัวเองอยู่แล้ว ไม่ต้องห่อซ้ำ */}
      <WorkspaceTrends v={v} brandId={overview ? null : picked.id} sales={real ? ads.sales : null} spendFrom={spendFrom(v, ads)}/>

      {/* อาร์ต 9 ธ.ค. 69 ลบแท็บ "รายละเอียดแผน" (ตัวเลขซ้ำการ์ดยอด/งบด้านบน) — เหลือการ์ดแพลตฟอร์มอย่างเดียว หัวแบบเดียวกับโหมดช่วง */}
      {!overview && <section className="aw-panel aw-detail"><div className="aw-section-label">แพลตฟอร์ม <span>{head.channels.length}</span></div>
        <div className="aw-channel-grid">{head.channels.length ? head.channels.map(c => <ChannelCard key={c.key} c={c} monthView real={real} asOfText={asOfText}/>) : <p>ไม่มีแพลตฟอร์มในตัวกรองนี้</p>}</div>
      </section>}
    </div>
    </div>}
  </main>;
}
