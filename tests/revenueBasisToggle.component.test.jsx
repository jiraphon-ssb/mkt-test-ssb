// @vitest-environment jsdom
/* อาร์ต 9 ธ.ค. 69: "คิดจาก ยอดใหม่ ยอดรวม อันนี้คืออะไร" + อยากแยกยอดเก่า — ป้ายบอกว่าเลือกฐานยอดขาย · 3 ทาง · ชื่อเต็มชี้ดูได้ */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RevenueBasisToggle } from "../src/modules/marketing/ui/RevenueBasisToggle.jsx";
import { readReportFilters } from "../src/modules/marketing/ui/reportFilters.js";

afterEach(cleanup);
describe("RevenueBasisToggle", () => {
  it("ยอดขาย: รวม · ลูกค้าใหม่ · ลูกค้าเก่า · กดลูกค้าเก่า = ส่ง old", () => {
    const onChange = vi.fn();
    render(<RevenueBasisToggle value="total" onChange={onChange} />);
    const radios = screen.getAllByRole("radio").map((r) => r.textContent);
    expect(radios).toEqual(["รวม", "ลูกค้าใหม่", "ลูกค้าเก่า"]);
    expect(screen.getByRole("radiogroup").textContent).toMatch(/^ยอดขาย/);
    fireEvent.click(screen.getByRole("radio", { name: "ลูกค้าเก่า" }));
    expect(onChange).toHaveBeenCalledWith("old");
    expect(screen.getByRole("radio", { name: "ลูกค้าเก่า" }).title).toContain("รวม − ลูกค้าใหม่");
  });
  it("ลิงก์ basis=old อ่านได้ ไม่ตกกลับเป็นยอดรวม", () => {
    expect(readReportFilters(new URLSearchParams("basis=old"), null, { today: "2026-12-09", page: "ads" }).basis).toBe("old");
  });
});
