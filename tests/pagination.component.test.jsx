// @vitest-environment jsdom
/* แถบแบ่งหน้า — อาร์ต 9 ธ.ค. 69 "ไม่เอา ui slop": ถอดกล่องกรอบ ปุ่มกรอบทุกปุ่ม ป้าย "ก่อนหน้า/ถัดไป" และหน้าปัจจุบันสีน้ำเงิน
   (น้ำเงินสงวนไว้ให้ "แผน") · คลาสเปลี่ยน .pg → .pgn เพราะ .pg ชนกับมาตรวัด PaceGauge */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { Pagination } from "../src/modules/marketing/ui/Pagination.jsx";

afterEach(cleanup);
const pager = (over = {}) => ({ page: 1, pages: 3, from: 1, to: 12, total: 29, pageSize: 12, setPage: vi.fn(), setPageSize: vi.fn(), ...over });

describe("Pagination", () => {
  it("ใช้คลาส .pgn ไม่ชนกับมาตรวัด .pg · บอกช่วงที่แสดงจากทั้งหมด", () => {
    const { container } = render(<Pagination pager={pager()} sizes={[12, 24, 48]} unit="ชิ้นงาน" />);
    expect(container.querySelector(".pg")).toBeNull();
    const nav = screen.getByRole("navigation", { name: "แบ่งหน้า" });
    expect(nav.classList.contains("pgn")).toBe(true);
    expect(nav.querySelector(".pgn-count").textContent).toBe("1–12 จาก 29 ชิ้นงาน");
  });
  it("ปุ่มก่อน/ถัดไปเป็นไอคอนพร้อมชื่อให้โปรแกรมอ่านจอ · ไม่มีป้ายข้อความ", () => {
    render(<Pagination pager={pager({ page: 2 })} sizes={[12, 24]} />);
    const prev = screen.getByRole("button", { name: "หน้าก่อนหน้า" });
    const next = screen.getByRole("button", { name: "หน้าถัดไป" });
    expect(prev.textContent).toBe("");
    expect(next.textContent).toBe("");
    expect(screen.getByRole("button", { name: "หน้า 2" }).getAttribute("aria-current")).toBe("page");
  });
  it("กดเลขหน้า = เปลี่ยนหน้า + แจ้ง onChange · หน้าแรกกดก่อนหน้าไม่ได้", () => {
    const p = pager(), onChange = vi.fn();
    render(<Pagination pager={p} sizes={[12]} onChange={onChange} />);
    expect(screen.getByRole("button", { name: "หน้าก่อนหน้า" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "หน้า 3" }));
    expect(p.setPage).toHaveBeenCalledWith(3);
    expect(onChange).toHaveBeenCalledWith(3);
  });
  it("มีหน้าเดียว = มีแค่จำนวน ไม่มีปุ่มเลขหน้า", () => {
    render(<Pagination pager={pager({ pages: 1, to: 9, total: 9 })} sizes={[12]} />);
    expect(screen.queryByRole("button", { name: "หน้าถัดไป" })).toBeNull();
  });
});
