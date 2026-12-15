import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from '../../../foundation/design/controls.jsx';
import { compactLayout } from '../../../foundation/design/compact.js';
import { adFactRows, adReportMetrics, adsRevenue, adsSalePipeline, adsChannelList, filterByChannel, change, share } from '../adsOverview.js';
import { ChartBox } from '../dash/charts/ChartBox.jsx';
import { useMediaQuery } from '../ui/useMediaQuery.js';
import { baseOpts, chartColor, chartFont, fmtMoney, fmtPct, fmtCompact, lineSeries, barSeries, dayLabel, fmtNum, fmtInt } from '../dash/charts/theme.js';
import { isoDay } from '../adsScope.js';
import { METRIC_LABEL } from './glossary.js';
import { SALES_TREND_KEYS, SPEND_TREND_KEYS, missingAdBrands, salesSpend, salesSpendByBrand, salesTrendValue } from './salesOverview.js';
import { ADS_PROVIDERS } from './adsConnectorContract.js';
import { LEADS_TRACKED_SINCE, funnelStagesOf, metricCoverage } from './salesFacts.js';
import { SALES_BRAND_IDS } from './syncSources.js';
import { ADDITIVE_TREND_KEYS, TREND_MODES, canCumulate, cumulativeSeries, targetPaceSeries } from './trendSeries.js';
/* ทุกตัวเป็นแท็บแถวเดียว (อาร์ต 9 ธ.ค. 69 เลิกเมนูพับ "ตัวชี้วัดอื่น") · เรียงตามเส้นทางขาย: ค่าแอด → ยอดขาย → คนทัก → Lead → มัดจำ → ยืนยันออเดอร์ แล้วตามด้วยตัวชี้วัดของ Meta */
const metrics = [['spend','ค่าแอด'],['revenue','ยอดขาย'],['roas','ROAS'],['inquiry','คนทัก'],['leads','Lead'],['deposits','มัดจำ'],['orders','ยืนยันออเดอร์'],['cpl','CPL'],['cac','CAC'],['pctAds','%Ads'],['ctr',METRIC_LABEL.ctrAll],['cpc','CPC'],['cpm','CPM'],['impressions','การแสดงผล'],['frequency','ความถี่']];
/* ข้อมูลจริง: CPL ของกราฟนี้หารด้วย Lead ในระบบขาย ไม่ใช่ผลลัพธ์ Meta แบบหน้าแคมเปญ → ใช้ชื่ออื่น (ชุด C ข้อ 11) */
const metricsOf=(real)=>metrics.map(([k,l])=>[k,k==='cpl'&&real?METRIC_LABEL.costPerLead:l]);
const dayTh=(d)=>new Date(d).toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Bangkok'});
const COUNT_KEYS=['inquiry','leads','deposits','orders','impressions'];
/* ขั้น funnel ภาพรวมนับเฉพาะแบรนด์ที่ระบบขายเก็บครบทุกขั้น — ชุดเดียวกับกล่อง funnel และเป้า (ตรวจรอบ 28 ก.ย.:
   กราฟรวม JUNTAKARN ขึ้นคนทัก 6,544 หารเป้าชุด funnel → 176.99% ทั้งที่กล่องขึ้น 3,894 · 105.32%) */
const FUNNEL_TREND_KEYS=['inquiry','leads','deposits','orders','cpl'];
/* ขั้นที่ระบบต้นทางของแบรนด์ไม่เก็บ (JUNTAKARN/TMK: ไม่มี Lead · มัดจำ) = "—" + เหตุผลเดียว ไม่ใช่ 0 (ตรวจรอบ 28 ก.ย. เช้า) */
const STAGE_OF={inquiry:'inquiries',leads:'qualified',deposits:'deposits',orders:'closed',cpl:'qualified'};
const SYSTEM_OF={b_jt:'ระบบ TMK'};
/* สีแยกกลุ่ม (แบรนด์/แพลตฟอร์ม) — ผ่าน dataviz validate_palette บนพื้น #1A1F2B (dark, all pairs: band/chroma/normal-vision ผ่าน · CVD 6.8 = WARN
   → มี legend + tooltip เป็นตัวช่วยเสมอ) · ไม่มีน้ำเงิน/เขียว/เหลือง/แดง เพราะจองไว้ให้แผนกับสถานะ
   สีติดตัวกลุ่ม ไม่ใช่ลำดับ: แบรนด์ใช้ตำแหน่งตายตัวตามรหัส · กลุ่มที่ 5 ขึ้นไปใช้สีวนซ้ำแต่เป็นเส้นประ (เข้ารหัสสองชั้น) */
