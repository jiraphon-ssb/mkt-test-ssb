import { useState } from "react";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { Button } from "../../../foundation/design/controls.jsx";
import { WorkDialog } from "../campaigns/CampaignControls.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";

const states = { ready:"ตรวจแล้ว", permission:"ขาดสิทธิ์เพจ", insights:"ขาดสิทธิ์ดูสถิติ",
  failed:"ดึงไม่สำเร็จ",partial:"สถิติบางส่วน" };

function PagePicker({ links, brands, data, close }) {
  const [account, choose] = useState(links.length===1 ? links[0].id : "");
  const [found, set] = useState(null);
  const [selected, pick] = useState("");
  const [busy, save] = useState(false);
  const [problem, warn] = useState("");
  const link = links.find(c=>c.id===account);
  const name = c=>brands.get(c.brand_id)?.name;
  const label = c => {
    const peers = links.filter(a=>a.brand_id===c.brand_id);
    return name(c)+(peers.length>1 ? " · บัญชีที่ "+(peers.indexOf(c)+1) : "");
  };
  const request = async id => {
    save(true);
    warn("");
    try {
      const result = await apiClient.ads.optimizePages(account,link.brand_id,id);
      if (id && result.linked) {
        window.dispatchEvent(new Event("ssb:outcomes"));
        close();
      } else if (!id && Array.isArray(result.pages)) set(result);
      else warn("ยังไม่เปิดใช้การผูกเพจ");
    } catch {
      warn(id ? "ผูกไม่ได้ ตรวจว่าเพจนี้อยู่กับบัญชีอื่นหรือไม่" : "ให้หัวหน้าทีมที่เชื่อม Meta ตรวจสิทธิ์เพจ");
    } finally { save(false); }
  };
  const choices = found?.pages.filter(p=>!data.pages.some(c=>c.page===p.id));
  return <WorkDialog title="ติดตามเพจเพิ่ม" subtitle="เพจที่ยังไม่เคยลงโฆษณา" onClose={()=>!busy && close()}
    footer={<><Button className="cw-btn" disabled={busy} onClick={close}>ยกเลิก</Button>
      {found ? <Button className="cw-btn" variant="primary" disabled={!selected || busy} onClick={()=>request(selected)}>ยืนยันผูกเพจ</Button>
        : <Button className="cw-btn" variant="primary" disabled={!account || busy} onClick={()=>request(null)}>ดูเพจที่มีสิทธิ์</Button>}</>}>
    <div className="ox-form">
      <Dropdown ariaLabel="แบรนด์และบัญชี" disabled={busy} options={[["","เลือกแบรนด์"],...links.map(c=>[c.id,label(c)])]}
        value={account} onChange={v=>{if (!busy) { choose(v); set(null); pick(""); warn(""); }}} />
      {!!choices?.length && <Dropdown ariaLabel="เลือกเพจ Facebook" options={[["","เลือกเพจ"],...choices.map(p=>[p.id,p.name])]}
        value={selected} onChange={pick} />}
    </div>
    {busy && <p role="status">กำลังตรวจสอบ…</p>}
    {found?.partial && <p>อ่านรายชื่อเพจได้บางส่วน</p>}
    {choices?.length===0 && <p>ยังไม่มีเพจเพิ่มเติมที่เลือกได้</p>}
    {selected && <p><a href={"https://www.facebook.com/"+selected} target="_blank" rel="noreferrer">ตรวจหน้าเพจ</a>
      {" · "}ผูกกับ {label(link)} แล้วระบบจะเริ่มตรวจในรอบเช้าถัดไป</p>}
    {problem && <p role="alert">{problem}</p>}
  </WorkDialog>;
}

export function PageCoverage({ data, brands, team }) {
  const [open,show] = useState(false);
  if (data.demo || !data.meta || data.pending || data.failed) return null;
  const links = data.connections.filter(c=>c.status==="connected" && c.provider==="meta");
  return <details className="ox-pages">
    <summary>ตรวจได้ {data.pages.length-data.unavailable.length}/{data.pages.length} เพจที่ผูกไว้</summary>
    {data.pages.map(p=><p key={p.page}>{brands.get(p.brand)?.name} · {p.name || "เพจที่เชื่อมไว้"} · {states[p.state] ?? "รอรอบเช้า"}
      {p.checked && " · "+new Date(p.checked).toLocaleString("th-TH",{timeZone:"Asia/Bangkok",dateStyle:"short",timeStyle:"short"})}</p>)}
    {team?.lead && links.length>0 && <button className="cw-link" onClick={()=>show(true)}>ติดตามเพจเพิ่ม</button>}
    {open && <PagePicker links={links} {...{ data,brands }} close={()=>show(false)}/>}
  </details>;
}
