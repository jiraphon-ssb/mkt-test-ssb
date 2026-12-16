import { useId, useRef, useState } from "react";
import { ArrowRight, Check, ChevronUp, Undo2 } from "lucide-react";
import { UnitText } from "../../../foundation/design/UnitText.jsx";
import { Button } from "../../../foundation/design/controls.jsx";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { BrandMark } from "../ads/BrandMark.jsx";
import { dayText, spanText } from "../campaigns/campaignInsights.js";
import { CampaignName } from "./ComparisonGaps.jsx";
import { addDays, cash, channels, num, percent } from "./optimizeAnalysis.js";
import { gapGuide, jobGuide } from "./reviewGuidance.js";
import "./inbox.css";

const tabs = { check:"ควรตรวจ", wait:"รอข้อมูล", done:"ตรวจแล้ว", watch:"ติดตาม" };
function byStatus(list, report) {
  const groups = { check:[], wait:[], done:[], watch:[] };
  const entries = new Map();
  // The comparison report also includes active settings with no delivery rows.
  // A campaign in both lists is always one task, keyed by scoped inventory ID.
  for (const r of list) entries.set(r.node?.id ?? r.key, { job:r, node:r.node, gap:r.gap, forecast:r.gap?.forecast });
  if (report) for (const entry of Object.values(report.groups).flat()) entries.set(entry.node.id,entry);
  for (const [id, entry] of entries) {
    const { job:r, forecast:f } = entry;
    const group = r?.done ? "done" : r?.group==="off" ? "watch"
      : r?.group==="check" || f?.kind==="ending" ? "check"
      : f?.kind==="wait" || r?.group==="waiting" ? "wait"
      : r?.group==="watch" && !r.signals.length && !r.intervention && !r.gap ? "watch" : "check";
    groups[group].push({ ...entry,id });
  }
  const priority = e => e.job?.group==="check" && e.job.complete && e.job.now.results===0 ? 0
    : e.forecast?.kind==="ending" ? 1 : e.job?.group==="check" ? 2 : 3;
  groups.check.sort((a,b)=>priority(a)-priority(b));
  groups.wait.sort((a,b)=>(a.forecast?.wait ?? Infinity)-(b.forecast?.wait ?? Infinity));
  return groups;
}

const summary = (why, action, tone) => ({ why, action, tone });
function headline({ job:r, forecast:f }, guide) {
  const chat = r?.event==="messaging_conversation_started_7d";
  if (r?.group==="check" && r.complete && r.now.results===0 && r.now.spend>0) {
    return summary(<><span>ใช้ {cash(r.now.spend,r.currency)}</span> <b>ได้ 0 {chat ? "แชท" : r.unit}</b></>,chat ? "เช็กแชท" : "ตรวจผล","bad");
  }
  if (f?.kind==="ending") return summary(<>จบก่อนข้อมูลครบ <b>{f.shortfall} วัน</b></>,"ดูวันจบ","warn");
  if (f?.kind==="wait") return summary(<>รออีก {f.wait} วัน <span>· {dayText(f.ready)}</span></>,"ดูช่วงเทียบ","wait");
  if (!r || !r.comparable || r.intervention || r.group==="off") {
    return summary(<UnitText>{guide.why}</UnitText>,r?.intervention ? "ดูหลังปรับ" : "ดูสาเหตุ","wait");
  }
  if (r.signals.length) return summary(<UnitText>{guide.why}</UnitText>, r.provider==="google" ? "ดูที่มา" : "เทียบชิ้นงาน","warn");
  if (r.change!=null && ["test","check"].includes(r.group)) {
    return summary(<>{chat ? "ค่าแชท" : "ต้นทุนต่อผล"} <b>{percent(r.change)}</b></>,
      r.group==="test" ? "ดูโอกาส" : "ดูสาเหตุ",r.group==="test" ? "good" : "bad");
  }
  return summary(<UnitText>{guide.why}</UnitText>,"ดูแนวโน้ม","wait");
}

