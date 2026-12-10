// @vitest-environment jsdom
/* ข้อความที่คั่นด้วย " · " ต้องตัดบรรทัดได้เฉพาะระหว่างท่อน
   (ตรวจ responsive 10 ธ.ค. 69: Chrome ไม่รู้จักคำทับศัพท์ "ออเดอร์" → ตัดเป็น "ออเด|อร์" ที่จอ 320) */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Phrases } from "../src/modules/marketing/ui/Phrases.jsx";

afterEach(cleanup);

const html = (text) => render(<p><Phrases text={text} /></p>).container.querySelector("p");

describe("Phrases", () => {
  it("แต่ละท่อนสั้นห่อด้วย .nobr — ตัดบรรทัดได้แค่ช่องว่างหลัง ·", () => {
    const p = html("ยอด · Lead · ออเดอร์ มาครบ");
    expect([...p.querySelectorAll(".nobr")].map((s) => s.textContent)).toEqual(["ยอด ·", "Lead ·", "ออเดอร์ มาครบ"]);
  });

  it("ข้อความที่อ่านได้ (textContent) ยังเหมือนเดิม ยกเว้นช่องว่างหน้า · เป็น NBSP", () => {
    expect(html("ยอด · Lead · ออเดอร์").textContent.replace(/ /g, " ")).toBe("ยอด · Lead · ออเดอร์");
  });

  it("ท่อนยาวเกิน 24 ตัวไม่ห่อ — กันล้นจอแคบ", () => {
    const long = "เป้าเดือนนี้ยังไม่ตั้ง: ยอดลูกค้าใหม่";
    const p = html(`${long} · มัดจำ`);
    expect([...p.querySelectorAll(".nobr")].map((s) => s.textContent)).toEqual(["มัดจำ"]);
    expect(p.textContent.startsWith(`${long} ·`)).toBe(true);
  });

  it("ไม่มี · หรือไม่ใช่ข้อความ = คืนค่าเดิม", () => {
    expect(html("ดึงวันละครั้ง").innerHTML).toBe("ดึงวันละครั้ง");
    expect(html(null).innerHTML).toBe("");
  });
});
