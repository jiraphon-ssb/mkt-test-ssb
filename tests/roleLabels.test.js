/* ชื่อตำแหน่งที่ผู้ใช้เห็น (แถวล่างของเมนู) — เดิมขึ้นรหัสดิบ team_lead */
import { describe, expect, it } from "vitest";
import { roleLabelOf } from "../src/foundation/auth/roleLabels.js";

describe("roleLabelOf", () => {
  it("ตำแหน่งทีมการตลาด = ภาษาไทย", () => {
    expect(roleLabelOf("team_lead")).toBe("หัวหน้าทีม");
    expect(roleLabelOf("content_owner")).toBe("ทีมคอนเทนต์");
    expect(roleLabelOf("performance_marketer")).toBe("ทีมยิงแอด");
  });
  it("ตำแหน่งที่ไม่รู้จัก (ของระบบอื่นบนแพลตฟอร์ม) = คงรหัสเดิม ไม่เดาคำแปล", () => {
    expect(roleLabelOf("finance_manager")).toBe("finance_manager");
  });
});
