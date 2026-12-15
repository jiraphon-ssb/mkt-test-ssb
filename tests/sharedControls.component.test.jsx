// @vitest-environment jsdom
import { createRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Button, IconButton, SaveButton, SearchField, StatusBadge, TextField, onTabListKeyDown } from "../src/foundation/design/index.js";
import { Sheet } from "../src/modules/marketing/detail/Sheet.jsx";
import { Dropdown } from "../src/modules/marketing/ui/Dropdown.jsx";
import { InfoTip } from "../src/modules/marketing/ui/InfoTip.jsx";
import { Pagination } from "../src/modules/marketing/ui/Pagination.jsx";
import { DateRangePicker } from "../src/modules/marketing/ui/DateRangePicker.jsx";
import { CompareControl } from "../src/modules/marketing/ui/CompareControl.jsx";

afterEach(cleanup);

describe("ปุ่มและช่องกรอกส่วนกลาง", () => {
  it("ปุ่มทั่วไปไม่ส่งฟอร์ม ปุ่มส่งฟอร์มระบุได้ และใช้ ref เดิมได้", () => {
    const submit = vi.fn(e => e.preventDefault());
    const ref = createRef();
    render(<form onSubmit={submit}>
      <IconButton label="ปิด" ref={ref}>×</IconButton>
      <Button variant="primary" type="submit">เข้าระบบ</Button>
    </form>);
    expect(ref.current).toBe(screen.getByRole("button", { name: "ปิด" }));
    fireEvent.click(ref.current);
    expect(submit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("เข้าระบบ"));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("บันทึกแสดงสถานะเดียวเสมอ เคารพสิทธิ์ ล็อกระหว่างรอ และลองใหม่ได้", () => {
    const save = vi.fn();
    const view = props => <SaveButton onClick={save} {...props}>บันทึก 3 ช่อง</SaveButton>;
    const { rerender } = render(view({ dirty: true, disabled: true }));
    const button = screen.getByRole("button");
    fireEvent.click(button);
    expect(save).not.toHaveBeenCalled();
    rerender(view({ dirty: true, saved: true }));
    expect(button.textContent).toBe("บันทึก 3 ช่อง");
    fireEvent.click(button);
    rerender(view({ dirty: true, busy: true, failed: true }));
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.textContent).toMatch(/กำลังบันทึก/);
    fireEvent.click(button);
    expect(save).toHaveBeenCalledTimes(1);
    rerender(view({ dirty: true, failed: true }));
    fireEvent.click(screen.getByText("ลองบันทึกอีกครั้ง"));
    expect(save).toHaveBeenCalledTimes(2);
    rerender(view({ dirty: false, saved: true }));
    expect(button.textContent).toBe("บันทึกแล้ว");
    expect(button.disabled).toBe(true);
  });

  it("ล้างเฉพาะช่องที่เลือก คืนโฟกัส และไม่แก้ตัวกรองอีกชุด", () => {
    const inputRef = createRef();
    function Filters() {
      const [a, changeA] = useState("");
      const [b, changeB] = useState("คลิป");
      return <>
        <SearchField inputRef={inputRef} label="แคมเปญ" value={a} onChange={changeA} clearLabel="ล้างแคมเปญ" />
        <SearchField label="ชิ้นงาน" value={b} onChange={changeB} />
      </>;
    }
    render(<Filters />);
    const input = screen.getByRole("searchbox", { name: "แคมเปญ" });
    expect(inputRef.current).toBe(input);
    expect(screen.queryByRole("button", { name: "ล้างแคมเปญ" })).toBeNull();
    fireEvent.change(input, { target: { value: "A123" } });
    fireEvent.click(screen.getByRole("button", { name: "ล้างแคมเปญ" }));
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("");
    expect(screen.getByLabelText("ชิ้นงาน").value).toBe("คลิป");
    fireEvent.click(screen.getByRole("button", { name: "ล้างคำค้น" }));
    expect(document.activeElement).toBe(screen.getByLabelText("ชิ้นงาน"));
  });

  it("เชื่อมคำอธิบายและข้อผิดพลาดกับช่องที่เกี่ยวข้องเท่านั้น", () => {
    render(<>
      <TextField label="บัญชี" hint="เลข 4 หลัก" error="กรอกตัวเลข" />
      <TextField label="ชื่อ" />
      <StatusBadge tone="amber">เฝ้าระวัง</StatusBadge>
    </>);
    const input = screen.getByLabelText("บัญชี");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const ids = input.getAttribute("aria-describedby").split(" ");
    expect(ids.map(id => document.getElementById(id).textContent)).toEqual(["เลข 4 หลัก", "กรอกตัวเลข"]);
    expect(screen.getByLabelText("ชื่อ").hasAttribute("aria-invalid")).toBe(false);
    expect(screen.getByText("เฝ้าระวัง").dataset.tone).toBe("amber");
  });
});

describe("ใช้คีย์บอร์ดร่วมกันโดยแต่ละหน้ายังควบคุมงานของตัวเอง", () => {
  it("แท็บข้ามปุ่มที่ปิดอยู่ วนหัวท้าย และไม่ข้ามกลุ่ม", () => {
    const select = vi.fn();
    render(<>
      <div role="tablist" onKeyDown={onTabListKeyDown}>
        <button role="tab" onClick={() => select(1)}>บัญชี</button>
        <button role="tab" disabled>กฎ</button>
        <button role="tab" onClick={() => select(3)}>เป้า</button>
      </div>
      <div role="tablist" onKeyDown={onTabListKeyDown}><button role="tab">Sync</button></div>
    </>);
    screen.getByText("บัญชี").focus();
    for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft", "Home", "End"]) {
      fireEvent.keyDown(document.activeElement, { key });
    }
    expect(select.mock.calls.flat()).toEqual([3, 1, 3, 1, 3]);
    expect(document.activeElement).toBe(screen.getByText("เป้า"));
    fireEvent.keyDown(document.activeElement, { key: "ArrowLeft", altKey: true });
    expect(select).toHaveBeenCalledTimes(5);
  });

  it("เปิดกล่องยืนยันซ้อนแล้วกลับไปกรอกต่อได้ คืนโฟกัสและการเลื่อนเมื่อปิดชั้นสุดท้าย", () => {
    const close = vi.fn();
    const overflow = document.body.style.overflow;
    const page = open => <>
      <Button>แก้ไข</Button>
      {open && <Sheet title="แก้รายการ" dirty onClose={close}><input aria-label="ชื่อ" /></Sheet>}
    </>;
    const { rerender } = render(page(false));
    screen.getByText("แก้ไข").focus();
    rerender(page(true));
    const input = screen.getByLabelText("ชื่อ");
    input.focus();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(document.activeElement).toBe(screen.getByText("กลับไปกรอกต่อ"));
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(close).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.click(screen.getByText("ปิดโดยไม่บันทึก"));
    expect(close).toHaveBeenCalledTimes(1);
    rerender(page(false));
    expect(document.activeElement).toBe(screen.getByText("แก้ไข"));
    expect(document.body.style.overflow).toBe(overflow);
  });

  it("คืนโฟกัสให้ปุ่มที่เปิดฟอร์มได้แม้ช่องในฟอร์มจะได้ autoFocus ก่อน", () => {
    const page = open => <>
      <div inert={open}><Button>เปิดฟอร์ม</Button></div>
      {open && <Sheet title="ฟอร์ม"><TextField label="ชื่อบัญชี" autoFocus /></Sheet>}
    </>;
    const { rerender } = render(page(false));
    const open = screen.getByText("เปิดฟอร์ม");
    open.focus();
    rerender(page(true));
    expect(document.activeElement).toBe(screen.getByLabelText("ชื่อบัญชี"));
    rerender(page(false));
    expect(document.activeElement).toBe(open);
  });

  it("Esc ปิดเมนูหรือคำอธิบายก่อนหน้าต่างหลัก", () => {
    const close = vi.fn();
    render(<Sheet title="ตั้งค่า" onClose={close}>
      <Dropdown label="แบรนด์" options={[["a", "A"]]} value="a" />
      <InfoTip label="บัญชี" lines={["ดูจากรหัส"]} />
    </Sheet>);
    for (const name of ["แบรนด์", "รายละเอียด บัญชี"]) {
      const trigger = screen.getByRole("button", { name });
      trigger.focus();
      fireEvent.click(trigger);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      fireEvent.keyDown(document.activeElement, { key: "Escape" });
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(trigger);
      expect(close).not.toHaveBeenCalled();
    }
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("กำหนดขนาดตัวเลือกวันที่ ฐานเทียบ และตัวแบ่งหน้าได้อิสระจากชื่อหน้า", () => {
    const pager = { page: 1, pages: 2, from: 1, to: 10, total: 20, pageSize: 10, setPage: vi.fn() };
    const { container } = render(<>
      <DateRangePicker size="roomy" from="2026-09-01" to="2026-09-14" period="mtd" />
      <CompareControl period="wtd" value="previous" />
      <Pagination size="roomy" pager={pager} sizes={[10,20]} />
    </>);
    expect(container.querySelector(".drp").dataset.size).toBe("roomy");
    expect(screen.getByLabelText("เทียบ").parentElement.dataset.size).toBe("compact");
    expect(screen.getByLabelText("จำนวนต่อหน้า").parentElement.dataset.size).toBe("roomy");
    fireEvent.click(screen.getByLabelText("หน้าถัดไป"));
    expect(pager.setPage).toHaveBeenCalledWith(2);
  });
});
