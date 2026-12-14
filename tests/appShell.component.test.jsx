// @vitest-environment jsdom
/* กรอบแอป — ผู้ใช้ที่ยังไม่มีสิทธิ์ดูหน้าไหนเลย (รีวิวท้าย branch รื้อ UI 9 ธ.ค. 69)
   เดิมตกไป "/ap" ซึ่งไม่มีหน้าแล้ว → "*" พาไป "/ap" → "*" … วนไม่จบ จอว่าง */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

let mockUser = null;
vi.mock("../src/foundation/auth/AuthContext.jsx", () => ({ useAuth: () => ({ user: mockUser, loading: false, signOut: () => {} }) }));
vi.mock("../src/shell/NavIsland.jsx", () => ({ default: () => null }));
vi.mock("../src/modules/marketing/MarketingModule.jsx", () => ({ default: function Page({view}) {return <p data-url={useLocation().search}>หน้า:{view}</p>;} }));
const { default: AppShell } = await import("../src/shell/AppShell.jsx");

afterEach(cleanup);

it("ไม่มีสิทธิ์ดูหน้าไหนเลย = บอกตรงๆ ว่ายังไม่มีสิทธิ์ ไม่เด้งไปหน้าที่ไม่มีอยู่", async () => {
  mockUser = { name: "ทดสอบ", role: "guest", permissions: [] };
  render(<MemoryRouter initialEntries={["/"]}><AppShell /></MemoryRouter>);
  expect(await screen.findByRole("heading", { name: "บัญชีนี้ยังไม่มีสิทธิ์ดูหน้าไหน" })).toBeTruthy();
});

it("redirects old Optimize links to the same brand, channel and period inside campaigns", async () => {
  mockUser = { name: "ทดสอบ", role: "team_lead", permissions: ["marketing.dash.view"] };
  render(<MemoryRouter initialEntries={["/mkt/optimize?brand=b_td&network=google&span=14"]}><AppShell /></MemoryRouter>);
  const page = await screen.findByText("หน้า:campaigns");
  const query = new URLSearchParams(page.dataset.url);
  expect(Object.fromEntries(query)).toEqual({panel:"optimize",brand:"b_td",channel:"Google Ads",span:"14"});
});
