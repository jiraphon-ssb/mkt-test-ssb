import { useState } from "react";
import { addDays, cash, channels, delta, measure, num, percent } from "./optimizeAnalysis.js";
import { dayOf } from "./optimizeFormat.js";

function stats(m, currency) {
  return `${cash(m.spend, currency)} · ${num(m.results)} ผล · ${cash(m.cost, currency)}/ผล`;
}
export function StartTest({ r, w, save }) {
  const [note, setNote] = useState("");
  const baseline = measure(r.rows.filter((f) => f.day >= addDays(w.today, -7)));
  return (
    <form
      className="ox-body"
      onSubmit={(e) => {
        e.preventDefault();
        if (note.trim()) {
          save({
            day: w.today,
            key: r.key,
            brandId: r.brandId,
            provider: r.provider,
            name: r.name,
            note: note.trim(),
            baseline,
            currency: r.currency,
            unit: r.unit,
          });
        }
      }}
    >
      <h3>บันทึกสิ่งที่ทำแล้ววันนี้</h3>
      <p>ก่อนทดลอง 7 วัน · {stats(baseline, r.currency)}</p>
      <p>เว้นวันนี้ แล้ววัด 7 วันเต็มตั้งแต่ {dayOf(addDays(w.today, 1))} ถึง {dayOf(addDays(w.today, 7))} ด้วยเหตุการณ์เดิม</p>
      <textarea
        aria-label="สิ่งที่เปลี่ยน"
        placeholder="เปลี่ยนอะไรเพียงอย่างเดียว และคาดว่าจะเห็นอะไร"
        maxLength={300}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        required
      />
      <p>บันทึกในเบราว์เซอร์นี้เฉพาะผู้ใช้ปัจจุบัน หลีกเลี่ยงข้อมูลลูกค้า ไม่มีการแก้โฆษณา</p>
      <button className="ox-primary" disabled={!note.trim() || !r.complete}>บันทึกการทดลอง</button>
    </form>
  );
}
export function History({ items, rows, today, remove, failed }) {
  const [confirm, setConfirm] = useState(null);
  return (
    <section className="ox-log">
      <h2>การทดลองของฉัน</h2>
      <p>เก็บในเบราว์เซอร์นี้ · วัดต้นทุนต่อผล 7 วันก่อนและหลัง เว้นวันที่เปลี่ยน ตรวจย้อนหลังได้ในข้อมูล 56 วัน ผลต่างอาจเกิดจากปัจจัยอื่น</p>
      {!items.length && <p className="ox-note">ยังไม่มีบันทึกในตัวกรองนี้ เลือกแคมเปญแล้วกด “เริ่มทดลอง” หลังลงมือจริง</p>}
      {items.map((t) => {
        const id = t.key + t.day, start = addDays(t.day, 1), end = addDays(t.day, 7);
        const r = rows.find((x) => x.key === t.key);
        const after = measure(r?.rows.filter((f) => f.day >= start && f.day <= end) ?? []);
        const ready = after.count === 7 && after.spend != null && after.results != null && !r?.stale;
        const change = ready ? delta(after.cost, t.baseline.cost) : null;
        return (
          <article key={id}>
            <small>{channels[t.provider]} · {t.day} · {t.unit}</small>
            <h3>{t.name}</h3>
            <p>{t.note}</p>
            <p>ก่อน · {stats(t.baseline, t.currency)}</p>
            <p>
              หลัง · {today <= end
                ? `รอถึง ${dayOf(addDays(end, 1))}`
                : ready
                ? stats(after, t.currency)
                : failed
                ? "โหลดไม่สำเร็จ"
                : "ข้อมูลไม่ครบหรือพ้นช่วงย้อนหลัง"}
            </p>
            {today > end && change != null && (
              <p>ต้นทุนต่อผล {percent(change)}{Math.min(t.baseline.results, after.results) < 10 && " · ฐานผลลัพธ์น้อย"}</p>
            )}
            {confirm === id
              ? (
                <>
                  <button onClick={() => remove(t)}>ยืนยันลบ</button>{" "}
                  <button onClick={() => setConfirm(null)}>ยกเลิก</button>
                </>
              )
              : (
                <button onClick={() => setConfirm(id)}>ลบบันทึก</button>
              )}
          </article>
        );
      })}
    </section>
  );
}
