// @vitest-environment jsdom
/* กรอบแอป — ผู้ใช้ที่ยังไม่มีสิทธิ์ดูหน้าไหนเลย (รีวิวท้าย branch รื้อ UI 9 ธ.ค. 69)
   เดิมตกไป "/ap" ซึ่งไม่มีหน้าแล้ว → "*" พาไป "/ap" → "*" … วนไม่จบ จอว่าง */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

let mockUser = null;
vi.mock("../src/foundation/auth/AuthContext.jsx", () => ({ useAuth: () => ({ user: mockUser, loading: false, signOut: () => {} }) }));
vi.mock("../src/shell/NavIsland.jsx", () => ({ default: () => null }));
const { default: AppShell } = await import("../src/shell/AppShell.jsx");

afterEach(cleanup);

it("ไม่มีสิทธิ์ดูหน้าไหนเลย = บอกตรงๆ ว่ายังไม่มีสิทธิ์ ไม่เด้งไปหน้าที่ไม่มีอยู่", async () => {
  mockUser = { name: "ทดสอบ", role: "guest", permissions: [] };
  render(<MemoryRouter initialEntries={["/"]}><AppShell /></MemoryRouter>);
  expect(await screen.findByRole("heading", { name: "บัญชีนี้ยังไม่มีสิทธิ์ดูหน้าไหน" })).toBeTruthy();
});
