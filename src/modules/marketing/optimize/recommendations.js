import { ACTION_RULES } from "../adsOverview.js";
import { dayOf } from "./optimizeFormat.js";
import { addDays, cash, delta, measure, num, percent } from "./optimizeAnalysis.js";
import { campaignDays, confirmedOutcomes } from "./outcomeMath.js";
import { followUp, isIntervention, sameCampaign } from "./changeTracking.js";

export const formats = { image:"ภาพเดี่ยว", carousel:"อัลบั้ม", video:"วิดีโอ", text:"ข้อความ" };
export const PICK_RULES = { minPeers:5, minViews:500, lift:1.5, minOrders:3, minDates:2, minDays:3 };
const HOUR = 3600000;
const key = (...parts) => JSON.stringify(parts);
const pageKey = p => key(p.brand,p.account,p.page);
const storyKey = p => key(p.brand,p.account,p.story);
const amount = n => Number.isFinite(n) && n >= 0;
const median = values => {
  const a = [...values].sort((x,y) => x-y);
  return (a[Math.floor((a.length-1)/2)] + a[Math.floor(a.length/2)])/2;
};
const bySales = (a,b) => b.sales.contribution-a.sales.contribution || b.sales.orders-a.sales.orders;

function sample(p) {
  const hours = (Date.parse(p.sampled)-Date.parse(p.published))/HOUR;
  return hours >= 24 && hours < 48 && amount(p.organic) && p.paid === 0 ? hours : null;
}

function verdict(post, all) {
  const hold = why => ({ status:"hold", label:"รอข้อมูล", why });
  const skip = why => ({ status:"skip", label:"ยังไม่แนะนำ", why });
  if (post.eligible === false) return skip("Meta ไม่อนุญาตให้โปรโมตโพสต์นี้");
  if (post.recent || post.used || post.paid > 0) return skip("พบการใช้โพสต์นี้ในโฆษณาแล้ว");
  if (post.age < 24) return hold("โพสต์ยังไม่ครบ 24 ชั่วโมง");
  if (post.eligible !== true) return hold("ยังไม่ได้รับผลตรวจสิทธิ์โปรโมต");
  if (post.hours == null) return hold(post.age < 48 ? "รอยอดดูแยกจากโฆษณารอบถัดไป" : "ขาดยอดดูแยกโฆษณาช่วง 24–48 ชม.");
  const peers = all.filter(p => p.format === post.format && Date.parse(p.sampled) < Date.parse(post.published) &&
    p.age-post.age <= 90*24 && p.hours != null && Math.abs(p.hours-post.hours)<=6);
  const count = peers.length;
  if (count < PICK_RULES.minPeers) return hold("มี" + formats[post.format] + "อายุใกล้กัน " + count + "/" + PICK_RULES.minPeers + " โพสต์");
  const typical = median(peers.map(p => p.organic));
  if (!(typical > 0)) return hold("ค่ากลางของเพจเป็นศูนย์");
  const lift = post.organic / typical;
  const proof = { count, lift, typical };
  const why = num(post.organic) + " วิวธรรมชาติ · ปกติ " + num(typical);
  if (lift < 1) return { ...skip(why), ...proof };
  if (post.organic < PICK_RULES.minViews || lift < PICK_RULES.lift) return { ...hold(why), ...proof, label:"ยังไม่เด่น" };
  return { ...proof, status:"try", label:"น่าลองยิง", why };
}

// Only one explicit, unreplaced and source-checked post reference per campaign-day
// can contribute. Revenue for the brand, ad clicks and estimated purchases never enter.
function linkedSales(sales) {
  const byPost = new Map();
  for (const s of sales) {
    if (!s.story || ![s.spend,s.gross,s.refunds,s.costs,s.orders].every(amount) || s.gross<s.refunds) continue;
    const id = storyKey(s);
    if (!byPost.has(id)) byPost.set(id,[]);
    byPost.get(id).push({ record:s, day:s.day, spend:s.spend, valid:true, matched:true });
  }
  return byPost;
}

