import { useState } from "react";
import { ArrowUpRight, ArrowRight, Check, Copy, ImageIcon } from "lucide-react";
import { Button } from "../../../foundation/design/controls.jsx";
import { postText } from "../../../../supabase/functions/_shared/postText.js";
import { WorkDialog } from "../campaigns/CampaignControls.jsx";
import { BrandMark } from "../ads/BrandMark.jsx";
import { PlatformIcon } from "../ads/PlatformIcon.jsx";
import { dayText } from "../campaigns/campaignInsights.js";
import { ActionLog } from "./ActionLog.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import { PageCoverage } from "./PageCoverage.jsx";
import { addDays, cash, channels, num, percent } from "./optimizeAnalysis.js";
import { formats, PICK_RULES } from "./recommendations.js";
import "./recommendations.css";

const postModes = ["posts","replace","reuse"];
const tabs = [["inbox","คิวงาน"],["posts","โพสต์"],["allocation","งบ"],["follow","หลังปรับ"],["briefs","คอนเทนต์"],["analysis","เจาะลึก"]];
export function RecommendationTabs({ mode, data, change }) {
  const counts = { posts:data.fresh.length,
    allocation:data.budgets.filter(b=>b.direction!=="wait").length, follow:data.follow.length, briefs:data.briefs.length };
  const active = postModes.includes(mode) ? "posts" : mode;
  return <nav className="ox-nav" aria-label="คำแนะนำ Optimize">
    {tabs.map(([id,name])=><button key={id} aria-pressed={id===active} onClick={()=>change(id)}>
      {name}{counts[id]>0 && <span>{counts[id]}</span>}</button>)}
  </nav>;
}

