// @vitest-environment jsdom
/* ปุ่มลอยมุมขวาล่าง แทน sidebar (อาร์ตเคาะ mockup 9 ธ.ค. 69 · docs/mockups/nav-island-2026-12-09)
   ปุ่มเดียวบอกหน้าที่อยู่ + แบรนด์ที่ดู · กดแล้วเป็นแผง: ค้นหา · หน้า (แบ่งหมวดตามระบบ) · แบรนด์ + จังหวะ · ผู้ใช้/แจ้งเตือน/ออก
   ตัวเลือกแบรนด์ = ตัวกรอง brand ตัวเดียวกับหน้ารายงาน (เขียนลงลิงก์บนหน้ารายงาน · จำในแท็บบนหน้าอื่น) */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

vi.mock("../src/modules/marketing/useMkt.jsx", () => ({ useApp: () => ({ data: { brands: [
  { id: "b_td", name: "TEAMDEE", active: true }, { id: "b_jk", name: "JK Design", active: true },
  { id: "b_ta", name: "t around", active: true }, { id: "b_off", name: "ปิดแล้ว", active: false },
] } }) }));
vi.mock("../src/shell/NotificationBell.jsx", () => ({ default: () => <button type="button">แจ้งเตือน</button> }));
/* ตัวเลขข้างชื่อหน้าคำนวณจากโมเดลของแต่ละหน้า (ทดสอบใน pageNotes.test.js) — ที่นี่ทดสอบแค่การแสดง */
let mockNotes = {};
vi.mock("../src/shell/usePageNotes.js", () => ({ usePageNotes: () => mockNotes }));
/* จังหวะเดือนนี้คิดจากโมเดลภาพรวม (ทดสอบใน monthPulse.test.js) — ที่นี่ใส่ค่าตรงๆ */
let mockPulse = null;
vi.mock("../src/shell/useMonthPulse.js", () => ({ useMonthPulse: () => mockPulse }));
const { default: NavIsland } = await import("../src/shell/NavIsland.jsx");
const { REPORT_FILTERS_SESSION_KEY } = await import("../src/modules/marketing/ui/reportFilters.js");

afterEach(() => { cleanup(); sessionStorage.clear(); mockNotes = {}; mockPulse = null; });
const user = (role = "team_lead") => ({ name: "อาร์ต", initial: "อา", role, roleLabel: "หัวหน้าทีม", permissions: ["*"] });
let loc;
function Spy() { loc = useLocation(); return null; }
const show = (path = "/mkt/ads", role, onSignOut = () => {}) => render(<MemoryRouter initialEntries={[path]}>
  <NavIsland user={user(role)} onSignOut={onSignOut} /><Routes><Route path="*" element={<Spy />} /></Routes>
</MemoryRouter>);
const pill = () => screen.getByRole("button", { name: /เมนู/ });
const openMenu = () => { fireEvent.click(pill()); return screen.getByRole("dialog", { name: "เมนู" }); };
const nav = () => screen.getByRole("navigation", { name: "หน้า" });