export function pageRecommendations({ pages, posts, sales, at }) {
  const groups = new Map(), fresh = [], past = [], evidence = [], unavailable = [];
  const time = Date.parse(at);
  for (const page of pages) {
    const elapsed = (time-Date.parse(page.checked))/HOUR;
    if (!["ready","partial","insights"].includes(page.state) || !(elapsed>=0 && elapsed<=36)) {
      unavailable.push(page);
      continue;
    }
    groups.set(pageKey(page),{ page, entries:new Map() });
  }
  const linked = linkedSales(sales);
  for (const p of posts) {
    const group = groups.get(pageKey(p));
    const age = (time-Date.parse(p.published))/HOUR;
    if (!group || !p.story?.startsWith(p.page+"_") || !(age>=0 && age<=180*24) || !formats[p.format]) continue;
    const records = (linked.get(storyKey(p)) ?? []).filter(d =>
      d.day >= new Date(Date.parse(p.published)+7*HOUR).toISOString().slice(0,10));
    const item = { ...p, key:storyKey(p), age, pageName:group.page.name, hours:Date.parse(p.sampled)<=time ? sample(p) : null,
      dates:new Set(records.map(r => r.day)).size, sales:confirmedOutcomes(records) };
    group.entries.set(p.story,item);
  }
  for (const { entries } of groups.values()) {
    const all = [...entries.values()];
    for (const p of all) {
      if (p.age <= 7*24) fresh.push({ ...p, ...verdict(p,all) });
      if (!p.sales) continue;
      evidence.push(p);
      if (p.sales.orders >= PICK_RULES.minOrders && p.dates >= PICK_RULES.minDates &&
          p.sales.contribution>0 && p.age>=30*24 && p.eligible === true && !p.recent) {
        past.push({ ...p, status:"reuse", label:"ลองใช้อีกครั้ง",
          why:num(p.sales.orders)+" ออเดอร์ · หลังคืนเงิน "+cash(p.sales.net) });
      }
    }
  }
  const rank = { try:0, hold:1, skip:2 };
  fresh.sort((a,b) => rank[a.status]-rank[b.status] || (b.lift??0)-(a.lift??0) || a.age-b.age);
  return { fresh, past:past.sort(bySales), briefs:contentBriefs(evidence), unavailable };
}

const ideas = {
  video:"เริ่มคลิปด้วยผลงานจริง แล้วให้ลูกค้าเล่าว่าทำไมถึงเลือก",
  image:"ใช้ภาพผลงานจริงมุมใหม่ เปิดด้วยประโยชน์หนึ่งข้อ",
  carousel:"เริ่มด้วยผลงานจริง ตามด้วยรายละเอียดและขั้นตอนสั่ง",
  text:"เปิดด้วยคำถามที่ลูกค้าถามบ่อย แล้วตอบพร้อมตัวอย่างงานจริง",
};
function contentBriefs(evidence) {
  const groups = new Map();
  for (const post of evidence) {
    const id = key(pageKey(post),post.format);
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(post);
  }
  return [...groups.values()].flatMap(posts => {
    const total = metric => posts.reduce((sum,p) => sum+p.sales[metric],0);
    const sales = { orders:total("orders"),net:total("net"),contribution:total("contribution") };
    if (sales.contribution<=0 || sales.orders<PICK_RULES.minOrders) return [];
    const examples = posts.filter(p => p.sales.contribution>0 && p.sales.orders>0).sort(bySales);
    const best = examples[0];
    if (!best) return [];
    const hook = /รีวิว|ลูกค้าจริง|ส่งมอบ/.test(best.caption) ? "รีวิวลูกค้า" :
      /เทียบ|เปรียบ|ต่างกัน/.test(best.caption) ? "เปรียบเทียบตัวเลือก" :
      /เบื้องหลัง|ขั้นตอน/.test(best.caption) ? "เบื้องหลังการผลิต" : "ผลงานจริง";
    return [{ best,examples,count:posts.length,sales,title:formats[best.format]+" · "+hook,
      brief:ideas[best.format]+" คงข้อเสนอเดิม แล้วเทียบออเดอร์และยอดหลังคืนเงินกับต้นฉบับ" }];
  }).sort(bySales);
}

