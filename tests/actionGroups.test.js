/* กลุ่ม "สิ่งที่ควรทำ" ของหน้าแคมเปญ (รื้อ UI 9 ธ.ค. 69) — แถบค่าแอดไปอยู่ไหน + หัวกลุ่มในตาราง ใช้ชุดเดียวกัน */
import { describe, expect, it } from "vitest";
import { ACTION_GROUPS, actionGroupOf, groupByAction } from "../src/modules/marketing/campaigns/actionGroups.js";

const row = (tag, spend, over = {}) => ({ key: `${tag}-${spend}`, spend, decision: { tag }, ...over });

describe("actionGroups", () => {
  it("ลำดับคงที่ จากต้องลงมือก่อนไปหาไม่ต้องทำอะไร", () => {
    expect(ACTION_GROUPS.map((g) => g.key)).toEqual(["stop", "fix", "gate", "scale", "ok", "wait"]);
  });

  it("ป้ายที่ไม่ต้องลงมือ (ติดตาม · ต้นทุนดี · แพงแต่ขายได้ · หยุดใช้เงินแล้ว) อยู่กลุ่มปกติ", () => {
    for (const tag of ["watch", "good", "sells", "idle"]) expect(actionGroupOf(row(tag, 1))).toBe("ok");
    expect(actionGroupOf(row("stop", 1))).toBe("stop");
    expect(actionGroupOf(row("gate", 1))).toBe("gate");
    expect(actionGroupOf(row("scale", 1))).toBe("scale");
    expect(actionGroupOf(row("wait", 1))).toBe("wait");
  });

  it("ป้ายที่ไม่รู้จัก หรือไม่มีคำตัดสิน = ปกติ (ไม่หายไปจากแถบเงิน)", () => {
    expect(actionGroupOf(row("something-new", 1))).toBe("ok");
    expect(actionGroupOf({ spend: 1 })).toBe("ok");
  });

  it("รวมจำนวนและค่าแอดต่อกลุ่ม · ครบทุกกลุ่มแม้ว่าง · ผลรวมเท่าค่าแอดทั้งหมด", () => {
    const rows = [row("stop", 100), row("fix", 200), row("fix", 50), row("watch", 300), row("good", 25.5)];
    const groups = groupByAction(rows);
    expect(groups.map((g) => g.key)).toEqual(ACTION_GROUPS.map((g) => g.key));
    const by = Object.fromEntries(groups.map((g) => [g.key, g]));
    expect(by.fix).toMatchObject({ count: 2, spend: 250 });
    expect(by.ok).toMatchObject({ count: 2, spend: 325.5 });
    expect(by.wait).toMatchObject({ count: 0, spend: 0 });
    expect(by.fix.rows.map((r) => r.key)).toEqual(["fix-200", "fix-50"]);
    expect(groups.reduce((n, g) => n + g.spend, 0)).toBe(675.5);
  });

  it("ค่าแอดที่ไม่รู้ (null) นับแถวแต่ไม่ทำให้ยอดรวมเป็น NaN", () => {
    const [stop] = groupByAction([row("stop", null), row("stop", 10)]);
    expect(stop).toMatchObject({ count: 2, spend: 10 });
  });
});