function CopyPlan({ text, label="คัดลอกแผน" }) {
  const [status,set] = useState("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); set("ok"); }
    catch { set("failed"); }
  };
  return <>
    <Button className="cw-btn" variant="primary" onClick={copy}>
      {status==="ok" ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
      {status==="ok" ? "คัดลอกแล้ว" : label}
    </Button>
    {status==="failed" && <textarea aria-label="คัดลอกเอง" readOnly onFocus={e=>e.target.select()} value={text} />}
  </>;
}

const caption = p => p.caption || formats[p.format]+" · "+dayText(new Date(Date.parse(p.published)+7*3600000).toISOString().slice(0,10));
const age = p => p.age<24 ? Math.floor(p.age)+" ชม." : Math.floor(p.age/24)+" วัน";
const safeLink = href=>/^https:\/\/(?:[a-z0-9-]+\.)*(?:facebook\.com|fb\.watch)\//i.test(href??"") ? href : null;
function Poster({ post, demo }) {
  const [failed,set] = useState(false);
  const safe = /^https:\/\/(?:[a-z0-9-]+\.)*(?:facebook\.com|fbcdn\.net|fbsbx\.com)\//i.test(post.picture??"") ||
    demo && post.picture?.startsWith("data:image/svg+xml,");
  return <span className="ox-art">
    {safe && !failed ? <img alt="" src={post.picture} loading="lazy" referrerPolicy="no-referrer" onError={()=>set(true)} />
      : <><ImageIcon size={28} aria-hidden />{formats[post.format]}</>}
  </span>;
}

function PostLink({ post }) {
  return safeLink(post.link) && <a className="cw-link" href={post.link} target="_blank" rel="noreferrer">
    เปิดโพสต์ <ArrowUpRight size={15} aria-hidden /></a>;
}

function PostTrial({ post, rows, team, today, close }) {
  const [choice, choose] = useState("");
  const [day,date] = useState(today);
  const row = rows.find(r=>r.key===choice);
  const first = [addDays(today,-90),new Date(Date.parse(post.published)+7*3600000).toISOString().slice(0,10)].sort()[1];
  const validDate = day<=today && day>=first;
  const save = async () => {
    if (!row || !validDate || team.saving) return;
    if (await team.refresh("log",{connection:row.account,campaign:row.id,kind:"creative",day,
      detail:postText("Optimize · "+post.label+" · ทดลอง "+caption(post),180)})) close();
  };
  return <details className="ox-trial">
    <summary>บันทึกเมื่อเริ่มทดลองแล้ว</summary>
    <p>บันทึกเฉพาะการปรับจริงที่ยังไม่มีในประวัติ</p>
    <Dropdown ariaLabel="แคมเปญที่ทดลอง" value={choice} onChange={choose}
      options={[["","เลือกแคมเปญ"],...rows.map(r=>[r.key,r.name])]} />
    <label>วันเริ่ม <input type="date" value={day} min={first} max={today} onChange={e=>date(e.target.value)}/></label>
    <Button className="cw-btn" disabled={!row || !validDate || team.saving} onClick={save}>บันทึกให้ทีม</Button>
    {team.problem && <p role="alert">{team.problem}</p>}
  </details>;
}

function PostDialog({ post:p, demo, close, campaigns=[], team, today }) {
  const rows = campaigns.filter(r=>r.brandId===p.brand && r.account===p.account);
  const trial = ["try","reuse"].includes(p.status);
  const instruction = p.status==="reuse" ? "เช็กราคาและวันจบข้อเสนอก่อนทดลองซ้ำ" : "ใช้โพสต์นี้เทียบกับตัวเดิมในกลุ่มเป้าหมายเดียวกัน";
  const plan = [demo && "ข้อมูลตัวอย่าง",p.pageName,caption(p),safeLink(p.link),p.why,instruction,
    "คงงบรวมและข้อเสนอเดิม เปลี่ยนเฉพาะชิ้นงาน เทียบต้นทุนต่อผลและยอดขายที่ยืนยันหลังครบ 7 วันเต็ม"].filter(Boolean).join("\n");
  return <WorkDialog title={p.label} subtitle={p.pageName+" · "+formats[p.format]+" · "+age(p)} onClose={()=>!team?.saving && close()}
    footer={<><PostLink post={p}/>{trial && <CopyPlan text={plan}/>}</>}>
    <div className="ox-post-detail">
      <Poster post={p} demo={demo}/>
      <div>
        <h3>{caption(p)}</h3>
        <p>{p.why}</p>
        {p.lift!=null && <>
          <p>ที่อายุ {Math.floor(p.hours)} ชม. · {num(p.lift)} เท่าของค่ากลาง</p>
          <p>เทียบ {p.count} โพสต์รูปแบบเดียวกันของเพจนี้ อายุห่างไม่เกิน 6 ชม. และยอดดูจากแอดเป็นศูนย์</p>
          <p>เกณฑ์ทดลอง {num(PICK_RULES.minViews)} วิวขึ้นไป และอย่างน้อย {PICK_RULES.lift} เท่าของค่ากลาง · ยังไม่ยืนยันแชทหรือยอดขาย</p>
        </>}
        {p.status==="reuse" && <p>ยืนยัน {p.dates} วัน · เหลือ {cash(p.sales.contribution)} หลังหักต้นทุนผันแปรและค่าแอดทั้งแคมเปญในวันที่ผูกยอด</p>}
        {trial && <><h3>แผนทดลอง</h3><p>{instruction}</p><p>คงงบรวมและข้อเสนอเดิม เปลี่ยนเฉพาะชิ้นงาน วัดต้นทุนต่อผลและยอดขายเมื่อครบ 7 วันเต็ม</p></>}
        {trial && team?.canWrite && rows.length>0 && <PostTrial post={p} {...{rows,team,today,close}}/>}
      </div>
    </div>
  </WorkDialog>;
}

function PostCards({ posts, demo, team, campaigns, today }) {
  const [key,select] = useState("");
  const current = posts.find(p=>p.key===key);
  return <div className="ox-posts">
    {posts.map(p => <button key={p.key} className="ox-post" onClick={()=>select(p.key)}>
      <Poster post={p} demo={demo}/>
      <span className="ox-post-body">
        <span className="ox-kicker">{p.pageName} · {age(p)}</span>
        <strong title={caption(p)}>{caption(p)}</strong>
        <span className="ox-verdict" data-kind={p.status}>
          {p.label}{p.lift!=null && <b>{num(p.lift)}×</b>}
        </span>
        <span className="ox-explain">{p.why}</span>
        <span className="ox-cta">{["try","reuse"].includes(p.status) ? "ดูแผนทดลอง" : "ดูเหตุผล"} <ArrowRight size={15} aria-hidden /></span>
      </span>
    </button>)}
    {current && <PostDialog post={current} {...{demo,team,campaigns,today}} close={()=>select("")}/>}
  </div>;
}

function Identity({ row, brands }) {
  return <span className="ox-kicker"><BrandMark brand={brands.get(row.brandId)} size={18} />{row.brand}
    <PlatformIcon channel={channels[row.provider]} size={15}/>{channels[row.provider]} {row.node?.accountLabel}</span>;
}

function Record({ row, team, go, today, kind, detail }) {
  if (!team?.ready || !team.canWrite || !row.node || row.liveOnly) return null;
  return <ActionLog r={row} {...{team,go,today}} suggestion={{kind,detail:postText("Optimize · "+detail,180)}}/>;
}

function Fatigue({ data, brands, inspect, team, go, today }) {
  const [key,select] = useState("");
  const current = data.fresh.find(p=>p.key===key);
  if (!data.tired.length) return <Empty>ยังไม่พบแอดที่เห็นซ้ำสูงพร้อมกับอัตราคลิกลดลงในข้อมูลที่เทียบได้ถึงเมื่อวาน</Empty>;
  return <div className="ox-lines">
    {data.tired.map(({ row,ad,name,frequency,drop,replacement:p })=>
      <article className="ox-line" key={JSON.stringify([row.key,ad])}>
        <div><Identity {...{row,brands}}/><h3>{name}</h3><p>{row.name}</p>
          <strong className="ox-verdict" data-kind="hold">อาจเริ่มล้า · เห็นซ้ำเฉลี่ยรายวัน {num(frequency)} ครั้ง · CTR {percent(drop)}</strong>
        </div>
        <div>{p ? <button className="ox-match" onClick={()=>select(p.key)}>
          <Poster post={p} demo={data.demo}/><span>ลองแทนด้วย {caption(p)}<small>{p.pageName} · {formats[p.format]} · วิว {num(p.lift)}×</small></span>
        </button> : <p>ยังไม่มีโพสต์เพจเดียวกันและรูปแบบเดียวกันที่ผ่านเกณฑ์ ลองเปลี่ยนภาพเปิดโดยคงข้อเสนอเดิม</p>}</div>
        <div><button className="cw-link" onClick={()=>inspect(row,"1")}>ดูชิ้นงาน <ArrowRight size={15}/></button>
          {p && <Record {...{row,team,go,today}} kind="creative" detail={"เปลี่ยน "+name+" เป็น "+caption(p)}/>}</div>
      </article>)}
    {current && <PostDialog post={current} demo={data.demo} close={()=>select("")}/>}
  </div>;
}

function Allocation({ data, brands, inspect, team, go, today }) {
  if (!data.budgets.length) return <Empty>ยังไม่มีแคมเปญที่ประเมินงบได้ในช่วงนี้</Empty>;
  return <div className="ox-lines">
    {data.budgets.map(({row,direction,label,why,now,prev})=>
      <article className="ox-line" key={row.key}>
        <div><Identity {...{row,brands}}/><h3>{row.name}</h3>
          <span>ค่าแอด {cash(row.now.spend,row.currency)}</span></div>
        <div><strong className="ox-verdict" data-kind={direction}>{label}</strong>
          <p>{why}</p>{now && <small>ROAS หลังคืนเงิน {num(prev.roas)}× → {num(now.roas)}× · {now.orders} ออเดอร์</small>}</div>
        <div><button className="cw-link" onClick={()=>inspect(row,"2")}>ตรวจยอดขาย <ArrowRight size={15}/></button>
          {direction!=="wait" && <Record {...{row,team,go,today}} kind="budget"
            detail={(direction==="more" ? "เพิ่มงบ" : "ลดงบ")+" · "+why}/>}</div>
      </article>)}
  </div>;
}

function Follow({ data, brands,go }) {
  if (data.missing) return <Empty>ประวัติการปรับยังไม่ครบ</Empty>;
  if (!data.follow.length) return <Empty>ยังไม่มีการปรับใน 21 วันที่ผ่านมาสำหรับแคมเปญที่เลือก</Empty>;
  return <div className="ox-lines">
    {data.follow.map(({event,row,result,label,why,tone,outcome})=><article className="ox-line" key={event.id}>
      <div><Identity {...{row,brands}}/><h3>{row.name}</h3>
        <p>{dayText(event.day)} · {event.manual?.detail || event.changes.map(c=>c.label).join(" · ")}</p></div>
      <div><strong className="ox-verdict" data-kind={tone}>{label}</strong>
        {result.change!=null && <p>{why}</p>}{outcome && <small>{outcome}</small>}</div>
      <button className="cw-link" onClick={()=>go("history",{detail:true,days:7,
        observation:{account:event.account,campaign:event.campaign,at:event.at}})}>ดูก่อนและหลัง <ArrowRight size={15}/></button>
    </article>)}
  </div>;
}

function Briefs({data}) {
  if (!data.briefs.length) return <Empty>รอออเดอร์ที่ผูกกับโพสต์อย่างน้อย 3 รายการ และยอดหลังหักต้นทุนกับค่าแอดเป็นบวก</Empty>;
  return <div className="ox-lines">{data.briefs.map(({best:p,title,count,brief,sales,examples})=>
    <article className="ox-line ox-brief" key={p.key}>
      <div className="ox-match"><Poster post={p} demo={data.demo}/><div>
        <span className="ox-kicker">{p.pageName}</span><h3>{title}</h3>
        <p><span className="ui-line">{count} โพสต์ · {num(sales.orders)} ออเดอร์</span>{" "}
          <span className="ui-line">หลังคืนเงิน {cash(sales.net)}</span></p>
      </div></div>
      <div><p>{brief}</p>
        <details><summary>ดูต้นแบบ {examples.length} โพสต์</summary>{examples.map(e=><p key={e.key}>
          {caption(e)} · {e.sales.orders} ออเดอร์ <PostLink post={e}/></p>)}</details></div>
      <CopyPlan label="คัดลอกบรีฟ" text={[data.demo && "ข้อมูลตัวอย่าง",p.pageName+" · "+title,brief,
        "ต้นแบบ "+caption(p),safeLink(p.link),p.sales.orders+" ออเดอร์ · หลังคืนเงิน "+cash(p.sales.net)].filter(Boolean).join("\n")}/>
    </article>)}</div>;
}

function Empty({children}) {
  return <p className="ox-no-picks">{children}</p>;
}

export function RecommendationView(props) {
  const { data,mode,change,periods } = props;
  const pageMode = ["posts","reuse","briefs"].includes(mode);
  const posts = mode==="posts" ? data.fresh : data.past;
  const need = data.pages.filter(p=>p.state==="insights" || p.state==="permission").length;
  return <section className="ox-picks" aria-label="คำแนะนำ">
    {postModes.includes(mode) && <div className="cw-tabs" role="group" aria-label="ประเภทโพสต์">
      {[["posts","โพสต์ใหม่",data.fresh],["replace","แทนแอดล้า",data.tired],["reuse","เคยขายดี",data.past]]
        .map(([id,label,items])=><button key={id} aria-pressed={mode===id} onClick={()=>change(id)}>{label} {items.length}</button>)}
    </div>}
    <div className="ox-context">
      {data.demo && <b>ตัวอย่าง</b>}
      {mode==="posts" ? "7 วันล่าสุด · เทียบยอดดูธรรมชาติกับโพสต์เดิมของแต่ละเพจ"
        : mode==="follow" ? "ปรับใน 21 วันล่าสุด · เทียบ 7 วันก่อนและหลัง เว้นวันปรับ · ผลอาจมาจากปัจจัยอื่น"
        : pageMode ? "ย้อนหลัง 180 วัน · เฉพาะวันที่ทีมยืนยันยอดให้โพสต์"
        : periods.label+" เทียบ "+periods.previous+(mode==="allocation" ? " · คำแนะนำเท่านั้น" : "")}
    </div>
    {data.failed && mode!=="follow" && <p role="alert">โหลดโพสต์และยอดขายยืนยันไม่ได้</p>}
    {mode==="posts" && <PageCoverage data={data} brands={props.brands} team={props.team}/>}
    {pageMode && need>0 && <p className="ox-warn">{need} เพจขาดสิทธิ์อ่านโพสต์หรือยอดดู · เชื่อม Meta ใหม่ในหน้าตั้งค่า</p>}
    {pageMode && !!data.unavailable.length && <p className="ox-warn">ยังไม่ได้ข้อมูลล่าสุด {data.unavailable.length} เพจ</p>}
    {pageMode && data.pages.some(p=>p.state==="partial") && <p className="ox-warn">บางโพสต์ยังแยกยอดดูจากโฆษณาไม่ได้</p>}
    {data.pending ? <Empty>กำลังตรวจข้อมูล…</Empty>
      : mode==="allocation" ? <Allocation {...props}/>
      : mode==="follow" ? <Follow {...props}/>
      : !data.meta ? <Empty>เลือก Meta Ads เพื่อดูโพสต์ Facebook</Empty>
      : mode==="replace" ? <Fatigue {...props}/>
      : data.failed ? null
      : !data.pages.length ? <Empty>ยังไม่พบเพจที่ผูกกับบัญชีนี้ได้ชัดเจน</Empty>
      : mode==="briefs" ? <Briefs data={data}/>
      : !posts.length ? <Empty>{mode==="posts" ? "ยังไม่มีโพสต์ใหม่ที่อ่านได้ใน 7 วันล่าสุด"
        : "ยังไม่มีโพสต์เก่าที่ผ่านเกณฑ์ · ยืนยันยอดรายโพสต์ได้ที่ คุ้มทุน → ผลขายรายแคมเปญ"}</Empty>
      : <PostCards key={mode} posts={posts} demo={data.demo} campaigns={data.campaigns} team={props.team} today={props.today}/>}
  </section>;
}
