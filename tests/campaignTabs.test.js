/* ระบบ tab หน้าแคมเปญ (สเปก 2026-12-11-campaign-tabs): tab ของหน้ารายละเอียดที่เปิดไว้ */
import { describe, expect, it } from "vitest";
import { addTab, kindOf, removeTab, replaceTab, tabIdOf, closeTarget } from "../src/modules/marketing/campaigns/campaignTabs.js";

const T = (c, s = "", a = "", label = c) => ({ c, s, a, label });

describe("tab ที่เปิดไว้", () => {
  it("ชนิดตามชั้น · id ไม่ชนกันระหว่างชั้น", () => {
    expect([kindOf(T("x")), kindOf(T("x", "s")), kindOf(T("x", "s", "a")), kindOf(T("x", "", "a"))]).toEqual(["campaign", "adset", "ad", "ad"]);
    expect(tabIdOf(T("x", "s"))).not.toBe(tabIdOf(T("x", "", "s")));
  });
  it("เปิดซ้ำ = ไม่เพิ่ม (อัปเดตชื่อ) · เปิดใหม่ต่อท้าย", () => {
    const l = addTab(addTab([], T("a")), T("b"));
    expect(addTab(l, T("a", "", "", "ชื่อใหม่")).map((t) => t.label)).toEqual(["ชื่อใหม่", "b"]);
  });
  it("เกิน 8 = ปิดอันเก่าสุดที่ไม่ได้ดูอยู่", () => {
    let l = [];
    for (let i = 1; i <= 8; i++) l = addTab(l, T(`c${i}`));
    l = addTab(l, T("c9"), { activeId: tabIdOf(T("c1")) });
    expect(l.map((t) => t.c)).toEqual(["c1", "c3", "c4", "c5", "c6", "c7", "c8", "c9"]);
  });
  it("เปิดซ้ำชื่อเดิม / ไม่มีชื่อ = คืนรายการเดิม (ไม่ render ซ้ำ)", () => {
    const l = [T("a")];
    expect(addTab(l, T("a"))).toBe(l);
    expect(addTab(l, { c: "a", s: "", a: "", label: "" })).toBe(l);
  });
  it("ลบ / แทนที่ (‹ › เลื่อนพี่น้อง ใช้ tab เดิม)", () => {
    const l = [T("a"), T("b"), T("c")];
    expect(removeTab(l, tabIdOf(T("b"))).map((t) => t.c)).toEqual(["a", "c"]);
    expect(replaceTab(l, tabIdOf(T("b")), T("z")).map((t) => t.c)).toEqual(["a", "z", "c"]);
    expect(replaceTab([T("a"), T("z")], tabIdOf(T("a")), T("z")).map((t) => t.c)).toEqual(["z"]);   // แทนที่เป็นอันที่เปิดอยู่แล้ว = ไม่ซ้ำ
  });
  it("ปิด tab ที่ดูอยู่ = กลับรายการชนิดนั้น กรองต้นทาง", () => {
    expect(closeTarget(T("c1"))).toEqual({ tab: "campaign", fc: "", fs: "" });
    expect(closeTarget(T("c1", "s1"))).toEqual({ tab: "adset", fc: "c1", fs: "" });
    expect(closeTarget(T("c1", "s1", "a1"))).toEqual({ tab: "ad", fc: "c1", fs: "s1" });
  });
});