export function tiredAds(row,w,fresh) {
  if (row.provider!=="meta" || !row.comparable || row.blocked || row.stale || row.sourceIssue ||
      row.group==="off" || row.latest?.learning || w.days<2 || w.end!==addDays(w.today,-1)) return [];
  const ads = new Map();
  for (const f of row.rows) {
    if (!f.ad) continue;
    if (!ads.has(f.ad)) ads.set(f.ad,[]);
    ads.get(f.ad).push(f);
  }
  return [...ads.values()].flatMap(facts => {
    const now = facts.filter(f => f.day>=w.start), prior = facts.filter(f => f.day<=w.until);
    if (now.length!==w.days || prior.length!==w.days || facts.some(f=>f.provisional || f.sourceIssue || f.unverified)) return [];
    const a = measure(now), b = measure(prior);
    const current = now.find(f=>f.day===w.end);
    const drop = delta(a.ctr,b.ctr);
    if (a.count!==w.days || b.count!==w.days || !(current?.spend>0) ||
      (current.adStatus && current.adStatus!=="ACTIVE") || drop==null || drop > -100*ACTION_RULES.fatigueCtrDrop ||
      Math.min(a.impressions,b.impressions)<ACTION_RULES.fatigueMinImpressions ||
      !now.every(f=>f.reach>0 && f.impressions>=f.reach)) return [];
    const frequency = a.impressions / now.reduce((sum,f)=>sum+f.reach,0);
    if (frequency<ACTION_RULES.fatigueFreq) return [];
    const story = current.story, page = story?.split("_")[0];
    const verified = current.adStatus==="ACTIVE" && Date.parse(current.adChecked)>=Date.parse(w.end+"T00:00:00+07:00")
      && facts.every(f=>f.story===story && f.format===current.format);
    const replacement = verified && page && fresh.find(p => p.status==="try" && p.account===row.account &&
      p.brand===row.brandId && p.page===page && p.story!==story && p.format===current.format);
    return [{ row, ad:current.ad, name:current.creative || "ชิ้นงาน", drop, frequency, now:a, prev:b, replacement }];
  }).sort((a,b)=>b.now.spend-a.now.spend);
}

function confirmedPeriods(row,w,sales) {
  const records = sales.filter(s => s.brand===row.brandId && s.account===row.account && s.campaign===row.id &&
    [s.spend,s.gross,s.refunds,s.costs,s.orders].every(amount) && s.refunds<=s.gross);
  const days = campaignDays(records.map(s=>({ ...s, record:s, valid:true })),row.rows);
  const summary = (from,to) => {
    const dates = days.filter(s => s.matched && s.day>=from && s.day<=to);
    return dates.length===w.days && new Set(dates.map(d=>d.day)).size===w.days ? confirmedOutcomes(dates) : null;
  };
  const now = summary(w.start,w.end), prev = summary(w.before,w.until);
  return now && prev ? { now,prev } : null;
}