function Evidence({ entry, periods }) {
  const { job:r, gap, forecast:f } = entry;
  if (f?.kind==="ending" || f?.kind==="wait") return <dl className="oq-days">
    <div><dt>มีข้อมูลต่อเนื่อง</dt><dd>{f.run} / {f.required} วัน</dd></div>
    {f.kind==="ending" ? <>
      <div><dt>{f.bySets ? "ชุดโฆษณาจบ" : "กำหนดจบ"}</dt><dd>{dayText(f.end)}</dd></div>
      <div><dt>ต้องมีถึง</dt><dd>{dayText(f.neededThrough)}</dd></div>
    </> : <>
      <div><dt>เก็บถึง</dt><dd>{dayText(addDays(f.ready,-1))}</dd></div>
      <div><dt>คาดว่าเทียบได้</dt><dd>{dayText(f.ready)}</dd></div>
    </>}
  </dl>;
  if (r?.comparable || (r?.complete && !r.mixed)) {
    const rows = r.comparable ? [[periods.previous,r.prev],[periods.label,r.now]] : [[periods.label,r.now]];
    return <div className="oq-table"><table aria-label={"ผลของ "+r.name}>
      <thead><tr><th>{r.signals.length ? "ทั้งแคมเปญ" : "ช่วง"}</th><th>ใช้ไป</th><th>คลิก</th><th>{r.unit}</th></tr></thead>
      <tbody>{rows.map(([period,side])=><tr key={period}>
        <th scope="row">{period}</th><td>{cash(side.spend,r.currency)}</td><td>{num(side.clicks)}</td><td>{num(side.results)}</td>
      </tr>)}</tbody>
    </table></div>;
  }
  if (!gap) return null;
  return <dl className="oq-days">{[gap.prev,gap.now].map((p,i)=><div key={i}>
    <dt>{spanText(p.start,p.end)}</dt><dd>{p.count} / {p.days} วัน</dd></div>)}</dl>;
}

function Task({ entry, expanded, toggle, brands, periods, team, inspect, go, onOpen, review, undo, checking }) {
  const details = useId();
  const { job:r, node, forecast:f } = entry;
  const item = r ?? node, platform = node?.platform ?? channels[r.provider];
  const zero = r?.group==="check" && r.complete && r.now.results===0 && r.now.spend>0;
  const guide = !zero && (!r || f?.kind==="ending" || f?.kind==="wait")
    ? gapGuide(entry, () => r ? inspect(r) : onOpen(node),onOpen) : jobGuide(r,"",inspect,go,onOpen);
  const { why,action,tone } = headline(entry,guide);
  const canUndo = !team || r?.reviewer?.canUndo;
  const writable = !team || (team.ready && team.canWrite && !team.saving && r?.write && !r.liveOnly);
  return <article className="oq-task" data-tone={tone}>
    <button type="button" className="oq-row" onClick={toggle} aria-expanded={expanded} aria-controls={expanded ? details : undefined}>
      <span className="oq-title">
        <strong><CampaignName name={item.name}/></strong>
        <span className="oq-meta"><span aria-hidden><BrandMark brand={brands.get(item.brandId)} size={17}/></span>{item.brand}
          <span aria-hidden><PlatformIcon channel={platform} size={15}/></span>{platform}{node?.accountLabel && " · "+node.accountLabel}</span>
      </span>
      <span className="oq-why">{why}</span>
      <span className="oq-action">{expanded ? <>ปิดรายละเอียด<ChevronUp size={17}/></> : <>{r?.done ? "ดูผลตรวจ" : action}<ArrowRight size={17}/></>}</span>
    </button>
    {expanded && <div className="oq-expanded" id={details}>
      <Evidence entry={entry} periods={periods}/>
      <div className="oq-next">
        {f?.kind==="ending" && zero && <strong>จบก่อนข้อมูลครบ {f.shortfall} วัน</strong>}
        {r?.reviewer && <small>ตรวจโดย {r.reviewer.name}</small>}
        <p><UnitText>{guide.next}</UnitText></p>
        <div className="oq-buttons">
          <button className="cw-link" onClick={guide.run}>{!r && (f?.kind!=="ending" || f.bySets) ? "ดูการตั้งค่า" : guide.button}<ArrowRight size={15}/></button>
          {r && (r.done ? canUndo : f?.kind!=="wait" || zero) && <Button className="cw-btn" variant="primary"
            disabled={!writable || checking} onClick={()=>r.done ? undo(r) : review(r)}>
            {r.done ? <><Undo2 size={16}/>เลิกทำ</> : <><Check size={16}/>ตรวจแล้ว</>}
          </Button>}
        </div>
      </div>
    </div>}
  </article>;
}