const colors = ['#a08bf0','#e27b30','#2fa6c0','#c2478a'];
const BRAND_SLOT = { b_td: 0, b_jk: 1, b_ta: 2, b_jt: 3 };
const slotStyle = (slot) => ({ color: colors[slot % colors.length], dashed: slot >= colors.length });
/* กติกาสีจังหวะ (รื้อ UI 9 ธ.ค. 69): ค่าจริง = หมึกสว่าง · ช่วงเทียบ = เทา · เป้า = น้ำเงินแผน (สีเดียวที่ใช้กับแผน/เป้า) */
const ACTUAL='#DCE1EA', COMPARE='#6F788B', TARGET='#5B93F5';
const MODE_KEY='aw-trend-mode';
function adValue(cards, range, key, src) {
  if (src?.spendCoverage) {
    const missing = missingAdBrands(range, src.spendCoverage);
    if (!missing || src.brandIds.some(id=>missing.has(id))) return {value:null, note:'ข้อมูลโฆษณายังไม่ครบช่วงที่เลือก'};
  }
  const rows=adFactRows(cards,range);
  if (!rows.length) return {value:null, note:'ไม่มีข้อมูลโฆษณาในช่วงนี้'};
  if (['spend','cpc','cpm'].includes(key) && rows.some(c=>c.currency && c.currency!=='THB'))
    return {value:null, note:'ค่าแอดมีสกุลเงินอื่น จึงสรุปเป็นบาทไม่ได้'};
  const report=adReportMetrics(rows);
  const value=report[key] ?? null;
  if(value!=null) return {value};
  const note=key==='frequency' ? !report.single ? 'ดูความถี่ได้เมื่อเลือกช่องทางเดียว' : 'ข้อมูลการเข้าถึงไม่ครบหรือเป็นศูนย์'
    : ['ctr','cpc'].includes(key)&&report.clicks==null ? 'ข้อมูลคลิกทั้งหมดไม่ครบช่วงที่เลือก'
    : key==='cpc'&&report.clicks===0 ? 'ไม่มีคลิกในช่วงนี้'
    : ['ctr','cpm','impressions'].includes(key)&&!report.impressions ? 'ข้อมูลการแสดงผลไม่ครบหรือเป็นศูนย์'
    : 'ข้อมูลค่าแอดยังไม่ครบช่วงที่เลือก';
  return {value, note};
}
function valueFor(cards, range, key) {
  if(key==='revenue') return adsRevenue(cards,range);
  if(['inquiry','leads','deposits','orders','pctAds','cac'].includes(key)){
    const items=adsSalePipeline(cards,range).items;
    const item=(k)=>items.find(i=>i.key===k)?.value ?? null;
    if(key==='cac') return share(adValue(cards,range,'spend').value,item('closed'));
    return item({inquiry:'inquiries',leads:'qualified',deposits:'deposits',orders:'closed',pctAds:'pctAds'}[key]);
  }
  return adValue(cards,range,key).value;
}
function dates(range) {
  const out=[];
  for(let d=new Date(range.start);d<new Date(range.end);d.setUTCDate(d.getUTCDate()+1)) out.push(d.toISOString());
  return out;
}
const nextDay=(iso)=>{const end=new Date(iso);end.setUTCDate(end.getUTCDate()+1);return end.toISOString();};
/* ข้อมูลจริง: ยอดขาย · ROAS · คนทัก · Lead · ออเดอร์ · CPL · CAC · %Ads มาจากระบบขาย (นิยามเดียวกับ hero/funnel ด้านบน) ค่าแอดหารจาก Meta ทุกช่องทาง
   src = { sales, brandIds, spendCards, basis, coverage } · ไม่มี src = ของ Meta ตามเดิม (ข้อมูลจำลอง / แท็บ CTR CPC CPM ฯลฯ) */
