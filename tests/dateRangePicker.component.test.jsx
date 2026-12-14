// @vitest-environment jsdom
/* ตรวจรอบ 28 ก.ย.: ช่วงสำเร็จรูปในตัวเลือกต้องตรงกับที่หน้าคิดจริง — ข้อมูลถึง 26 = "7 วันล่าสุด" คือ 20–26 ไม่ใช่ 22–28 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DateRangePicker } from "../src/modules/marketing/ui/DateRangePicker.jsx";

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("DateRangePicker — through", () => {
  it("เลือก 7 วันล่าสุด ขณะข้อมูลถึง 26 ก.ย. = สรุปช่วง 20 – 26 ก.ย. · ส่งช่วงนั้นเมื่อยืนยัน", () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-09-28T09:00:00"));
    const onChange = vi.fn();
    render(<DateRangePicker period="mtd" from="2026-09-01" to="2026-09-26" max="2026-09-28" through="2026-09-26" onChange={onChange} />);
    fireEvent.click(document.querySelector(".drp-trigger"));
    fireEvent.click(screen.getByRole("radio", { name: "7 วันล่าสุด" }));
    expect(document.querySelector(".drp-summary").textContent).toContain("20 – 26 ก.ย.");
    fireEvent.click(screen.getByRole("button", { name: /ใช้ช่วงนี้|ยืนยัน|ตกลง/ }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ period: "7d", from: "2026-09-20", to: "2026-09-26" }));
  });
});

describe("ปฏิทินบนมือถือ", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([320, 375, 390])("จอ %i เปิดเดือนล่าสุด เลือกข้ามปี ย้อนกลับมาเดือนเดิม และกันวันอนาคต", (width) => {
    vi.stubGlobal("innerWidth", width);
    const onChange = vi.fn();
    render(<DateRangePicker period="mtd" from="2026-01-01" to="2026-01-14" max="2026-01-14" onChange={onChange}/>);
    const trigger = document.querySelector(".drp-trigger");
    fireEvent.click(trigger);
    expect(screen.getAllByRole("grid")).toHaveLength(1);
    expect(screen.getByRole("grid", { name: "มกราคม 2569" })).toBeTruthy();
    const next = () => screen.getByRole("button", { name: "เดือนถัดไป" });
    expect(next().disabled).toBe(true);
    expect(screen.getByRole("gridcell", { name: "15 ม.ค. 2569" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "เดือนก่อนหน้า" }));
    fireEvent.click(screen.getByRole("gridcell", { name: "30 ธ.ค. 2568" }));
    expect(screen.getByText("ใช้ช่วงนี้").disabled).toBe(true);
    fireEvent.click(next());
    fireEvent.click(screen.getByRole("gridcell", { name: "4 ม.ค. 2569" }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("ใช้ช่วงนี้"));
    expect(onChange).toHaveBeenCalledWith({ period: "custom", from: "2025-12-30", to: "2026-01-04" });
    expect(document.activeElement).toBe(trigger);
  });

  it("หมุนจอระหว่างเลือกช่วงไม่ทำวันเริ่มหาย และยกเลิกได้โดยไม่เปลี่ยนช่วงจริง", () => {
    vi.stubGlobal("innerWidth", 1100);
    const onChange = vi.fn();
    render(<DateRangePicker period="custom" from="2026-11-01" to="2026-12-12" max="2026-12-14" onChange={onChange}/>);
    fireEvent.click(document.querySelector(".drp-trigger"));
    expect(screen.getAllByRole("grid")).toHaveLength(2);
    fireEvent.click(screen.getByRole("gridcell", { name: "29 พ.ย. 2569" }));
    vi.stubGlobal("innerWidth", 390);
    fireEvent(window, new Event("resize"));
    expect(screen.getAllByRole("grid")).toHaveLength(1);
    fireEvent.click(screen.getByRole("gridcell", { name: "2 ธ.ค. 2569" }));
    expect(document.querySelector(".drp-summary").textContent).toContain("4 วัน");
    fireEvent.click(screen.getByText("ยกเลิก"));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

/* อาร์ต 9 ธ.ค. 69: หัวหน้าย้ายตัวกรองไปชิดขวา → popover ที่เปิดชิดซ้ายของปุ่มล้นขอบจอขวา (เดือนที่ 2 + ปุ่มยกเลิกโดนตัด)
   ล้นขวาเมื่อไร = ชิดขวาของปุ่มแทน */
describe("DateRangePicker — ไม่ล้นขอบจอ", () => {
  const rectOf = (pop) => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    return this.classList.contains("drp-pop") ? { left: pop.left, right: pop.right, top: 0, bottom: 0, width: pop.right - pop.left, height: 0 } : { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
  });
  afterEach(() => vi.restoreAllMocks());
  it("ล้นขวา = ชิดขวาของปุ่ม", () => {
    rectOf({ left: 600, right: 1450 });
    render(<DateRangePicker period="mtd" from="2026-12-01" to="2026-12-09" max="2026-12-09" onChange={() => {}} />);
    fireEvent.click(document.querySelector(".drp-trigger"));
    expect(document.querySelector(".drp-pop").classList.contains("drp-pop--end")).toBe(true);
  });
  it("พอดีจอ = ชิดซ้ายเหมือนเดิม", () => {
    rectOf({ left: 40, right: 900 });
    render(<DateRangePicker period="mtd" from="2026-12-01" to="2026-12-09" max="2026-12-09" onChange={() => {}} />);
    fireEvent.click(document.querySelector(".drp-trigger"));
    expect(document.querySelector(".drp-pop").classList.contains("drp-pop--end")).toBe(false);
  });
});
