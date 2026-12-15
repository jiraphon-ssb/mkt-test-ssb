import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RefreshCw, Link2 } from "lucide-react";
import { useAuth } from "../../../foundation/auth/AuthContext.jsx";
import { apiClient } from "../../../foundation/data/apiClient.js";
import "./googleView.css";

const labels = {
  spend: "ค่าแอด", clicks: "คลิก", impressions: "การแสดงผล", conversions: "Conversions",
  activeUsers: "ผู้ใช้ที่ใช้งาน", sessions: "เซสชัน", keyEvents: "Key events", ctr: "CTR", position: "อันดับเฉลี่ย",
};
const groups = [
  ["ads","Google Ads","TeamDee · 898-419-3080",["spend","impressions","clicks","conversions"],[["campaigns","แคมเปญ"],["keywords","คีย์เวิร์ดที่ซื้อ"]]],
  ["ga","GA4","team-dee.com · 531068782",["sessions","activeUsers","keyEvents"],[["sources","แหล่งที่มา / สื่อ"],["landing","หน้าแรกที่เข้าชม"]]],
  ["search","Search Console","ผลค้นหาธรรมชาติ · ข้อมูลอาจช้า 2–3 วัน",["clicks","impressions","ctr","position"],[["queries","คำค้น"],["pages","หน้าที่พบใน Google"]]],
];
const errors = { DENIED:"บัญชีนี้ไม่มีสิทธิ์ดูรายงาน", QUOTA:"ถึงขีดจำกัดการเรียก API", RECONNECT:"เชื่อมบัญชีอีกครั้ง", UNAVAILABLE:"โหลดรายงานไม่ได้ ลองใหม่อีกครั้ง" };
function format(key,n) {
  if (n == null) return "—";
  const style = key === "spend" ? {style:"currency",currency:"THB"} : key === "ctr" ? {style:"percent"} : {};
  return n.toLocaleString("th-TH",{...style,maximumFractionDigits:2});
}
const localDate = (iso) => new Date(iso).toLocaleDateString("th-TH",{timeZone:"Asia/Bangkok",day:"numeric",month:"short",year:"2-digit"});
function reportName(value) {
  const clean = String(value || "—").replace(/^https:\/\/team-dee\.com/,"");
  try { return decodeURIComponent(clean); } catch { return clean; }
}

function Ranking({ title, report, columns }) {
  if (report.error || !report.rows?.length) return <p>{title} · {errors[report.error] || "ไม่มีข้อมูลในช่วงนี้"}</p>;
  return <div className="gw-table ui-report" role="region" tabIndex={0} aria-label={title}><table aria-label={title}>
    <thead><tr><th>{title}</th>{columns.map(k=><th key={k}>{labels[k]}</th>)}</tr></thead>
    <tbody>{report.rows.map((row,i)=><tr key={i}><td>{reportName(row.name)}</td>
      {columns.map(k=><td key={k}>{format(k,row[k])}</td>)}</tr>)}</tbody>
  </table></div>;
}

