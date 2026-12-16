import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../../foundation/design/controls.jsx";
import { postText } from "../../../../supabase/functions/_shared/postText.js";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { WorkDialog } from "../campaigns/CampaignControls.jsx";
import { dayText } from "../campaigns/campaignInsights.js";
import { Dropdown } from "../ui/Dropdown.jsx";
import { cash, num } from "./optimizeAnalysis.js";
import { campaignDays, confirmedOutcomes, outcomeFields, outcomeInput } from "./outcomeMath.js";

function OutcomeEditor({ day, close, save, busy, problem, title }) {
  const [draft, set] = useState(day.record ?? {});
  const [confirmed, confirm] = useState(false);
  const input = outcomeInput(day, draft);
  const edit = (key, value) => { set({ ...draft, [key]:value }); confirm(false); };
  const withdraw = () => {
    if (window.confirm("ถอนการยืนยันของแคมเปญนี้เฉพาะวันที่เลือก?"))
      void save({ action:"withdraw", version:day.record.version, day:day.day });
  };
  return <WorkDialog title="ยืนยันผลรายวัน" subtitle={title + " · " + dayText(day.day)} onClose={close}
    footer={<>
      {day.record && <button className="cw-link" disabled={busy} onClick={withdraw}>ถอนการยืนยัน</button>}
      <Button className="cw-btn" onClick={close} disabled={busy}>ยกเลิก</Button>
      <Button variant="primary" className="cw-btn" onClick={() => save(input)} disabled={busy || !confirmed || !input}>บันทึกผล</Button>
    </>}>
    <p>เฉพาะยอดที่ตรวจผูกกับแคมเปญแล้ว · กรอก 0 เมื่อยืนยันว่าไม่มีผล</p>
    <div className="ox-form">
      <label className="ox-wide">รหัสอ้างอิงรายงาน {day.source?.toUpperCase()} · ห้ามใส่ข้อมูลลูกค้า
        <input maxLength={64} placeholder="เช่น CRM-DEC-001" value={draft.reference ?? ""} onChange={e => edit("reference", e.target.value)} />
      </label>
      {outcomeFields(day).map(([key, label, whole]) => <label key={key}>{label}
        <input type="number" inputMode={whole ? "numeric" : "decimal"} step={whole ? 1 : 0.01} min="0"
          value={draft[key] ?? ""} onChange={e => edit(key, e.target.value)} />
      </label>)}
    </div>
    {day.split && input && <p>ลูกค้าเก่า {num(input.orders - input.new_orders)} ออเดอร์ · {cash(input.gross - input.new_gross)}</p>}
    {!input && <p>ใช้รหัสอ้างอิงภาษาอังกฤษหรือตัวเลข 3–64 ตัว และกรอกยอดทุกช่องให้สอดคล้องกัน</p>}
    <label className="cw-check"><input type="checkbox" checked={confirmed} disabled={!input} onChange={e => confirm(e.target.checked)} />
      ตรวจหลักฐานแล้วและไม่ซ้ำแคมเปญอื่น</label>
    {problem && <p role="alert">{problem}</p>}
  </WorkDialog>;
}

function AssignPost({ version }) {
  const [data, set] = useState(null);
  const [story, choose] = useState("");
  const [busy, save] = useState(false);
  const [problem, warn] = useState("");
  const request = async (id = null) => {
    save(true);
    warn("");
    try {
      set(await apiClient.ads.postSale(version,id));
      if (id) window.dispatchEvent(new Event("ssb:outcomes"));
    } catch {
      warn("ตรวจโพสต์ไม่ได้ ลองโหลดผลรายวันใหม่");
    } finally { save(false); }
  };
  const selected = data?.choices.find(c=>c.story===data.selected);
  const title = c => dayText(new Date(Date.parse(c.published)+7*3600000).toISOString().slice(0,10))+
    " · "+postText(c.caption || "ไม่มีข้อความ",80);
  return <div className="ox-assign">
    {!data ? <button className="cw-link" disabled={busy} onClick={()=>request()}>ตรวจโพสต์ที่รับยอดขาย</button>
      : data.selected ? <p>{selected ? "ยืนยันแล้ว · "+title(selected) : "ตรวจสอบโพสต์เดิมไม่ได้"} · แก้การผูกโดยยืนยันผลรายวันใหม่</p>
      : !data.choices.length ? <p>ยังไม่มีโพสต์ที่ตรวจได้ว่าลงแอดในแคมเปญนี้วันนั้น</p>
      : <>
        <p>เลือกเฉพาะเมื่อหลักฐานยืนยันว่าออเดอร์ทั้งหมดของวันนี้มาจากโพสต์เดียว</p>
        <Dropdown ariaLabel="โพสต์ที่ยืนยันยอด" value={story} onChange={choose}
          options={[["","ยังไม่ระบุ"],...data.choices.map(c=>[c.story,title(c)])]} />
        {story && <a href={"https://www.facebook.com/"+story} target="_blank" rel="noreferrer">เปิดโพสต์ตรวจสอบ</a>}
        <Button className="cw-btn" disabled={!story || busy} onClick={()=>request(story)}>ยืนยันทุกออเดอร์ให้โพสต์นี้</Button>
      </>}
    {problem && <p role="alert">{problem}</p>}
  </div>;
}

