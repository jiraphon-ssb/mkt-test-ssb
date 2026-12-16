import { useState } from "react";
import { Button } from "../../../foundation/design/controls.jsx";
import { WorkDialog } from "../campaigns/CampaignControls.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import { addDays } from "./optimizeAnalysis.js";
import { actionNames } from "./changeTracking.js";

export function ActionLog({ r, team, today, go, suggestion }) {
  const [open, show] = useState(false);
  const [saved, setSaved] = useState(false);
  const [kind, setKind] = useState(suggestion?.kind ?? "creative");
  const [day, setDay] = useState(today);
  const [detail, setDetail] = useState(suggestion?.detail ?? "");
  const earliest = addDays(today, -90);
  const close = () => { if (!team.saving) show(false); };
  const save = async () => {
    if (!await team.refresh("log", { connection:r.account, campaign:r.id, day, kind, detail:detail.trim() })) return;
    setSaved(true);
    show(false);
    setDetail("");
  };
  return <>
    {saved && <button className="cw-link" onClick={() => go("history", { item:r.node.id })}>ดูบันทึกในประวัติ</button>}
    {(!saved || !suggestion) && <button className="cw-link" disabled={team.saving} onClick={() => show(true)}>
      {suggestion ? "บันทึกว่าปรับแล้ว" : "บันทึกการปรับ"}</button>}
    {open && <WorkDialog title="บันทึกการปรับ" subtitle={r.name} onClose={close}
      footer={<>
        <Button className="cw-btn" disabled={team.saving} onClick={close}>ยกเลิก</Button>
        <Button className="cw-btn" variant="primary" disabled={team.saving || !detail.trim() || day < earliest || day > today} onClick={save}>
          บันทึกให้ทีม
        </Button>
      </>}>
      <div className="ox-form">
        <label>วันที่ปรับจริง<input type="date" min={earliest} max={today} value={day} onChange={e => setDay(e.target.value)} /></label>
        <Dropdown ariaLabel="สิ่งที่ปรับ" value={kind} options={Object.entries(actionNames)} onChange={setKind} />
        <label className="ox-wide">สิ่งที่เปลี่ยน
          <input maxLength={180} value={detail} placeholder="เช่น เปลี่ยนภาพหลักเป็นภาพสินค้า" onChange={e => setDetail(e.target.value)} />
        </label>
      </div>
      <p>เว้นวันปรับ แล้วเทียบ 7 วันก่อนและหลัง · บันทึกเฉพาะที่ยังไม่มีในประวัติ ระบบจะไม่แก้บัญชีโฆษณา</p>
      {team.problem && <p role="alert">{team.problem}</p>}
    </WorkDialog>}
  </>;
}
