import { Button } from "../../../foundation/design/controls.jsx";
import { useState } from "react";
import { DEFAULT_RULES, SIGNALS, validRules } from "./campaignInsights.js";
import { WorkDialog } from "./CampaignControls.jsx";

export function ReviewRules({ rules, preview, onSave, close }) {
  const [draft, set] = useState(rules);
  const valid = validRules(draft);
  const update = (key, value) => set({ ...draft, [key]: value });
  return (
    <WorkDialog
      title="ตั้งเกณฑ์การตรวจ"
      subtitle="เฉพาะคุณในเบราว์เซอร์นี้ · รวมสัญญาณต่อแคมเปญ"
      onClose={close}
      footer={
        <>
          <button className="cw-link" onClick={() => set(DEFAULT_RULES)}>คืนค่าเริ่มต้น</button>
          <span className="cw-fill" />
          <Button className="cw-btn" onClick={close}>ยกเลิก</Button>
          <Button
            variant="primary" className="cw-btn"
            disabled={!valid}
            onClick={() => onSave(draft)}
          >
            ใช้เกณฑ์
          </Button>
        </>
      }
    >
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
      <small>แนะนำเมื่อข้อมูลครบเท่านั้น ไม่มีการแก้ไขโฆษณา</small>
    </WorkDialog>
  );
}