export function allocation(row,w,sales,tired=false) {
  const wait = why => ({ row, direction:"wait", label:"รอดู", why });
  if (row.group==="off" || row.node?.status?.on===false) return wait("แคมเปญหยุดอยู่");
  if (row.intervention) return wait("ตรวจผลครั้งก่อน แล้วค่อยปรับงบ");
  if (row.latest?.learning) return wait("ยังอยู่ระหว่างเรียนรู้");
  if (row.stale || row.mixed || !row.comparable || row.blocked || row.sourceIssue || row.liveOnly ||
    row.syncHeld || row.previousEventIssue || !row.unit || row.currency!=="THB") return wait("ตรวจวัน ข้อมูลรายจ่าย และหน่วยวัดให้ตรงกันก่อน");
  if (w.end!==addDays(w.today,-1) || w.days<PICK_RULES.minDays) return wait("ใช้ข้อมูลถึงเมื่อวานอย่างน้อยช่วงละ 3 วัน");
  if (row.node?.status?.on !== true && !["ACTIVE","ENABLED"].includes(row.latest?.status)) return wait("ยังยืนยันสถานะเปิดใช้งานไม่ได้");
  if (!(row.now.spend>0 && row.prev.spend>0)) return wait("ขาดค่าใช้จ่ายสำหรับเทียบสองช่วง");
  const periods = confirmedPeriods(row,w,sales);
  if (!periods) return wait("รอยอดขายยืนยันครบทั้งสองช่วงและค่าแอดตรงรายวัน");
  const { now,prev } = periods;
  const proof = { row, now, prev, why:"หลังหักต้นทุนและค่าแอด " + cash(prev.contribution)+" → "+cash(now.contribution) };
  if (now.contribution<0 && prev.contribution<0 && Math.min(prev.spend,now.spend)>=ACTION_RULES.wasteSpend) {
    return { ...proof,direction:"less",label:"เสนอให้ลด" };
  }
  if (tired) return wait("ลองเปลี่ยนชิ้นงานก่อนเพิ่มงบ");
  if (Math.min(prev.orders,now.orders)<5 || Math.min(row.now.results,row.prev.results)<10) return wait("ฐานน้อย · ต้องมี 5 ออเดอร์และ 10 ผลต่อช่วง");
  if (now.roas>=ACTION_RULES.scaleRoas && now.contribution>0 && now.contribution>prev.contribution &&
      now.orders>=prev.orders && now.roas>=prev.roas && row.change!=null && row.change<=0) {
    return { ...proof,direction:"more",label:"เสนอให้เพิ่ม" };
  }
  return { ...proof, direction:"wait",label:"คงงบ" };
}

export function followRecommendations(events,campaigns,list,today,sales=[]) {
  return events.flatMap(event => {
    const row = list.find(r => sameCampaign(event,r));
    if (!row || !event.changes.some(isIntervention)) return [];
    const result = followUp(event,campaigns,today);
    const { change, before, after } = result;
    let label = result.status, why = event.manual?.detail || event.changes.filter(isIntervention).map(c=>c.label).join(" · ");
    let tone = "hold", outcome = "";
    if (result.pending && !result.mixed) label = "ดูผล " + dayOf(addDays(event.day,8));
    if (change != null) {
      const low = Math.min(before.results,after.results)<10 || !(before.spend>0 && after.spend>0);
      const volume = after.results-before.results;
      const better = change<0 && volume>=0, worse = change>0 && volume<=0;
      label = low ? "ฐานน้อย" : better ? "ต้นทุนลด ผลไม่ลด" : worse ? "ต้นทุนเพิ่ม ผลไม่เพิ่ม" :
        change===0 && volume===0 ? "ทรงตัว" : "ผลยังไม่ชัด";
      tone = low ? "hold" : better ? "try" : worse ? "skip" : "hold";
      why = "ต้นทุนต่อผล " + percent(change)+" · "+num(before.results)+" → "+num(after.results)+" "+result.unit;
      const source = campaigns.filter(r=>sameCampaign(event,r));
      const confirmed = source.length===1 && result.currency==="THB" && confirmedPeriods(source[0],{
        days:7,before:addDays(event.day,-7),until:addDays(event.day,-1),start:addDays(event.day,1),end:addDays(event.day,7),
      },sales);
      if (confirmed) {
        const {prev,now} = confirmed;
        outcome = "หลังหักต้นทุนและค่าแอด "+cash(prev.contribution)+" → "+cash(now.contribution);
        if (better && now.contribution<prev.contribution) {
          label = "ต้นทุนต่อผลลด แต่เงินเหลือลดลง";
          tone = "hold";
        }
      } else if (event.manual?.kind==="budget") {
        outcome = "ยอดขายยืนยันยังไม่ครบ 7 วันทั้งสองช่วง";
        if (tone==="try") tone = "hold";
      }
    }
    return [{ event,row,result,label,why,tone,outcome }];
  });
}