describe("NavIsland — ปุ่มลอย", () => {
  it("ปุ่มบอกหน้าที่อยู่ + แบรนด์ที่ดู · ยังไม่เปิดแผง", () => {
    show("/mkt/campaigns");
    expect(pill().textContent).toContain("แคมเปญ");
    expect(pill().textContent).toContain("ทุกแบรนด์");
    expect(pill().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  /* อาร์ต 10 ธ.ค. 69: ระบบชื่อ SSB Marketing / Ads Optimize + โลโก้ SSB จริง — แผงเมนูบอกว่าอยู่ระบบไหน */
  it("แผงเมนูมีโลโก้ SSB + ชื่อระบบ", () => {
    show();
    const dlg = openMenu();
    expect(within(dlg).getByRole("img", { name: "SSB" })).toBeTruthy();
    expect(within(dlg).getByText("SSB Marketing")).toBeTruthy();
    expect(within(dlg).getByText("Ads Optimize")).toBeTruthy();
  });
  /* อาร์ต 10 ธ.ค. 69 "ลบ" — เอาชื่อผู้ใช้ + ตำแหน่ง (คุณตะ · หัวหน้าทีม) ออกจากแถวล่างของแผง · ปุ่มแจ้งเตือน/ตั้งค่า/ออก ยังอยู่ */
  it("แถวล่างของแผงไม่มีชื่อผู้ใช้/ตำแหน่ง · ปุ่มออกจากระบบยังอยู่", () => {
    show();
    const dlg = openMenu();
    expect(within(dlg).queryByText("อาร์ต")).toBeNull();
    expect(within(dlg).queryByText("หัวหน้าทีม")).toBeNull();
    expect(dlg.querySelector(".isl-me")).toBeNull();
    expect(within(dlg).getByRole("button", { name: "ออกจากระบบ" })).toBeTruthy();
  });
  it("กดปุ่ม = เปิดแผง โฟกัสช่องค้นหา · Esc ปิดและคืนโฟกัสให้ปุ่ม", () => {
    show();
    const dlg = openMenu();
    expect(pill().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(within(dlg).getByRole("textbox", { name: /ค้นหา/ }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(pill());
  });
  it("⌘K / Ctrl+K เปิด-ปิด · / เปิดเมื่อไม่ได้พิมพ์อยู่", () => {
    show();
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(document, { key: "/" });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
  /* อาร์ต 9 ธ.ค. 69: "ตอนเปิดหรือปิด มันกระพริบ" — เก็บทุกเฟรมแล้วเจอ 2 อย่าง
     1) ปิดด้วยเมาส์: ยกเลิก animation ก่อนแผงถูกถอด → clip หลุด แผงเต็มโผล่ 2 เฟรม
     2) ปิดด้วยคีย์บอร์ด: ปุ่มรอ 140ms ก่อนค่อยๆ โผล่ → มุมจอว่างเปล่าแวบหนึ่ง */
  it("ปิดด้วยเมาส์: ไม่ยกเลิก animation ขณะแผงยังอยู่บนจอ (กันแผงเต็มโผล่แวบ)", () => {
    const anims = [];
    const real = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = function () {
      const el = this;
      const a = { playState: "running", onfinish: null, cancel: vi.fn(() => { a.cancelledOnScreen = el.isConnected; }) };
      anims.push(a); return a;
    };
    try {
      show();
      fireEvent.click(pill());
      fireEvent.click(document.querySelector(".isl-scrim"));
      const closing = anims.at(-1);
      act(() => closing.onfinish());
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(closing.cancelledOnScreen).not.toBe(true);   // ยกเลิกตัวที่ถูกแทนในเฟรมเดียวกันได้ แต่ตัวปิดต้องค้างกรอบไว้จนแผงถูกถอด
    } finally { HTMLElement.prototype.animate = real; }
  });
  it("เปิด-ปิดด้วยคีย์บอร์ด: ปุ่มสลับทันที ไม่มีช่วงว่าง", () => {
    show();
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    expect(pill().classList.contains("is-snap")).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(pill().classList.contains("is-snap")).toBe(true);
    expect(pill().classList.contains("is-gone")).toBe(false);
  });
  /* อาร์ต 9 ธ.ค. 69 เลือกแบบ B (docs/mockups/nav-button-2026-12-09): ปุ่มกลม · ไอคอนของหน้าที่อยู่แทนแถบจังหวะ
     ชื่อหน้า · แบรนด์ · ⌘K อยู่ในป้ายที่โผล่ตอนชี้/โฟกัส · มุมปุ่มบอกแบรนด์ที่ดู */
  it("ปุ่มกลม: ไอคอนของหน้าที่อยู่ ไม่ใช่แถบจังหวะ", () => {
    show("/mkt/campaigns");
    expect(document.querySelector(".isl-glyph")).toBeNull();
    expect(pill().querySelector(".isl-ico svg").getAttribute("class")).toContain("lucide-layout-list");
    cleanup();
    show("/mkt/ads");
    expect(pill().querySelector(".isl-ico svg").getAttribute("class")).toContain("lucide-gauge");
  });
  it("ป้ายข้างปุ่ม = ชื่อหน้า · แบรนด์ · ⌘K · ชื่อปุ่มสำหรับโปรแกรมอ่านจอบอกครบ", () => {
    show("/mkt/campaigns");
    const tip = pill().querySelector(".isl-tip");
    expect(tip.textContent).toContain("แคมเปญ");
    expect(tip.textContent).toContain("ทุกแบรนด์");
    expect(tip.querySelector("kbd").textContent).toBe("⌘K");
    expect(pill().textContent).toMatch(/เปิดเมนู.*แคมเปญ.*ทุกแบรนด์/);
  });
  it("มุมปุ่ม = แบรนด์ที่ดู (ทุกแบรนด์ = ไอคอนตาราง · เลือกแบรนด์ = เครื่องหมายแบรนด์)", () => {
    show("/mkt/ads?period=mtd");
    expect(pill().querySelector(".isl-badge .isl-all")).toBeTruthy();
    cleanup();
    show("/mkt/ads?period=mtd&brand=b_jk");
    expect(pill().querySelector(".isl-badge .ads-brandmark")).toBeTruthy();
    expect(pill().querySelector(".isl-tip").textContent).toContain("JK Design");
  });
  it("/ ในช่องพิมพ์ของหน้า ไม่เปิดเมนู", () => {
    show();
    const input = document.createElement("input");
    document.body.appendChild(input); input.focus();
    fireEvent.keyDown(input, { key: "/" });
    expect(screen.queryByRole("dialog")).toBeNull();
    input.remove();
  });
  it("กดฉากหลัง = ปิด", () => {
    show();
    openMenu();
    fireEvent.click(document.querySelector(".isl-scrim"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("NavIsland — หน้า", () => {
  it("หมวดเรียง โฆษณา · เว็บไซต์ · ข้อมูลและบัญชี · เร็วๆ นี้ ไม่ใช่ลิงก์ · Optimize แอด เปิดใช้แล้ว (11 ธ.ค.)", () => {
    show();
    openMenu();
    expect([...nav().querySelectorAll("h2")].map((h) => h.textContent)).toEqual(["โฆษณา", "เว็บไซต์", "ข้อมูลและบัญชี", "เร็วๆ นี้"]);
    expect(within(nav()).getAllByRole("link").map((a) => a.textContent)).toEqual(["ภาพรวม", "แคมเปญ", "Creative", "Optimize แอด", "รายงาน Google", "สถานะ Sync", "บิลและกระทบยอด"]);
    expect(within(nav()).getByRole("link", { name: "Optimize แอด" }).getAttribute("href")).toBe("/mkt/optimize");
    expect(within(nav()).getByRole("link", { name: "รายงาน Google" }).getAttribute("href")).toBe("/mkt/web/google");
    const soon = within(nav()).getByText("ที่มาคนเข้าเว็บ").closest("li");
    expect(soon.querySelector("a")).toBeNull();
  });
  it("หน้าที่อยู่ = aria-current · กดแล้วไปหน้านั้นและปิดแผง", () => {
    show("/mkt/campaigns");
    openMenu();
    expect(within(nav()).getByRole("link", { name: "แคมเปญ" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(nav()).getByRole("link", { name: "สถานะ Sync" }));
    expect(loc.pathname).toBe("/mkt/ads/sync");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(pill().textContent).toContain("สถานะ Sync");
  });
  it("คำสั้นข้างชื่อหน้า = เหตุผลที่ควรเข้าไปดู · อยู่ในชื่อลิงก์ให้โปรแกรมอ่านจอได้ยินด้วย · ไม่มี = ไม่ขึ้น", () => {
    mockNotes = { mkt_campaigns: { text: "3 ควรแก้", tone: "near", title: "ควรหยุด 0 · ควรแก้ 3 แคมเปญ (เดือนนี้)" }, mkt_sync: { text: "06:10" } };
    show();
    openMenu();
    const camp = within(nav()).getByRole("link", { name: /แคมเปญ/ });
    expect(camp.textContent).toContain("3 ควรแก้");
    expect(camp.querySelector("small").className).toContain("is-near");
    expect(within(nav()).getByRole("link", { name: /สถานะ Sync/ }).textContent).toContain("06:10");
    expect(within(nav()).getByRole("link", { name: "Creative" }).querySelector("small")).toBeNull();
  });
  it("บิลและกระทบยอด เห็นเฉพาะ team_lead", () => {
    show("/mkt/ads", "staff");
    openMenu();
    expect(within(nav()).queryByText("บิลและกระทบยอด")).toBeNull();
  });
  it("หน้าแจ้งเตือน: ปุ่มบอกว่าอยู่หน้าแจ้งเตือน", () => {
    show("/notifications");
    expect(pill().textContent).toContain("แจ้งเตือน");
    expect(pill().querySelector(".isl-ico svg").getAttribute("class")).toContain("lucide-bell");
  });
});

describe("NavIsland — ค้นหา + คีย์บอร์ด", () => {
  const search = (text) => fireEvent.change(screen.getByRole("textbox", { name: /ค้นหา/ }), { target: { value: text } });
  const key = (k) => fireEvent.keyDown(screen.getByRole("textbox", { name: /ค้นหา/ }), { key: k });
  it("พิมพ์แล้วตัวที่ไม่ตรงจางลง · Enter = ไปตัวแรกที่ตรง", () => {
    show();
    openMenu();
    search("บิล");
    expect(within(nav()).getByRole("link", { name: "ภาพรวม" }).closest("li").className).toContain("is-miss");
    key("Enter");
    expect(loc.pathname).toBe("/mkt/ads/billing");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("ค้นชื่อแบรนด์ (ไม่สนตัวพิมพ์) แล้ว Enter = เลือกแบรนด์ แผงยังเปิด ช่องค้นหาว่าง", () => {
    show("/mkt/ads");
    openMenu();
    search("team");
    key("Enter");
    expect(new URLSearchParams(loc.search).get("brand")).toBe("b_td");
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: /ค้นหา/ }).value).toBe("");
  });
  it("ลูกศรลงเลื่อนตัวที่เลือก แล้ว Enter", () => {
    show();
    openMenu();
    key("ArrowDown"); key("ArrowDown");
    key("Enter");
    expect(loc.pathname).toBe("/mkt/campaigns");
  });
  it("Esc ตอนมีคำค้น = ล้างคำค้นก่อน ยังไม่ปิด", () => {
    show();
    openMenu();
    search("jk");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: /ค้นหา/ }).value).toBe("");
  });
});

describe("NavIsland — แบรนด์", () => {
  const brands = () => within(screen.getByRole("group", { name: "แบรนด์" }));
  it("ทุกแบรนด์ + เฉพาะแบรนด์ที่เปิดใช้ · ค่าเริ่มต้น = ทุกแบรนด์", () => {
    show();
    openMenu();
    expect(brands().getAllByRole("button").map((b) => b.querySelector("b").textContent)).toEqual(["ทุกแบรนด์", "TEAMDEE", "JK Design", "t around"]);
    expect(brands().getByRole("button", { name: /ทุกแบรนด์/ }).getAttribute("aria-pressed")).toBe("true");
  });
  it("หน้ารายงาน: เลือกแบรนด์แล้วลิงก์มี brand คงพารามิเตอร์อื่น · ทุกแบรนด์ = ลบออก · ปุ่มเปลี่ยนตาม", () => {
    show("/mkt/ads?period=mtd");
    openMenu();
    fireEvent.click(brands().getByRole("button", { name: /TEAMDEE/ }));
    expect(new URLSearchParams(loc.search).get("brand")).toBe("b_td");
    expect(new URLSearchParams(loc.search).get("period")).toBe("mtd");
    expect(pill().textContent).toContain("TEAMDEE");
    fireEvent.click(brands().getByRole("button", { name: /ทุกแบรนด์/ }));
    expect(new URLSearchParams(loc.search).has("brand")).toBe(false);
  });
  it("หน้า Sync: ไม่แตะลิงก์ แต่จำไว้ในแท็บ", () => {
    show("/mkt/ads/sync");
    openMenu();
    fireEvent.click(brands().getByRole("button", { name: /JK Design/ }));
    expect(loc.search).toBe("");
    expect(JSON.parse(sessionStorage.getItem(REPORT_FILTERS_SESSION_KEY)).brand).toBe("b_jk");
    expect(pill().textContent).toContain("JK Design");
  });
  it("ยังไม่มีจังหวะ = ไม่มีตัวเลข", () => {
    show();
    openMenu();
    expect(brands().queryByText(/%/)).toBeNull();
  });
  it("มีจังหวะ = % ตัดทศนิยม + คำสถานะสำหรับโปรแกรมอ่านจอ", () => {
    mockPulse = { brands: [{ id: "b_td", paceValue: 1.1299, paceState: "ontrack" }, { id: "b_jk", paceValue: 0.7, paceState: "bad" }], overall: null };
    show("/mkt/ads?period=mtd&brand=b_jk");
    openMenu();
    const td = brands().getByRole("button", { name: /TEAMDEE/ });
    expect(td.textContent).toContain("112%");
    expect(td.getAttribute("aria-label")).toContain("เหนือแผน");
    expect(brands().getByRole("button", { name: /JK Design/ }).getAttribute("aria-label")).toContain("ช้ากว่าแผน");
  });
});

describe("NavIsland — แถวล่าง", () => {
  it("บอกความสดของค่าแอดเมื่อรู้", () => {
    mockPulse = { brands: [], overall: null, spendThrough: "2026-12-07" };
    show();
    expect(openMenu().textContent).toContain("ค่าแอดถึง 7 ธ.ค.");
  });
  it("ความสดของค่าแอดเมื่อรู้ · ตั้งค่า · ออกจากระบบ (ชื่อผู้ใช้เอาออกแล้ว 10 ธ.ค. 69)", () => {
    const out = vi.fn();
    show("/mkt/ads", "team_lead", out);
    const dlg = openMenu();
    expect(dlg.textContent).not.toContain("อาร์ต");
    expect(dlg.textContent).not.toContain("ค่าแอดถึง");
    fireEvent.click(within(dlg).getByRole("link", { name: "ตั้งค่าโฆษณา" }));
    expect(loc.search).toContain("panel=settings");
    openMenu();
    fireEvent.click(screen.getByRole("button", { name: "ออกจากระบบ" }));
    expect(out).toHaveBeenCalled();
  });
});
