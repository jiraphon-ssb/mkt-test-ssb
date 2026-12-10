// @vitest-environment jsdom
/* แถบ "อ่านอย่างเดียว" — เปิดแอปตอนต่อฐานไม่ติด จอแสดงข้อมูลเดโม และสิ่งที่แก้จะไม่ถูกบันทึก (ตัวกันอยู่ใน supabaseStore)
   ผู้ใช้ต้องรู้ก่อนแก้ ไม่งั้นนึกว่าบันทึกแล้ว · มีทางออก = ลองเชื่อมต่อใหม่ (โหลดหน้า) */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const state = { readOnly: false };
vi.mock("../src/foundation/data/apiClient.js", () => ({ apiClient: { marketing: { readOnly: () => state.readOnly } } }));
const { default: ReadOnlyBanner } = await import("../src/shell/ReadOnlyBanner.jsx");

afterEach(() => { cleanup(); state.readOnly = false; });

describe("ReadOnlyBanner", () => {
  it("ต่อฐานได้ปกติ = ไม่แสดงอะไร", () => {
    const { container } = render(<ReadOnlyBanner />);
    expect(container.textContent).toBe("");
  });
  it("อ่านอย่างเดียว = บอกว่าเป็นข้อมูลตัวอย่าง · สิ่งที่แก้ไม่ถูกบันทึก · มีปุ่มลองเชื่อมต่อใหม่", () => {
    state.readOnly = true;
    const reload = vi.fn();
    render(<ReadOnlyBanner onRetry={reload} />);
    const bar = screen.getByRole("alert");
    expect(bar.textContent).toMatch(/ต่อฐานข้อมูลไม่สำเร็จ/);
    expect(bar.textContent).toMatch(/ไม่ถูกบันทึก/);
    fireEvent.click(screen.getByRole("button", { name: "ลองเชื่อมต่อใหม่" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