function OutcomePanel({ r, w, team }) {
  const [data, set] = useState(null);
  const [busy, saving] = useState(false);
  const [problem, warn] = useState("");
  const [selected, select] = useState("");
  const [editing, edit] = useState(false);
  const generation = useRef(0);
  const request = useCallback(async (input = null) => {
    const id = ++generation.current;
    saving(true);
    warn("");
    try {
      const result = await apiClient.ads.campaignOutcomes(r.account, r.id, w.start, w.end, input);
      if (generation.current !== id) return;
      set(result);
      edit(false);
    } catch (e) {
      if (generation.current !== id) return;
      warn(e.message === "OVER_SOURCE_TOTAL" ? "ยอดรวมทุกแคมเปญเกินยอดแบรนด์ ตรวจยอดแยกลูกค้าและ Lead"
        : e.code === "23505" ? "มีรหัสอ้างอิงนี้ในวันเดียวกันแล้ว"
        : e.message === "OUTCOME_CHANGED" ? "ทีมแก้ผลนี้แล้ว ปิดหน้าต่างแล้วโหลดผลใหม่"
        : input ? "บันทึกไม่ได้ ตรวจสิทธิ์และยอดจากต้นทาง" : "อ่านผลแคมเปญไม่สำเร็จ");
    } finally { if (generation.current === id) saving(false); }
  }, [r.account, r.id, w.start, w.end]);
  useEffect(() => {
    const cancel = () => { generation.current++; };
    void request();
    return cancel;
  }, [request]);
  const dates = campaignDays(data ?? [],r.rows);
  const summary = confirmedOutcomes(dates);
  const day = dates.find(d => d.day === selected) ?? dates[0];
  const pending = dates.filter(d => d.record && (!d.valid || !d.matched)).length;
  const facts = summary && [
    ["ยอดหลังคืนเงิน",cash(summary.net)],
    ["ค่าแอด",cash(summary.spend)],
    ["ROAS หลังคืนเงิน",summary.roas == null ? "—" : num(summary.roas) + "×"],
    ["กำไรส่วนเกินหลังค่าแอด",cash(summary.contribution)],
  ];
  return <section className="ox-outcomes" aria-label="ผลขายรายแคมเปญ">
    <div className="cw-between">
      <h3>ผลขายที่ทีมยืนยัน · {summary?.days ?? 0}/{w.days} วัน</h3>
      <button className="cw-link" disabled={busy} onClick={() => request()}>โหลดผลใหม่</button>
    </div>
    {!editing && problem && <p role="alert">{problem}</p>}
    {!data && busy && <p role="status">กำลังอ่านผลรายวัน…</p>}
    {!!pending && <p className="ox-warn">ตัดออก {pending} วัน · ยอดต้นทางเปลี่ยนหรือค่าแอดไม่ตรง</p>}
    {summary ? <>
      <dl className="ox-results">{facts.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <p>เฉพาะวันที่ยืนยัน · หักคืนเงิน ต้นทุนผันแปร และค่าแอดทั้งแคมเปญ ยังไม่หักต้นทุนคงที่</p>
      <p>{summary.qualified != null && <>Lead ผ่านเกณฑ์ {num(summary.qualified)} · </>}{num(summary.orders)} ออเดอร์</p>
      {summary.newOrders != null && <p>ก่อนคืนเงิน · ใหม่ {num(summary.newOrders)} ออเดอร์ {cash(summary.newGross)}
        {" · "}เก่า {num(summary.orders - summary.newOrders)} ออเดอร์ {cash(summary.gross - summary.newGross)}</p>}
    </> : data && <p>ยังไม่มีผลที่ใช้คำนวณกำไรได้</p>}
    {day && <>
      <div className="cw-row">
        <Dropdown ariaLabel="วันที่ยืนยันผล" value={day.day} onChange={select}
          options={dates.map(d => [d.day,dayText(d.day) + (d.record ? d.valid && d.matched ? " · ยืนยันแล้ว" : " · ตรวจใหม่" : "")])} />
        {team.lead && (day.record || day.matched && day.source) &&
          <Button className="cw-btn" disabled={busy} onClick={() => { warn(""); edit(true); }}>{day.record ? "แก้ผลรายวัน" : "ยืนยันผลรายวัน"}</Button>}
      </div>
      <p>{!day.matched ? "ค่าแอดไม่ตรงทั้งแคมเปญ" : !day.source ? "ยังไม่มีฐานยอดขายรายวัน"
        : day.source.toUpperCase() + " · ค่าแอด " + cash(day.spend)}
        {day.record && <> · {day.record.reference} · {day.record.by} · {day.record.orders} ออเดอร์ {cash(day.record.gross)}</>}</p>
      {team.lead && r.provider==="meta" && day.record?.orders>0 && day.valid && day.matched &&
        <AssignPost key={day.record.version} version={day.record.version} />}
      {editing && <OutcomeEditor {...{ day, busy, problem }} title={r.name} close={() => !busy && edit(false)} save={request} />}
    </>}
  </section>;
}

export function CampaignOutcomes({ r, w, team }) {
  if (!team?.ready || !w.days) return null;
  if (r.liveOnly || r.sourceIssue || r.syncHeld || r.stale || r.currency !== "THB") {
    return <p>รอค่าแอดที่ตรวจสอบได้เป็นเงินบาทก่อนเทียบยอดขาย</p>;
  }
  return <OutcomePanel key={JSON.stringify([r.account,r.id,w.start,w.end])} {...{ r,w,team }} />;
}
