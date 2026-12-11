// @vitest-environment jsdom
import { useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useDialogFocus } from "../src/modules/marketing/ui/useDialogFocus.js";
afterEach(cleanup);
function Dialog() {
  const ref = useRef(null);
  useDialogFocus(true, ref, () => {});
  return <section role="dialog" ref={ref}><button>ปิด</button><button>รายการสุดท้ายที่เห็น</button><div style={{ display: "none" }}><button>รายการที่ซ่อนบนมือถือ</button></div><details><summary>ข้อมูลอ้างอิง</summary><a href="#test">ลิงก์ในส่วนที่ยังพับ</a></details></section>;
}
describe("focus ไม่หลงเข้าเนื้อหาที่ซ่อน", () => {
  it("Shift+Tab จากปิดย้อนไปปุ่มสุดท้ายที่เห็น แทนลิงก์ใน details ที่พับอยู่", () => {
    render(<Dialog />);
    const close = screen.getByRole("button", { name: "ปิด" });
    close.focus(); fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    // summary เป็นตัวควบคุมที่ใช้คีย์บอร์ดได้ตาม native details
    expect(document.activeElement).toBe(screen.getByText("ข้อมูลอ้างอิง"));
    fireEvent.keyDown(document.activeElement, { key: "Tab" });
    expect(document.activeElement).toBe(close);
  });
});