function metricValue(cards, range, key, src) {
  if(!src) return valueFor(cards,range,key);
  if(src.adOnly) return adValue(cards,range,key,src).value;
  let spend=null;
  if(SPEND_TREND_KEYS.includes(key)) {
    spend=salesSpend(src.brandIds,salesSpendByBrand(src.spendCards,range,src.spendCoverage));
    if(spend==null) return null;
  }
  return salesTrendValue({sales:src.sales,requireComplete:true,key,brandIds:src.brandIds,spend,basis:src.basis,coverage:src.coverage,from:isoDay(new Date(range.start)),to:isoDay(new Date(new Date(range.end)-1))});
}
function series(cards, days, key, src) {
  return days.map(start=>metricValue(cards,{start,end:nextDay(start)},key,src));
}
/* สะสม: จุดที่ i = ค่าของช่วง "ต้นช่วง → วันที่ i" (อัตราส่วนคิดใหม่จากยอดรวม ไม่ใช่บวกค่ารายวัน) · วันหลังวันนี้ = ว่าง */
function running(cards, days, key, src, lastIndex) {
  const daily=series(cards,days,key,src);
  return {daily,data:cumulativeSeries({key,daily,lastIndex,valueThrough:i=>metricValue(cards,{start:days[0],end:nextDay(days[i])},key,src)})};
}
const format=(key,n)=>n==null?'—':['ctr','pctAds'].includes(key)?fmtPct(n):['roas','frequency'].includes(key)?`${fmtNum(n, 2)}×`:COUNT_KEYS.includes(key)?fmtInt(n):fmtMoney(n);
const tick=(key,n)=>['ctr','pctAds'].includes(key)?`${fmtNum(n*100,1)}%`:['roas','frequency'].includes(key)?`${n}×`:fmtCompact(n);
const readMode=()=>{try{const m=localStorage.getItem(MODE_KEY);return TREND_MODES.some(([k])=>k===m)?m:'line';}catch{return 'line';}};
/* เป้ารายเดือนของตัวที่บวกได้ — ค่าแอด = งบ Meta (ภาพรวมใช้งบรวมชุดเดียวกับกล่องงบ เทียบค่าแอดทุกแบรนด์) · ที่เหลือจากเป้าระบบขาย */
function monthTarget(v, brandId, key) {
  const row=brandId?v.brands.find(b=>b.id===brandId):v.summary;
  const goals=brandId?v.goals?.byBrand?.[brandId]:v.goals?.overall;
  if(key==='spend') return row?.selectedChannel ? null : row?.budget ?? null;
  if(key==='revenue') return row?.revTarget ?? null;
  const goalKey={inquiry:'inquiries',leads:'qualified',deposits:'deposits',orders:'closed'}[key];
  return goalKey?goals?.[goalKey]?.monthTarget ?? null:null;
}
const dateLabel=(iso)=>new Date(`${iso}T00:00:00`).toLocaleDateString('th-TH',{day:'numeric',month:'short'});
export function WorkspaceTrends({v,brandId,sales=null,spendFrom=null}) {
  const [key,setKey]=useState('spend');
  const [split,setSplit]=useState(false);
  const [chosenMode,setChosenMode]=useState(readMode);
  const chooseMode=(m)=>{setChosenMode(m);try{localStorage.setItem(MODE_KEY,m);}catch{/* โหมดส่วนตัว — ไม่จำก็ได้ */}};
  // Frequency สะสมไม่ได้ → แสดงรายวันแทน (ไม่ล้างค่าที่เลือกไว้ กลับไปแท็บอื่นยังเป็นสะสม)
  const mode=chosenMode==='cumulative'&&!canCumulate(key)?'line':chosenMode;
  const fromSales=Boolean(sales)&&SALES_TREND_KEYS.includes(key);
  // ยอดขายไม่แยกตามแพลตฟอร์มโฆษณา → หน้าแบรนด์ แท็บของระบบขาย แยกแพลตฟอร์มไม่ได้
  const canSplit=!(fromSales&&brandId);
  const waiting=fromSales&&(brandId?!SALES_BRAND_IDS.includes(brandId):!v.brands.some(b=>SALES_BRAND_IDS.includes(b.id)));
  const coverage=useMemo(()=>sales?metricCoverage(sales):null,[sales]);
  const untracked=Boolean(brandId&&fromSales&&STAGE_OF[key]&&!funnelStagesOf(brandId).includes(STAGE_OF[key]));
  /* ช่วงเริ่มก่อนวันแรกที่มีค่าแอด: ตัวที่หารด้วยค่าแอด (ROAS · %Ads · ต่อ Lead · CAC) ยอดขายครบแต่ค่าแอดไม่ครบ = สูงเกินจริง → ไม่แสดง
     (รีวิวโค้ด 28 ก.ย.: กล่องเตือนบอกว่าไม่แสดง แต่กราฟยังคิดอยู่) */
  const partialSpend=Boolean(spendFrom&&fromSales&&SPEND_TREND_KEYS.includes(key));
  const blank=untracked||partialSpend;
  const result=useMemo(()=>{
    const cards=brandId?v.scoped.filter(c=>c.brand_id===brandId):v.scoped;
    if(blank){const days=dates(v.range);return {days,priorDays:dates(v.before),datasets:[],current:null,before:null,delta:null,openFrom:null,target:null,splitOn:false,funnelOnly:false};}
    const srcFor=(ids,channel=v.summary?.selectedChannel?.channel)=>{
      if(!sales) return null;
      if(!fromSales) {
        const provider=ADS_PROVIDERS.find(p=>p.name===channel)?.id;
        const spendCoverage=provider&&v.spendCoverage ? {...v.spendCoverage,accountHealth:v.spendCoverage.accountHealth?.filter(a=>a.provider===provider)} : v.spendCoverage;
        return {adOnly:true,brandIds:ids,spendCoverage};
      }
      const brandIds=ids.filter(id=>SALES_BRAND_IDS.includes(id));
      return {sales,brandIds,basis:v.revenueBasis,coverage,spendCoverage:v.spendCoverage,spendCards:(v.scopedAll??v.scoped).filter(c=>brandIds.includes(c.brand_id))};
    };
    const funnelOnly=!brandId&&fromSales&&FUNNEL_TREND_KEYS.includes(key)&&Array.isArray(v.funnelBrandIds);
    const brands=v.brands.filter(b=>!funnelOnly||v.funnelBrandIds.includes(b.id));
    const main=srcFor(brandId?[brandId]:brands.map(b=>b.id));
    const days=dates(v.range), priorDays=dates(v.before);
    // วันนี้ยังไม่จบ — เส้น/แท่งช่วงท้ายเป็นสีจาง (ช่วงเทียบเป็นวันที่จบแล้ว ไม่ต้อง)
    const todayIso=isoDay(new Date());
    const openAt=days.findIndex(d=>isoDay(new Date(d))===todayIso);
    const lastIndex=(()=>{const i=days.findIndex(d=>isoDay(new Date(d))>todayIso);return i<0?null:i-1;})();
    const build=(c,ds,src,last)=>mode==='cumulative'?running(c,ds,key,src,last):{daily:null,data:series(c,ds,key,src)};
    const groups=brandId?adsChannelList(cards).map(name=>({name,cards:filterByChannel(cards,name),src:srcFor([brandId],name)})):brands.map((b,i)=>({slot:BRAND_SLOT[b.id]??Object.keys(BRAND_SLOT).length+i,name:fromSales&&!SALES_BRAND_IDS.includes(b.id)?`${b.name} (รอเชื่อม)`:b.name,cards:cards.filter(c=>c.brand_id===b.id),src:srcFor([b.id])}));
    const report=main?.adOnly ? adValue(cards,v.range,key,main) : null;
    const current=report ? report.value : metricValue(cards,v.range,key,main),before=metricValue(cards,v.before,key,main);
    const pipeline=brandId?v.pipelines?.[brandId]:v.overallPipeline;
    const stage=fromSales&&key!=='cpl'&&pipeline?.items.find(item=>item.key===STAGE_OF[key]);
    const delta=stage?.partial||stage?.previousPartial ? null : change(current,before);
    const splitOn=split&&canSplit;
    const datasets=splitOn?groups.map((g,i)=>{const st=slotStyle(g.slot??i);return {kind:'main',label:g.name,color:st.color,dashed:st.dashed,...build(g.cards,days,g.src,lastIndex)};})
      :[{kind:'main',label:'ช่วงนี้',color:ACTUAL,...build(cards,days,main,lastIndex)},{kind:'compare',label:'ช่วงเทียบ',color:COMPARE,...(()=>{const r=build(cards,priorDays,main,null);return {data:r.data.slice(0,days.length),daily:r.daily?.slice(0,days.length) ?? null};})()}];
    // เส้นเป้าตามจังหวะ: เฉพาะโหมดสะสม · ช่วง "เดือนนี้" · ไม่แยกกลุ่ม · ตัวที่บวกได้และมีเป้า
    const target=mode==='cumulative'&&v.monthView&&!splitOn&&ADDITIVE_TREND_KEYS.includes(key)&&!waiting?monthTarget(v,brandId,key):null;
    const pace=targetPaceSeries(days,target);
    if(pace) datasets.push({kind:'target',label:'เป้าตามจังหวะ',color:TARGET,data:pace,daily:null});
    return {days,priorDays,datasets,current,before,delta,partial:stage?.partial,note:report?.note,openFrom:openAt>0?openAt:null,target,splitOn,funnelOnly};
  },[v,brandId,key,split,sales,fromSales,canSplit,mode,coverage,waiting,blank]);
  // Lead ก่อนระบบขายเก็บจริงย้ายมาจาก sheet — ช่วงที่คร่อมวันนั้นบอกเหตุผลจริง ไม่ใช่ "ยังไม่มีข้อมูล"
  const leadsCut=['leads','cpl'].includes(key)&&isoDay(new Date(v.range.start))<LEADS_TRACKED_SINCE;
  const emptyNote=partialSpend?`ค่าแอดมีตั้งแต่ ${dateLabel(spendFrom)} — ช่วงนี้หารด้วยค่าแอดไม่ครบ จึงไม่แสดง`:untracked?`${v.brands.find(b=>b.id===brandId)?.name ?? ''} ใช้${SYSTEM_OF[brandId] ?? 'ระบบขาย'} ซึ่งไม่เก็บขั้นนี้`:waiting?'รอเชื่อมแหล่งข้อมูลยอดขาย':fromSales?(key==='inquiry'?'ทีมยังไม่กรอกคนทักในช่วงนี้':key==='deposits'?'ระบบขายยังไม่มีข้อมูลมัดจำในช่วงนี้':leadsCut?`Lead มีข้อมูลตั้งแต่ ${dateLabel(LEADS_TRACKED_SINCE)} (ก่อนหน้านั้นกรอกใน sheet) · เลือกช่วงตั้งแต่ ${dateLabel(LEADS_TRACKED_SINCE)} เพื่อดูยอดรวม`:'ช่วงนี้ยังไม่มีข้อมูลจากระบบขาย'):'ข้อมูลยังไม่ครบหรือรวมข้ามแพลตฟอร์มไม่ได้ ลองเลือกแพลตฟอร์มเดียว';
  const shownMetrics=metricsOf(Boolean(sales));
  const label=shownMetrics.find(m=>m[0]===key)[1];
  const additive=ADDITIVE_TREND_KEYS.includes(key);
  const chartType=mode==='bar'?'bar':'line';
  const paint=(d)=>{
    const base={label:d.label,data:d.data,daily:d.daily,kind:d.kind,borderColor:d.color};
    if(chartType==='bar') return {...base,...barSeries(d.kind==='compare'?`${COMPARE}80`:d.color,{openFrom:d.kind==='main'?result.openFrom:null})};
    const line={...base,backgroundColor:d.color,...lineSeries(result.days.length,{openFrom:d.kind==='main'?result.openFrom:null})};
    if(d.kind==='compare') return {...line,borderDash:[5,5]};
    if(d.dashed) return {...line,borderDash:[6,3]};
    if(d.kind==='target') return {...line,borderDash:[2,3],borderWidth:1.5,pointRadius:0,pointHoverRadius:3};
    // ไม่มีพื้นใต้เส้นในโหมดสะสม — เส้น/แท่งไม่มี สะสมก็ไม่มี (อาร์ต 9 ธ.ค. 69 "บางอันมีไม่เหมือนกัน")
    return line;
  };
  /* รื้อ 21 ก.ย. ค่ำ (อาร์ตขอ): เดิมยัดทุกอย่างบรรทัดเดียว "ช่วงเทียบ (17 ส.ค.): ฿284,771.61 · วันนั้น ฿14,453.10" อ่านยาก
     → ชื่อเส้น + ตัวเลขหลักบรรทัดแรก · "เฉพาะวันนั้น" แยกบรรทัดย่อหน้าใต้ (Chart.js: label คืน array = หลายบรรทัดต่อเส้น) */
  const tooltipLabel=(c)=>{
    const d=c.dataset;
    const priorDay=d.kind==='compare'&&result.priorDays[c.dataIndex]?` ${dayLabel(result.priorDays[c.dataIndex])}`:'';
    const main=`${d.label}${priorDay}  ${format(key,c.parsed.y)}`;
    const daily=d.daily&&d.daily[c.dataIndex]!=null?`      เฉพาะวันนั้น ${format(key,d.daily[c.dataIndex])}`:null;
    return daily?[main,daily]:main;
  };
  /* คำอธิบายเส้นเป็น "เส้น" ตามรูปจริง (ประ/ทึบ) — ค่าเริ่มของ Chart.js วาดเป็นกล่องทึบ เส้นประกลายเป็นก้อนเทาเบลอ
     จอแคบ: ป้ายวันที่ใต้กราฟ 12 ป้ายชนกัน → เหลือ 5 (รีวิว UX 25 ก.ย.) */
  /* legend สร้างเอง: สีแท่งเป็นฟังก์ชัน (จางวันที่ยังไม่จบ) Chart.js เลยวาดกล่องว่าง — แท่ง = กล่องสี · เส้น = เส้นประ/ทึบตามรูปจริง
     ทุกแบบมีสัญลักษณ์สีครบทุกชุด (อาร์ต 9 ธ.ค. 69) */
  const legendLabels={usePointStyle:true,boxWidth:chartType==='bar'?10:28,boxHeight:10,generateLabels:(chart)=>chart.data.datasets.map((d,i)=>{
    const hidden=chart.isDatasetVisible?.(i)===false;
    // fontColor ต้องใส่เอง — ไม่ใส่ Chart.js วาดตัวหนังสือสีดำบนพื้นมืด (อาร์ต 9 ธ.ค. 69)
    const fontColor=chartColor.inkSoft();
    if(chartType==='bar'){const c=d.kind==='compare'?`${COMPARE}80`:d.borderColor;return {text:d.label,fillStyle:c,strokeStyle:c,lineWidth:0,pointStyle:'rectRounded',datasetIndex:i,hidden,fontColor};}
    return {text:d.label,fillStyle:d.borderColor,strokeStyle:d.borderColor,lineWidth:2,lineDash:d.borderDash??[],pointStyle:'line',datasetIndex:i,hidden,fontColor};
  })};
  const narrow = useMediaQuery('(max-width: 640px)');
  const desktop = useMediaQuery('(min-width:1024px) and (hover:hover) and (pointer:fine)');
  const font = { family: chartFont.text(), ...(desktop && { size: chartFont.size(15) }) };
  const axisText = { font, color: chartColor.inkSoft() };
  const cumulativeBlocked=chosenMode==='cumulative'&&mode!=='cumulative';
  const needsTarget=mode==='cumulative'&&v.monthView&&!result.splitOn&&additive&&!waiting&&!blank&&result.target==null;
  const segment=fromSales && ['new','old'].includes(v.revenueBasis) && ['revenue','roas','pctAds','leads','deposits','orders'].includes(key);
  const head=brandId?v.brands.find(b=>b.id===brandId):v.summary;
  const splitMissing=segment && (['leads','orders','deposits'].includes(key)||head?.splitIncomplete);
  const ratioNote=fromSales&&key==='pctAds'&&head?.revenue<=0&&head?.revenue!=null?'ยอดขายไม่เป็นบวก จึงคำนวณ %Ads ไม่ได้'
    :fromSales&&key==='roas'&&(head?.includedSpend??head?.spend)===0?'ไม่มีค่าแอด จึงคำนวณ ROAS ไม่ได้':null;
  const partialTarget=key==='revenue'&&!brandId?v.summary?.partialTarget:null;
  return <section className="aw-panel aw-trends"><h2 className="aw-section-label">ตัวชี้วัดและแนวโน้ม <span>{/* ป้ายช่วงชุดเดียวกับหัวหน้า — ช่วงว่าง (วันที่ 1 เดือนนี้) ไม่ขึ้น "1 ต.ค. – 30 ก.ย." (รีวิวโค้ด 28 ก.ย.) */}{v.rangeLabel ?? (new Date(v.range.end) > new Date(v.range.start) ? `${dayTh(v.range.start)} – ${dayTh(new Date(v.range.end)-1)}` : dayTh(v.range.start))}</span></h2>
    <div className="aw-trend-controls"><MetricTabs>{shownMetrics.map(([k,l])=><button key={k} aria-pressed={key===k} aria-selected={key===k} onClick={(e)=>{setKey(k);e.currentTarget.scrollIntoView?.({block:'nearest',inline:'nearest'});}}>{l}</button>)}</MetricTabs>
      <div className="aw-trend-view"><div className="aw-seg" role="group" aria-label="รูปแบบกราฟ">{TREND_MODES.map(([k,l])=>{const blocked=k==='cumulative'&&!canCumulate(key);return <button key={k} type="button" aria-pressed={mode===k} disabled={blocked} title={blocked?`${label} สะสมไม่ได้`:undefined} onClick={()=>chooseMode(k)}>{l}</button>;})}</div>
      <label title={canSplit?undefined:'ยอดขายจากระบบขายไม่แยกตามแพลตฟอร์มโฆษณา'}><input type="checkbox" checked={split&&canSplit} disabled={!canSplit} onChange={e=>setSplit(e.target.checked)}/>แยก{brandId?'แพลตฟอร์ม':'แบรนด์'}</label></div></div>
    {/* หัวกราฟแบบเดียวทุกโหมด (อาร์ต 9 ธ.ค. 69 "ถ้าไม่เอาคือไม่เอาเลย"): ตัวเลขทั้งช่วง + เทียบช่วงก่อน
        เดิมสะสมมี "/ เป้า" + หน้าปัด mini + ประโยคจังหวะ ซ้ำกับการ์ดยอด/งบด้านบน → เอาออก · เป้าดูจากเส้นเป้าตามจังหวะในกราฟสะสม */}
    <div className="aw-trend-total">
      <div className="aw-trend-num">
        <b>{format(key,result.current)}</b>
        {segment&&<span>{v.revenueBasis==='new'?'ลูกค้าใหม่':'ลูกค้าเก่า'}</span>}
        {fromSales&&key==='cac'&&<span>ต่อออเดอร์ลูกค้าใหม่</span>}
        {fromSales&&['inquiry','cpl'].includes(key)&&['new','old'].includes(v.revenueBasis)&&<span>ทุกกลุ่มลูกค้า</span>}
        {key==='frequency'&&result.current!=null&&<span>เฉลี่ยถ่วงตามการเข้าถึงรายโฆษณาแต่ละวัน</span>}
        {result.partial&&result.current!=null&&<span>เฉพาะวันที่มีข้อมูล</span>}
        <span>{result.delta==null?'เทียบไม่ได้':`${result.delta>=0?'+':''}${fmtNum(result.delta, 2)}%`} · {v.compareLabel}</span>
        {result.funnelOnly&&v.funnelExcluded?.length>0&&<span className="aw-chip">ไม่รวม {v.funnelExcluded.join(' · ')}</span>}
      </div>
    </div>
    {result.current==null&&<p className="aw-key">{blank||waiting||leadsCut ? emptyNote : splitMissing ? 'ข้อมูลแยกกลุ่มลูกค้ายังไม่ครบช่วงที่เลือก' : result.note ?? ratioNote ?? emptyNote}</p>}
    {cumulativeBlocked&&<p className="aw-key">{label} นับคนซ้ำข้ามวันได้ จึงแสดงรายวัน</p>}
    <ChartBox type={chartType} height={340} ariaLabel={`${label}${mode==='cumulative'?'สะสม':'รายวัน'}`} data={{labels:result.days.map(dayLabel),datasets:result.datasets.map(paint)}} options={baseOpts({
      plugins: {
        legend: { display: true, position: 'bottom', labels: { ...legendLabels, font } },
        tooltip: { titleFont: font, bodyFont: font, callbacks: { label: tooltipLabel } },
      },
      scales: {
        x: { ticks: { ...axisText, maxRotation: 0, autoSkip: true, maxTicksLimit: narrow ? 5 : 12 } },
        y: { beginAtZero: true, ticks: { ...axisText, precision: COUNT_KEYS.includes(key) ? 0 : undefined, callback: n => tick(key, n) } },
      },
    })}/>
    {needsTarget&&<p className="aw-key">{partialTarget
      ? `มีเป้า ${partialTarget.count}/${partialTarget.total} แบรนด์ จึงไม่มีเส้นเป้ารวม`
      : segment ? 'เป้ากลุ่มนี้ไม่ครบ จึงไม่มีเส้นเป้า' : 'ยังไม่ตั้งเป้าเดือนในระบบขาย'}</p>}
  </section>;
}

function MetricTabs({ children }) {
  const compact = useMediaQuery(compactLayout);
  const tabs = useRef(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  useEffect(() => {
    if (!compact) return;
    const el = tabs.current;
    const measure = () => {
      const { clientWidth, scrollLeft, scrollWidth } = el;
      setEnds({ start: scrollLeft < 1, end: scrollLeft + clientWidth >= scrollWidth - 1 });
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer?.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [compact, children.length]);
  const list = <div className="aw-tabs" ref={tabs}>{children}</div>;
  if (!compact) return list;
  const move = direction => {
    const el = tabs.current;
    el.scrollBy({ left: direction * Math.max(80, el.clientWidth - 72) });
  };
  return <div className="aw-metric-rail">
    <IconButton label="เลื่อนดูตัวชี้วัดก่อนหน้า" disabled={ends.start} onClick={() => move(-1)}><ChevronLeft size={16}/></IconButton>
    {list}
    <IconButton label="เลื่อนดูตัวชี้วัดถัดไป" disabled={ends.end} onClick={() => move(1)}><ChevronRight size={16}/></IconButton>
  </div>;
}