export function CampaignInbox({ list, report, common, periods, w, activeOnly, applyPreset, reviewed, checking, resetScope, ...actions }) {
  const [tab,choose] = useState("check");
  const [open,setOpen] = useState(null);
  const header = useRef(null);
  const groups = byStatus(list,report);
  const items = groups[tab];
  const show = key => { choose(key); setOpen(null); };
  const total = Object.values(groups).reduce((n,g)=>n+g.length,0);
  const presets = common?.total && !checking ? [common.short,...common.options.slice(1)] : [];
  const change = async (r,action) => {
    const ok = await actions[action](r);
    if (!ok) return;
    setOpen(null);
    header.current?.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  };
  const undo = r => change(r,"undo");
  const review = r => change(r,"review");
  const empty = {check:groups.done.length ? "ตรวจครบแล้ว" : "ไม่มีแคมเปญที่ต้องตรวจ",
    done:"ยังไม่ได้ตรวจแคมเปญ", wait:"ไม่มีแคมเปญที่รอข้อมูล", watch:"ไม่มีแคมเปญที่ติดตาม"};
  return <section className="oq" aria-label="คิวแคมเปญ">
    <div className="oq-top">
      <nav ref={header} aria-label="สถานะงาน">{Object.entries(tabs).map(([key,name])=>
        (key!=="watch" || groups.watch.length>0 || key===tab) && <button key={key} aria-pressed={key===tab} onClick={()=>show(key)}>
          {name} <span>{groups[key].length}</span></button>)}</nav>
      <div className="oq-range">
        <span>{w.days ? <><span>{periods.label}</span> <span>เทียบ {periods.previous}</span></> : "วันนี้ · รอผลเมื่อจบวัน"}</span>
        {presets.length>0 && <div className="cw-segment" role="group" aria-label="ช่วงเทียบแคมเปญที่เปิดอยู่">
          {presets.filter(p=>p.pair).map(p=>{
            const active = activeOnly && p.pair.from===w.start && p.pair.before===w.before && p.pair.until===w.until;
            const text = p.pair.days+" วัน · เทียบได้ "+p.count+"/"+common.total+" แคมเปญที่เปิดอยู่";
            return <button key={p.key} aria-pressed={active} title={text} aria-label={text}
              onClick={()=>{if (!active) applyPreset(p);}}>{p.pair.days} วัน</button>;
          })}
        </div>}
      </div>
    </div>
    {tab!=="done" && reviewed && (!actions.team || reviewed.reviewer?.canUndo) && <div className="cd-reviewed" role="status">
      <span>ตรวจแล้ว · {reviewed.name}</span>
      <button className="cw-link" disabled={actions.team?.saving} onClick={()=>undo(reviewed)}><Undo2 size={15}/>เลิกทำ</button>
    </div>}
    {items.length===0 && <div className="oq-empty" role="status">
      {checking || actions.team && !actions.team.ready && !actions.team.problem ? "กำลังจัดลำดับงาน…"
        : !total ? <>ไม่พบแคมเปญในช่วงนี้ <button className="cw-link" onClick={resetScope}>ดูทุกช่องทาง</button></>
        : <>{empty[tab]} {tab==="check" && (groups.wait.length>0 || groups.watch.length>0) &&
          <button className="cw-link" onClick={()=>show(groups.wait.length ? "wait" : "watch")}>
            {groups.wait.length ? "ดูรายการที่รอข้อมูล" : "ดูแคมเปญที่ติดตาม"}<ArrowRight size={16}/></button>}</>}
    </div>}
    {items.map(entry=><Task key={entry.id} entry={entry} expanded={entry.id===open}
      toggle={()=>setOpen(open===entry.id ? null : entry.id)} {...actions} {...{ periods,review,undo,checking }}/>)}
  </section>;
}