export default function GoogleView() {
  const {user,demo}=useAuth();
  const [params] = useSearchParams();
  const lead = user?.role === "team_lead" && !demo;
  const [days,setDays]=useState(28);
  const [reload,setReload]=useState(0);
  const [data,setData]=useState(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState(params.get("oauth")==="error" ?
    ({GOOGLE_WRONG_ACCOUNT:"เลือกบัญชี Google ของ TEAMDEE",GOOGLE_SCOPES_MISSING:"เลือกสิทธิ์รายงานให้ครบทั้ง 3 บริการ"}[params.get("reason")] || "เชื่อม Google ไม่สำเร็จ ตรวจบัญชีแล้วลองใหม่") : "");
  useEffect(()=>{
    if (demo) return;
    let current=true;
    setData(null);
    apiClient.ads.googleReports(days).then(value=>{if(current)setData(value);})
      .catch(()=>{if(current)setData({failed:true});});
    return ()=>{current=false;};
  },[days,reload,demo]);
  async function connect(){
    setBusy(true);
    try { window.location.assign(await apiClient.ads.startOAuth("google","/mkt/web/google")); }
    catch {setNotice("เริ่มเชื่อม Google ไม่สำเร็จ กรุณาลองอีกครั้ง");setBusy(false);}
  }
  async function sync(){
    setBusy(true);
    setNotice("กำลังดึงค่าแอดจาก Google…");
    try {
      const result=await apiClient.ads.sync(data.connection.id);
      setNotice("ดึงค่าแอดแล้ว "+localDate(result.from)+" – "+localDate(result.to));
      setReload(n=>n+1);
    } catch {setNotice("ดึงค่าแอดไม่สำเร็จ ตรวจสอบสิทธิ์และประวัติการซิงก์");}
    finally {setBusy(false);}
  }
  return <main className="gw">
    <header><div><p>TEAMDEE · team-dee.com</p><h1>รายงาน Google</h1></div>
      {!demo && <div className="gw-controls">{[7,28,90].map(n=><button key={n} disabled={busy} aria-pressed={n===days} onClick={()=>setDays(n)}>{n} วัน</button>)}
        <button disabled={busy || !data} onClick={()=>setReload(n=>n+1)}><RefreshCw size={15}/> โหลดใหม่</button></div>}
    </header>
    {notice && <p role="status">{notice}</p>}
    {demo ? <p>ใช้ได้เฉพาะบัญชีจริง</p> : !data ? <p role="status">กำลังอ่านรายงานจาก Google…</p> :
      data.failed ? <p role="alert">โหลดรายงานไม่สำเร็จ</p> :
      !data.connected ? <section><h2>{data.expired ? "สิทธิ์ Google หมดอายุ" : "เชื่อมบัญชี TEAMDEE"}</h2>
        {lead ? <><p>ใช้บัญชีการตลาด TEAMDEE เท่านั้น · GA4 และ Search Console อ่านอย่างเดียว · Google Ads ให้สิทธิ์ตามบทบาท ระบบใช้ดึงรายงานเท่านั้น</p>
          <button className="gw-primary" disabled={busy} onClick={connect}><Link2 size={16}/> เชื่อม Google ทั้ง 3 บริการ</button></> : <p>ให้หัวหน้าทีมเชื่อมบัญชี Google Ads, GA4 และ Search Console</p>}
      </section> : <>
        <p><span className="ui-unit">{localDate(data.range.startDate)} – {localDate(data.range.endDate)}</span><span className="ui-separator"> · </span>
          <span className="ui-line">ตารางแสดง 10 อันดับแรก <span className="ui-unit">ยอดรวมคิดทุกรายการ</span></span></p>
        {lead && <div className="gw-controls">{data.connection ? <>
          <button disabled={busy} onClick={sync}>ซิงก์ค่าแอดเข้า SSB</button>
          <span>{data.connection.last_success_at ? "ซิงก์ล่าสุด "+localDate(data.connection.last_success_at) : "ยังไม่เคยซิงก์"}</span>
        </> : <Link to="/mkt/ads?panel=settings&tab=sources">ผูกบัญชี Ads เพื่อซิงก์รายวัน →</Link>}
          <button disabled={busy} onClick={connect}>เชื่อมสิทธิ์ใหม่</button></div>}
        {groups.map(([id,title,detail,cols,tables])=>{
          const total=data.result[id];
          return <section key={id}><h2>{title}</h2><p>{detail}</p>
            {total.error ? <p role="alert">{errors[total.error]}</p> : <dl>{cols.map(k=><div key={k}><dt>{labels[k]}</dt><dd>{format(k,total.rows[0]?.[k])}</dd></div>)}</dl>}
            <div className="gw-tables">{tables.map(([key,label])=><Ranking key={key} title={label} report={data.result[key]} columns={cols}/>)}</div>
          </section>;
        })}
        <p>Conversions กับ Key events อาจนับซ้ำกัน<span className="ui-separator"> · </span><span className="ui-line">Search Console ใช้เวลาแปซิฟิก</span></p>
      </>}
  </main>;
}
