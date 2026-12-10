import { Plus, Trash2 } from "lucide-react";
import { Dropdown } from "../ui/Dropdown.jsx";
import { CREATIVE_RULE_METRICS, MAX_CREATIVE_RULES, RULE_OPS, RULE_PLACEHOLDER, RULE_UNIT_TEXT, newRuleId, parseRuleNumber } from "./creativeRules.js";

const METRIC_OPTIONS = CREATIVE_RULE_METRICS.map((m) => [m.key, m.label]);
const unitKey = (metric) => CREATIVE_RULE_METRICS.find((m) => m.key === metric)?.unit;
const unitOf = (metric) => RULE_UNIT_TEXT[unitKey(metric)] || (metric === "leads" ? "คน" : "ครั้ง");

/* แก้ไขกฎคัดครีเอทีฟในหน้าตั้งค่า (แท็บกฎ) — ช่องตัวเลขเป็นช่องข้อความ (inputMode decimal) เก็บข้อความระหว่างพิมพ์
   รับ "1,000" / "3x" / "฿500" ได้ (ช่อง type=number ของบางเบราว์เซอร์ทิ้งค่าที่มีคอมมา/ตัวอักษรเงียบๆ เหลือค่าว่าง)
   แปลงเป็นตัวเลขตอนบันทึก (normalizeCreativeRules) · ว่าง/อ่านไม่ออก = เตือนที่ช่องทันที */
export function CreativeRulesEditor({ rules, setRules, brands = [], disabled = false }) {
  const update = (id, patch) => setRules((current) => current.map((rule) => rule.id === id ? { ...rule, ...patch } : rule));
  const add = () => setRules((current) => current.length >= MAX_CREATIVE_RULES ? current : [...current, { id: newRuleId(), name: "", brandId: "all", metric: "cpa", op: "lte", value: "", minSpend: "" }]);
  const remove = (id) => setRules((current) => current.filter((rule) => rule.id !== id));
  const brandOptions = [["all", "ทุกแบรนด์"], ...brands.map((b) => [b.id, b.name])];
  /* รอบ 3 (10 ธ.ค. 69): ตาราง หัวคอลัมน์ครั้งเดียว — เดิมป้าย 6 ช่องซ้ำทุกกฎ + ประโยคสรุปซ้ำใต้ทุกกฎ
     ข้อความใต้ช่องมีเฉพาะตอนต้องแก้ (ยังไม่ใส่ / อ่านไม่ออก) และอยู่ใต้ช่องที่ผิด ไม่ใช่ท้ายแถว */
  return <section className="acc-block acc-creative-rules" aria-labelledby="acc-crule-title">
    <header className="acc-block-head"><div><h2 id="acc-crule-title">กฎคัดครีเอทีฟ</h2><p>ใช้กรองในหน้าคลัง Creative · การซื้อและ ROAS นับตาม Meta</p></div>
      <button type="button" className="acc-btn acc-rule-add" onClick={add} disabled={disabled || rules.length >= MAX_CREATIVE_RULES}><Plus size={14} aria-hidden="true" /> เพิ่มกฎ</button></header>
    {rules.length === 0
      ? <p className="acc-empty-line">ยังไม่มีกฎ — เช่น ต้นทุนต่อการซื้อไม่เกิน ฿1,000 เมื่อใช้เงินแล้ว ฿500 · CTR อย่างน้อย 1%</p>
      : <div className="acc-crule-scroll"><table className="acc-crule-table" aria-labelledby="acc-crule-title">
        <thead><tr><th scope="col">ชื่อกฎ</th><th scope="col">แบรนด์</th><th scope="col">ตัวชี้วัด</th><th scope="col">เงื่อนไข</th><th scope="col">ค่าเกณฑ์</th><th scope="col">เมื่อใช้เงินแล้ว</th><td /></tr></thead>
        <tbody>{rules.map((rule, i) => {
          const n = i + 1;
          const parsedValue = parseRuleNumber(rule.value);
          const parsedMin = parseRuleNumber(rule.minSpend);
          const unit = unitKey(rule.metric);
          const valueMsg = Number.isNaN(parsedValue) ? `ใส่เป็นตัวเลข ${RULE_PLACEHOLDER[unit] ?? ""}`.trim() : parsedValue == null ? "ยังไม่ใส่ · กฎนี้ยังไม่ทำงาน" : null;
          const minMsg = Number.isNaN(parsedMin) ? "ใส่เป็นตัวเลข เช่น 500" : null;
          return <tr key={rule.id}>
            <td><input type="text" className="acc-cell-input" aria-label={`ชื่อกฎ ${n}`} placeholder="ไม่ใส่ก็ได้" value={rule.name ?? ""} disabled={disabled} onChange={(e) => update(rule.id, { name: e.target.value })} /></td>
            <td><Dropdown className="dd--block" ariaLabel={`แบรนด์ กฎ ${n}`} options={brandOptions} value={rule.brandId ?? "all"} onChange={(brandId) => update(rule.id, { brandId })} /></td>
            <td><Dropdown className="dd--block" ariaLabel={`ตัวชี้วัด กฎ ${n}`} options={METRIC_OPTIONS} value={rule.metric} onChange={(metric) => update(rule.id, { metric, op: CREATIVE_RULE_METRICS.find((m) => m.key === metric).defaultOp })} /></td>
            <td><Dropdown className="dd--block" ariaLabel={`เงื่อนไข กฎ ${n}`} options={RULE_OPS} value={rule.op} onChange={(op) => update(rule.id, { op })} /></td>
            <td><span className="acc-input-unit"><input type="text" inputMode="decimal" aria-label={`ค่าเกณฑ์ กฎ ${n}`} aria-invalid={Boolean(valueMsg)} aria-describedby={valueMsg ? `${rule.id}-v` : undefined} placeholder={RULE_PLACEHOLDER[unit]} value={rule.value ?? ""} disabled={disabled} onChange={(e) => update(rule.id, { value: e.target.value })} /><b>{unitOf(rule.metric)}</b></span>
              {valueMsg && <small id={`${rule.id}-v`} className="acc-cell-msg" role="status">{valueMsg}</small>}</td>
            <td><span className="acc-input-unit"><input type="text" inputMode="decimal" aria-label={`ใช้เงินขั้นต่ำ กฎ ${n}`} aria-invalid={Boolean(minMsg)} aria-describedby={minMsg ? `${rule.id}-m` : undefined} placeholder="0" value={rule.minSpend ?? ""} disabled={disabled} onChange={(e) => update(rule.id, { minSpend: e.target.value })} /><b>บาท</b></span>
              {minMsg && <small id={`${rule.id}-m`} className="acc-cell-msg" role="status">{minMsg}</small>}</td>
            <td><button type="button" className="acc-crule-remove" aria-label={`ลบกฎ ${n}`} onClick={() => remove(rule.id)} disabled={disabled}><Trash2 size={15} aria-hidden="true" /></button></td>
          </tr>;
        })}</tbody>
      </table></div>}
    <p className="acc-block-foot">ต้นทุนต่อผล: ยังไม่มีผลแต่ใช้เงินเกินเพดานแล้ว = ไม่ผ่าน · ใช้เงินยังไม่ถึงขั้นต่ำ = ยังตัดสินไม่ได้</p>
  </section>;
}
