import { Button } from "../../../foundation/design/controls.jsx";
import { useState } from "react";
import { DEFAULT_RULES, SIGNALS, validRules } from "./campaignInsights.js";
import { WorkDialog } from "./CampaignControls.jsx";

export function ReviewRules({ rules, preview, onSave, close, team }) {
  const [draft, set] = useState(rules);
  const [version] = useState(team?.version);
  const changed = team && team.version !== version;
  const valid = validRules(draft);
  const update = (key, value) => set({ ...draft, [key]: value });
  return (
    <WorkDialog
      title="ตั้งเกณฑ์การตรวจ"
      subtitle={team ? "ใช้ร่วมกันทั้งทีม · หัวหน้าทีมแก้เกณฑ์ได้" : "เฉพาะคุณในเบราว์เซอร์นี้ · รวมสัญญาณต่อแคมเปญ"}
      onClose={close}
      footer={
        <>
          <button className="cw-link" onClick={() => set(DEFAULT_RULES)}>คืนค่าเริ่มต้น</button>
          <span className="cw-fill" />
          <Button className="cw-btn" onClick={close}>ยกเลิก</Button>
          <Button
            variant="primary" className="cw-btn"
            disabled={!valid || changed || !!team && (!team.lead || !team.ready || team.saving)}
            onClick={() => onSave(draft,version)}
          >
            ใช้เกณฑ์
          </Button>
        </>
      }
    >
      {changed && <p role="alert">เกณฑ์ทีมเปลี่ยนแล้ว กรุณาปิดแล้วเปิดใหม่</p>}
      {team?.problem && <p role="alert">{team.problem}</p>}
      {Object.entries({ ...SIGNALS, min: "ผลลัพธ์ขั้นต่ำในช่วงก่อน" }).map(([k, name]) => (
        <div className="cw-between cw-rule" key={k}>
          <label className="cw-check">
            {k !== "min" && (
              <input
                type="checkbox"
                checked={draft[k] !== 0}
                onChange={(e) => update(k, e.target.checked ? DEFAULT_RULES[k] : 0)}
              />
            )}
            <span>
              {name}
              <small>
                {k === "linkCpc"
                  ? "ช่วงก่อนมีอย่างน้อย 30 คลิกลิงก์"
                  : k === "min"
                  ? "ใช้กับต้นทุนต่อผลลัพธ์และจำนวนผลลัพธ์"
                  : "เทียบกับช่วงก่อนหน้าที่ยาวเท่ากัน"}
              </small>
            </span>
          </label>
          <span className="cw-row">
            ≥<input
              type="number"
              aria-label={name}
              min={1}
              max={k === "min" || k === "leads" ? 100 : 500}
              step="1"
              disabled={draft[k] === 0}
              value={draft[k] === 0 ? DEFAULT_RULES[k] : draft[k] ?? ""}
              onChange={(e) => update(k, e.target.value === "" ? null : e.target.valueAsNumber || null)}
            />
            {k === "min" ? "ครั้ง" : "%"}
          </span>
        </div>
      ))}
      {valid
        ? <p className="cw-callout" aria-live="polite">
          {preview ? "เข้าเกณฑ์ทีม " + preview(draft) + " ที่ยังไม่ได้ตรวจ" : "ยังไม่มีข้อมูลสำหรับนับสัญญาณ"}
        </p>
        : <p role="alert">เปิดอย่างน้อย 1 เกณฑ์ และระบุจำนวนเต็มบวกไม่เกิน 100 สำหรับผลลัพธ์ หรือ 500 สำหรับต้นทุน</p>}
      <small>เกณฑ์นี้ใช้กรองสัญญาณ ส่วนการแนะนำตามต้นทุนต้องมีอย่างน้อย 10 ผลทั้งสองช่วง ยกเว้นจ่ายแล้วได้ 0 ผล</small>
    </WorkDialog>
  );
}
