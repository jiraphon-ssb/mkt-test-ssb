// @vitest-environment jsdom
/* หน้าตั้งค่าข้อมูลโฆษณา — แท็บเป้าของเราถอดแล้ว (แผน 2026-09-17 ข้อ 4) เป้าทั้งหมดใช้ของระบบขาย */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const auth = { demo: true, user: { role: "team_lead" } };
vi.mock("../src/foundation/auth/AuthContext.jsx", () => ({ useAuth: () => auth }));
/* เครื่องนี้มี .env จริง → ถ้าไม่ mock หน้าตั้งค่าจะยิง Edge Function จริงตอนเทส
   (ค้างจนหมดเวลา และผลเทสขึ้นกับเน็ต) — ตัดออกให้เทสเป็นของมันเองล้วนๆ */
const oauthState = { authorizations: [], accounts: [], teamAccounts: [], isLead: true };
const oauthImpl = { fn: null };
const disconnectCalls = [];   // เทสที่ต้องคุมจังหวะคำตอบรายช่องทาง ใส่ฟังก์ชันตรงนี้
/* ChatGPT Ads (10 ธ.ค. 69): จดอาร์กิวเมนต์ของ saveConnections / connectKey · เทสเปลี่ยนคำตอบได้ผ่าน *Impl.fn */
const saveCalls = [], keyCalls = [], oauthCalls = [];
const saveImpl = { fn: null }, keyImpl = { fn: null }, connectionsImpl = { fn: null };
vi.mock("../src/foundation/data/apiClient.js", () => ({
  apiClient: {
    ads: {
      oauthStatus: (provider) => { oauthCalls.push(provider); return oauthImpl.fn ? oauthImpl.fn(provider) : Promise.resolve(oauthState); },
      startOAuth: async (...args) => { oauthCalls.push(`start:${args[0]}`); return "https://example.test/authorize"; },
      disconnectOAuth: async (...args) => { disconnectCalls.push(args); return { disconnected: true }; },
      saveConnections: async (...args) => { saveCalls.push(args); return saveImpl.fn ? saveImpl.fn(...args) : { connections: [], errors: [] }; },
      connectKey: async (...args) => { keyCalls.push(args); return keyImpl.fn ? keyImpl.fn(...args) : { account: null }; },
      connections: async () => (connectionsImpl.fn ? connectionsImpl.fn() : []),
      reconciliations: async () => [],
      salesGoals: async () => [],
      goalOverrides: async () => [],
    },
  },
}));
const { AdsControlCenter } = await import("../src/modules/marketing/ads/AdsControlCenter.jsx");

afterEach(() => {
  cleanup(); auth.user = { role: "team_lead" }; auth.demo = true; oauthImpl.fn = null; disconnectCalls.length = 0;
  saveCalls.length = 0; keyCalls.length = 0; oauthCalls.length = 0; saveImpl.fn = null; keyImpl.fn = null; connectionsImpl.fn = null;
  oauthState.authorizations = []; oauthState.accounts = []; oauthState.teamAccounts = [];
});
const brands = [{ id: "b_td", name: "TEAMDEE" }];

describe("AdsControlCenter", () => {
  /* 18 ก.ย. 69: แท็บ "เป้า" กลับมา แต่สัญญาเปลี่ยน — ไม่ใช่ที่ตั้งเป้าหลักเหมือนยุคก่อน
     เป้าหลักยังมาจากระบบขาย/ระบบ TMK · แท็บนี้ไว้ดูว่าได้อะไรมาแล้ว ขาดอะไร แล้วเติมทับได้ */
  it("มีแท็บเป้า · บอกว่าเป้าหลักมาจากระบบขายพร้อมลิงก์ไปสถานะ Sync", () => {
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} /></MemoryRouter>);
    // 10 ธ.ค. 69 รอบ 3: แท็บจริง (tablist) ไม่ใช่ปุ่มในกล่อง · ไม่มีเลขนำหน้า (ไม่ใช่ wizard ทีละขั้น)
    const tabs = screen.getByRole("tablist", { name: "หมวดการตั้งค่าภาพรวมโฆษณา" });
    expect(within(tabs).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["บัญชี", "เป้า", "กฎ", "ตรวจยอด"]);
    // 10 ธ.ค. 69: คำอธิบายเรื่องเป้าอยู่ใต้แท็บเป้าเท่านั้น (เดิมขึ้นทุกแท็บ แม้แท็บบัญชีที่ไม่เกี่ยว)
    fireEvent.click(screen.getByRole("tab", { name: /^เป้า/ }));
    // 10 ธ.ค. 69 รอบ 2: บรรทัดเดียว ไม่เกิน ~70 ตัวอักษร (เดิม 2 บรรทัดครึ่ง ตัดบรรทัดกลางวลี)
    expect(screen.getByRole("note").textContent).toMatch(/ดึงจากระบบขาย/);
    expect(screen.getByRole("note").textContent).toMatch(/ค่าที่แก้เองจะแทนเป้าที่ดึงจากระบบขาย/);
    expect(screen.getByRole("note").textContent.length).toBeLessThan(90);
    // ปุ่มบันทึกของหัวหน้าครอบแท็บบัญชี+กฎ — แท็บเป้ามีปุ่มของตัวเอง ห้ามมีปุ่มบันทึกสองปุ่มซ้อนบนจอ
    // ปุ่มบันทึกอยู่ที่เดิม (มุมขวาบน) ทุกแท็บ — แท็บเป้าส่งปุ่มของตัวเองขึ้นไปแทน ไม่ใช่มีสองปุ่ม
    expect(document.querySelectorAll(".acc-header .acc-save")).toHaveLength(1);
    expect(document.querySelectorAll(".acc-save")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "สถานะ Sync" }).getAttribute("href")).toBe("/mkt/ads/sync");
  });

  it("บันทึกแล้วยังเก็บเป้าเดิมไว้ (โหมดข้อมูลจำลองอ่านต่อ) ไม่ลบทิ้ง", () => {
    const onSave = vi.fn();
    const saved = { targets: { b_td: { revenue: 123 } } };
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={saved} onSave={onSave} toast={() => {}} /></MemoryRouter>);
    // ปุ่มบันทึกทำงานเมื่อมีการแก้เท่านั้น (dirty contract 22 ก.ย.) — แก้ค่าหนึ่งช่องก่อน
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    const stale = [...document.querySelectorAll(".acc-rule input")][0];
    fireEvent.change(stale, { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: /^บันทึก/ }));
    expect(onSave.mock.calls[0][0].targets).toEqual({ b_td: { revenue: 123 } });
  });

  it("แท็บกฎ: เหลือเฉพาะช่องที่ระบบใช้จริง (ล่าช้า · ขาดหาย · ผลต่างยอด) · ไม่อ้าง CRM แล้ว", () => {
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    const labels = [...document.querySelectorAll("[aria-labelledby='acc-rules-title'] .acc-rule strong")].map((el) => el.textContent);
    expect(labels).toEqual(["ข้อมูลเริ่มล่าช้า", "ข้อมูลขาดหาย", "ผลต่างยอดที่ยอมรับ"]);
    expect(document.body.textContent).not.toMatch(/CRM/);
    // 10 ธ.ค. 69 รอบ 3: กล่อง "กฎที่ระบบต้องรักษา" เป็นรายการตายตัวที่ไม่มีใครแก้ได้ — ถอดออก
    expect(document.body.textContent).not.toMatch(/กฎที่ระบบต้องรักษา/);
    // หน่วยอยู่ในกล่องช่องกรอก (เดิม "ชม." ล้นออกนอกการ์ด)
    for (const row of document.querySelectorAll(".acc-rule")) expect(row.querySelector(".acc-input-unit input")).toBeTruthy();
  });

  it("กฎคัดครีเอทีฟ: เพิ่มกฎ เลือกตัวชี้วัด ใส่เพดาน แล้วบันทึกลง settings", () => {
    const onSave = vi.fn();
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={onSave} toast={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    expect(screen.getByRole("heading", { name: "กฎคัดครีเอทีฟ" })).toBeTruthy();
    expect(screen.getByText(/ยังไม่มีกฎ/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "เพิ่มกฎ" }));
    fireEvent.change(screen.getByRole("textbox", { name: "ชื่อกฎ 1" }), { target: { value: "ซื้อคุ้ม" } });
    fireEvent.change(screen.getByRole("textbox", { name: "ค่าเกณฑ์ กฎ 1" }), { target: { value: "1,000" } });
    fireEvent.change(screen.getByRole("textbox", { name: "ใช้เงินขั้นต่ำ กฎ 1" }), { target: { value: "500" } });
    // 10 ธ.ค. 69 รอบ 3: กฎเป็นแถวของตาราง หัวคอลัมน์ครั้งเดียว (เดิมป้าย 6 ช่องซ้ำทุกกฎ + ประโยคสรุปซ้ำใต้ทุกกฎ)
    const table = screen.getByRole("table", { name: /กฎคัดครีเอทีฟ/ });
    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent).filter(Boolean))
      .toEqual(["ชื่อกฎ", "แบรนด์", "ตัวชี้วัด", "เงื่อนไข", "ค่าเกณฑ์", "เมื่อใช้เงินแล้ว"]);
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    expect(screen.queryByText(/ต้นทุนต่อการซื้อ \(Meta\) ไม่เกิน ฿1,000.00/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^บันทึก/ }));
    expect(onSave.mock.calls[0][0].creativeRules).toEqual([
      expect.objectContaining({ name: "ซื้อคุ้ม", brandId: "all", metric: "cpa", op: "lte", value: 1000, minSpend: 500 }),
    ]);
  });

  it("กฎคัดครีเอทีฟ: เปลี่ยนตัวชี้วัดแล้วเงื่อนไขเปลี่ยนตามค่าเริ่มของตัวนั้น · ลบกฎได้", () => {
    const saved = { creativeRules: [{ id: "r1", name: "", brandId: "all", metric: "cpa", op: "lte", value: 900, minSpend: 0 }] };
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={saved} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    fireEvent.click(screen.getByRole("button", { name: "ตัวชี้วัด กฎ 1" }));
    fireEvent.click(screen.getByRole("option", { name: "ROAS จากการซื้อ (Meta)" }));
    expect(screen.getByRole("button", { name: "เงื่อนไข กฎ 1" }).textContent).toMatch(/อย่างน้อย/);
    fireEvent.click(screen.getByRole("button", { name: "ลบกฎ 1" }));
    expect(screen.getByText(/ยังไม่มีกฎ/)).toBeTruthy();
  });

  it("กฎที่ยังไม่ใส่ค่าเกณฑ์: ช่องขึ้นเตือน · กดบันทึกแล้วแจ้งว่ากฎไหนยังไม่ถูกใช้ (ไม่เงียบ)", () => {
    const toast = vi.fn();
    const saved = { creativeRules: [{ id: "r1", name: "คัด roas", brandId: "all", metric: "roas", op: "gte", value: null, minSpend: 500 }] };
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={saved} onSave={() => {}} toast={toast} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    const input = screen.getByRole("textbox", { name: "ค่าเกณฑ์ กฎ 1" });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("placeholder")).toBe("เช่น 3");
    // dirty contract 22 ก.ย.: ปุ่มเซฟทำงานเมื่อมีการแก้ — แก้ minSpend (กฎยังไม่ใส่ค่าเกณฑ์เหมือนเดิม)
    fireEvent.change(screen.getByRole("textbox", { name: "ใช้เงินขั้นต่ำ กฎ 1" }), { target: { value: "600" } });
    fireEvent.click(screen.getByRole("button", { name: /^บันทึก/ }));
    expect(toast).toHaveBeenCalledWith("บันทึกแล้ว · กฎคัดครีเอทีฟ \"คัด roas\" ยังไม่ใส่ค่าเกณฑ์ จึงยังไม่ถูกใช้กรอง", "bad");
  });

  it("พิมพ์ค่าที่อ่านไม่ออก: บอกทันทีใต้กฎ", () => {
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    fireEvent.click(screen.getByRole("button", { name: "เพิ่มกฎ" }));
    fireEvent.change(screen.getByRole("textbox", { name: "ค่าเกณฑ์ กฎ 1" }), { target: { value: "สามพัน" } });
    expect(screen.getByText("ใส่เป็นตัวเลข เช่น 500")).toBeTruthy();   // ข้อความเดียวกับแท็บเป้า · อยู่ใต้ช่องที่ผิด
  });
});


/* ตรวจหน้าตั้งค่า 22 ก.ย. (อาร์ตขอ "ครบๆจบๆ" เรื่องปุ่มเซฟ) — dirty contract:
   ปุ่มเดียวครอบแท็บ บัญชี+กฎ · สะอาด = "บันทึกแล้ว" กดไม่ได้ · แก้ค้าง = จุดบนแท็บ + เตือนก่อนออก */
describe("ปุ่มบันทึกรู้จักการแก้ค้าง (dirty)", () => {
  const show = (over = {}) => render(<MemoryRouter><AdsControlCenter brands={brands}
    saved={{ updatedAt: "2026-09-22T10:00:00Z", ...over }} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
  it("ยังไม่แก้ = ปุ่มเขียนว่า บันทึกแล้ว และกดไม่ได้ · แสดงเวลาบันทึกล่าสุด", () => {
    show();
    const btn = screen.getByRole("button", { name: /บันทึกแล้ว/ });
    expect(btn.disabled).toBe(true);
    expect(screen.getByText(/บันทึกล่าสุด/).textContent).toMatch(/2569|2026/);
  });
  it("แก้กฎ = ปุ่มกลับมาเป็น บันทึก กดได้ + แท็บกฎมีจุดแก้ค้าง · แท็บบัญชีไม่มี", () => {
    show();
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    fireEvent.change([...document.querySelectorAll(".acc-rule input")][0], { target: { value: "9" } });
    const btn = screen.getByRole("button", { name: /^บันทึก$/ });
    expect(btn.disabled).toBe(false);
    expect(screen.getByRole("tab", { name: /^กฎ/ }).querySelector(".acc-dot")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /^บัญชี/ }).querySelector(".acc-dot")).toBeNull();
  });
  it("แก้ค้างแล้วกดกลับ Overview = ถามยืนยันก่อน · ตอบไม่ = ไม่ไป", () => {
    show();
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    fireEvent.change([...document.querySelectorAll(".acc-rule input")][0], { target: { value: "9" } });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("link", { name: /ภาพรวมโฆษณา/ }));
    expect(confirm).toHaveBeenCalledOnce();
    confirm.mockRestore();
  });
  /* หน้า Optimize แอด (11 ธ.ค.): เกณฑ์เพิ่ม/ลด/ปิดงบ ปรับได้ที่เดียวกับกฎอื่น · เก็บใน settings blob เดียวกัน */
  it("แท็บกฎมีช่องเกณฑ์ Optimize 7 ช่อง หน่วยอยู่ในกล่อง · % แสดงเป็นเลขเต็ม", () => {
    show();
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    const box = document.querySelector("[aria-labelledby='acc-opt-title']");
    expect(box.querySelector("h2").textContent).toBe("เกณฑ์ Optimize");
    const rows = box.querySelectorAll(".acc-rule");
    expect(rows).toHaveLength(7);
    for (const row of rows) expect(row.querySelector(".acc-input-unit input")).toBeTruthy();
    expect(screen.getByLabelText(/เพิ่มงบครั้งละ/).value).toBe("20");
  });
  it("บันทึกแล้ว blob มี optimizeRules (ค่าผ่านตัวคุมขอบ · % เก็บเป็นสัดส่วน)", () => {
    const onSave = vi.fn();
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={onSave} toast={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    fireEvent.change(screen.getByLabelText(/เพิ่มงบครั้งละ/), { target: { value: "15" } });
    fireEvent.change(screen.getByLabelText(/ปิดเมื่อแพงกว่าเฉลี่ย/), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: /^บันทึก/ }));
    expect(onSave.mock.calls[0][0].optimizeRules).toMatchObject({ increaseStep: 0.15, pauseAbove: 3, decreaseAbove: 1.5 });
  });
  it("ไม่ใช่หัวหน้าทีม: ช่องเกณฑ์ Optimize แก้ไม่ได้", () => {
    auth.user = { role: "staff" };
    show();
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    for (const input of document.querySelectorAll("[aria-labelledby='acc-opt-title'] input")) expect(input.disabled).toBe(true);
  });
  it("ไม่ใช่หัวหน้าทีม: ช่องกฎถูกปิดจริง ไม่ใช่แก้ได้แต่เซฟไม่ได้", () => {
    auth.user = { role: "staff" };
    show();
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    for (const input of document.querySelectorAll(".acc-rule input")) expect(input.disabled).toBe(true);
  });
});

/* ตรวจรอบ 28 ก.ย.: หน้าตั้งค่าขึ้น "ข้อมูลขาด" (คิดจากค่าที่บันทึกไว้ 21 ก.ย.) แต่หน้าสถานะ Sync ขึ้น "ข้อมูลใช้ได้"
   → ข้อมูลจริง: ป้ายหัวหน้าอ่านจากแหล่งเดียวกับแถบสถานะข้อมูล และกดไปหน้าสถานะ Sync ได้ */
describe("ป้ายสถานะข้อมูลบนหัวหน้าตั้งค่า", () => {
  const y = new Date(); y.setDate(y.getDate() - 1);
  const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;   // วันที่ท้องถิ่น (UTC ช่วงดึกได้วันก่อนหน้า)
  const stale = { sources: { meta: {} }, sync: { meta: [{ lastSuccessAt: "2026-09-21T05:00:00Z", status: "healthy" }] } };
  const live = (to) => ({ source: "meta_pilot", pilot: { status: "ready", summary: { accounts: 4, to } }, sales: [], salesGoals: [] });
  it("ข้อมูลจริงสด = ข้อมูลปกติ ไม่ใช่ข้อมูลขาด · ป้ายเป็นลิงก์ไปสถานะ Sync", () => {
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={stale} ads={live(yesterday)} onSave={() => {}} /></MemoryRouter>);
    const pill = document.querySelector(".acc-health-pill");
    expect(pill.textContent).not.toMatch(/ข้อมูลขาด/);
    expect(pill.closest("a").getAttribute("href")).toBe("/mkt/ads/sync");
    expect(pill.textContent).toBe("ข้อมูลใช้ได้");
  });
  it("ค่าแอดค้างหลายวัน = บอกว่ายังไม่สด", () => {
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={stale} ads={live("2026-01-01")} onSave={() => {}} /></MemoryRouter>);
    expect(document.querySelector(".acc-health-pill").textContent).toBe("ค่าแอดยังไม่สด");
  });
});

/* ตรวจรอบ 28 ก.ย.: หน้าตั้งค่ามีศัพท์ระบบ/อังกฤษ และช่องติ๊ก "เตรียมดึง" อ่านเหมือนสถานะ (ข้อมูลดึงทุกวันอยู่แล้ว) */
it("คำในแท็บบัญชีเป็นภาษาคนใช้: ช่องติ๊ก = ดึงข้อมูลบัญชีนี้ · ไม่มี OAuth/Mapping/Spend", () => {
  const saved = { mappings: { b_td: { accountId: "123", enabled: true, timezone: "Asia/Bangkok", currency: "THB" } } };
  render(<MemoryRouter><AdsControlCenter brands={brands} saved={saved} onSave={() => {}} /></MemoryRouter>);
  const text = document.body.textContent;
  expect(screen.getByRole("checkbox", { name: "ดึงข้อมูล TEAMDEE" })).toBeTruthy();
  expect(text).not.toMatch(/เตรียมดึง|OAuth|Mapping|Spend ·/);
  expect(text).toContain("ค่าแอด · การแสดงผล · คนทัก");
});

/* 8 ต.ค. 69: เปิดเชื่อม Google Ads จริง — เดิมกล่อง OAuth ล็อกไว้ที่ Meta ตัวเดียว
   ช่องทางอื่นขึ้นว่า "ยังไม่เปิดเชื่อมต่อแพลตฟอร์มนี้" ซึ่งไม่จริงแล้วสำหรับ Google */
describe("AdsControlCenter — เชื่อมหลายช่องทาง", () => {
  const open = () => render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} toast={() => {}} /></MemoryRouter>);

  it("เลือก Google Ads แล้วมีปุ่มเชื่อมบัญชี ไม่ใช่ข้อความว่ายังไม่เปิด", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Google Ads/ }));
    expect(await screen.findByRole("button", { name: /เชื่อมบัญชี/ })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/ยังไม่เปิดเชื่อมต่อแพลตฟอร์มนี้/);
  });

  it("ข้อความไม่พูดว่า Meta ตอนเลือก Google", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Google Ads/ }));
    await screen.findByRole("button", { name: /เชื่อมบัญชี/ });
    expect(document.querySelector(".acc-oauth").textContent).toContain("Google Ads");
    expect(document.querySelector(".acc-oauth").textContent).not.toContain("Meta");
  });

  /* 10 ธ.ค. 69 (spec chatgpt-ads-api): ChatGPT Ads เชื่อมด้วย API key ได้แล้ว — เดิมเคสนี้ล็อกว่า "ไม่มีปุ่มเชื่อม เพราะไม่มี API" */
  it("ChatGPT Ads: ปุ่มเชื่อมเปิดกล่องวาง API key (ไม่ไปหน้า OAuth) · บอกว่าดึงอะไร", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    expect(document.body.textContent).toContain("ค่าแอด · การแสดงผล · คลิก · ผลลัพธ์ pixel");
    expect(document.body.textContent).not.toMatch(/ยังไม่เปิดเชื่อมต่อแพลตฟอร์มนี้|นำเข้าจากไฟล์/);
    fireEvent.click(await screen.findByRole("button", { name: "เชื่อมด้วย API key" }));
    expect(screen.getByRole("dialog", { name: "เชื่อม ChatGPT Ads ด้วย API key" })).toBeTruthy();
    await act(async () => {});
    expect(oauthCalls.some((call) => String(call).startsWith("start:"))).toBe(false);
  });

  it("ChatGPT Ads: เชื่อม key สำเร็จ → connectKey(\"openai\", key) → ใช้บัญชีนี้ = ปิดกล่องแล้วโหลดสถานะใหม่", async () => {
    keyImpl.fn = async () => ({ account: { id: "adacct_1", name: "TD ChatGPT", currency: "THB", timezone: "Asia/Bangkok" } });
    open();
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    fireEvent.click(await screen.findByRole("button", { name: "เชื่อมด้วย API key" }));
    fireEvent.change(screen.getByLabelText("API key"), { target: { value: "KEY-SECRET-1" } });
    fireEvent.click(screen.getByRole("button", { name: "ตรวจและเชื่อม" }));
    fireEvent.click(await screen.findByRole("button", { name: "ใช้บัญชีนี้" }));
    expect(keyCalls).toEqual([["openai", "KEY-SECRET-1"]]);
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => {});
    expect(oauthCalls.filter((p) => p === "openai").length).toBeGreaterThanOrEqual(2);   // เปิดการ์ด + หลังเชื่อม
    expect(document.body.innerHTML).not.toContain("KEY-SECRET");
  });

  it("ChatGPT Ads: ผลลัพธ์ที่ใช้วัด = เหตุการณ์ pixel ภาษาคน · Attribution อ่านอย่างเดียว คลิก 30 วัน + เห็น 1 วัน", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    await screen.findByRole("button", { name: "เชื่อมด้วย API key" });
    const summary = document.querySelector(".acc-source-options summary").textContent;
    expect(summary).toContain("คลิก 30 วัน + เห็น 1 วัน");
    expect(summary).toContain("Lead (pixel)");
    expect(screen.queryByRole("button", { name: "Attribution" })).toBeNull();
    expect(document.querySelector(".acc-source-config").textContent).toContain("คลิก 30 วัน + เห็น 1 วัน");
    fireEvent.click(screen.getByRole("button", { name: "ผลลัพธ์ที่ใช้วัด" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Lead (pixel)", "กด LINE", "กดโทร", "Conversions"]);
  });

  it("ChatGPT Ads: ตัดการเชื่อม = บอกว่าลบ key ที่เก็บไว้ · เรียก disconnectOAuth(id, false)", async () => {
    oauthImpl.fn = (provider) => Promise.resolve(provider === "openai"
      ? { authorizations: [{ id: "k1", status: "connected" }], accounts: [{ external_account_id: "adacct_1", account_name: "TD ChatGPT", authorization_id: "k1" }], teamAccounts: [], isLead: true }
      : oauthState);
    open();
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    fireEvent.click(await screen.findByRole("button", { name: "ตัดการเชื่อม TD ChatGPT" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-label")).toContain("TD ChatGPT");   // I4: หัวกล่องยืนยันบอกว่าบัญชีไหน
    expect(dialog.textContent).toContain("ระบบจะลบ key ที่เก็บไว้และหยุดดึงค่าแอดของบัญชีนี้ · ถ้าไม่ใช้ key นี้แล้วให้ลบใน Ads Manager ด้วย");
    fireEvent.click(within(dialog).getByRole("button", { name: "ตัดการเชื่อม ChatGPT Ads" }));
    await act(async () => {});
    expect(disconnectCalls).toEqual([["k1", false]]);
  });
});

/* 8 ต.ค. เย็น: เชื่อม Google แล้วระบบรู้จักบัญชีทั้งหมดอยู่แล้ว แต่ช่อง Customer ID
   ยังให้พิมพ์เอง เพราะรายการบัญชีเปิดไว้ให้ Meta อย่างเดียว — พิมพ์ผิดแล้วหาสาเหตุยาก */
describe("AdsControlCenter — เลือกบัญชีจากที่เชื่อมแล้ว", () => {
  const withAccounts = [{ external_account_id: "1234567890", account_name: "TEAMDEE - Search", authorization_id: "a1" }];
  it("Google: ช่องรหัสบัญชีผูกกับรายการบัญชีที่ค้นเจอ ไม่ต้องพิมพ์เอง", async () => {
    oauthState.accounts = withAccounts; oauthState.teamAccounts = withAccounts;
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /Google Ads/ }));
    fireEvent.click(await screen.findByRole("button", { name: "บัญชีโฆษณา TEAMDEE" }));
    expect(screen.getByRole("option", { name: /TEAMDEE - Search/ }).textContent).toContain("1234567890");
  });
});

/* 9 ต.ค. 69 (เกิดบนหน้าจริง): การ์ด Google ขึ้น "เชื่อมแล้ว · เข้าถึง 8 บัญชี" ทั้งที่ไม่เคยเชื่อม Google
   8 บัญชีนั้นเป็นของ Meta — คำตอบของ Meta ที่ขอไว้ตอนเปิดหน้ากลับมาช้ากว่าคำตอบของ Google แล้วเขียนทับ
   อันตรายกว่าแค่โชว์ผิด: ปุ่ม "ยกเลิก" ใต้การ์ด Google จะไปยกเลิกการเชื่อม Meta */
describe("AdsControlCenter — คำตอบเก่าต้องไม่ทับสถานะของช่องทางที่เลือกอยู่", () => {
  it("คำตอบของ Meta ที่มาช้า ไม่ทำให้การ์ด Google ขึ้นว่าเชื่อมแล้ว", async () => {
    let releaseMeta;
    const metaConnected = { authorizations: [{ id: "m1", status: "connected" }], accounts: Array.from({ length: 8 }, (_, i) => ({ external_account_id: `act_${i}`, authorization_id: "m1" })), teamAccounts: [], isLead: true };
    oauthImpl.fn = (provider) => provider === "meta"
      ? new Promise((resolve) => { releaseMeta = () => resolve(metaConnected); })
      : Promise.resolve({ authorizations: [], accounts: [], teamAccounts: [], isLead: true });
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /Google Ads/ }));
    await screen.findByRole("button", { name: /เชื่อมบัญชี/ });      // Google ตอบแล้ว: ยังไม่เชื่อม
    await act(async () => { releaseMeta(); });                        // คำตอบของ Meta ตามมาทีหลัง
    expect(screen.queryByRole("button", { name: /ตัดการเชื่อม/ })).toBeNull();
    expect(document.querySelector(".acc-oauth").textContent).not.toMatch(/เข้าถึง 8 บัญชี/);
    expect(screen.getByRole("button", { name: /เชื่อมบัญชี/ })).toBeTruthy();
  });
});


/* รื้อหน้าตั้งค่า 10 ธ.ค. 69 — ไม่มีป้ายตัวเล็กเหนือหัวข้อ · คำอธิบายใต้แท็บเปลี่ยนตามแท็บ
   รายการช่องทางแบ่ง "เชื่อมได้แล้ว" / "ลำดับถัดไป" · แถวจับคู่บอกชื่อบัญชีที่ระบบรู้จัก · สถานะข้อมูลเป็นรายการ */
describe("หน้าตั้งค่าโฉมใหม่ (10 ธ.ค. 69)", () => {
  const open = (saved = {}) => render(<MemoryRouter><AdsControlCenter brands={brands} saved={saved} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
  it("ทุกแท็บไม่มีป้ายตัวเล็กเหนือหัวข้อ (BEFORE GO-LIVE / ALERT RULES …)", async () => {
    open();
    for (const name of [/^บัญชี/, /^กฎ/, /^ตรวจยอด/]) {
      fireEvent.click(screen.getByRole("tab", { name }));
      expect(document.querySelector(".acc-kicker")).toBeNull();
      expect(document.body.textContent).not.toMatch(/ALERT RULES|CREATIVE RULES|DATA HEALTH|BEFORE GO-LIVE/);
    }
  });
  it("คำอธิบายใต้แท็บเปลี่ยนตามแท็บ · แท็บบัญชีไม่พูดเรื่องเป้า", () => {
    open();
    expect(screen.getByRole("note").textContent).toMatch(/ผูกบัญชีกับแบรนด์/);
    expect(screen.getByRole("note").textContent).not.toMatch(/เป้า/);
    fireEvent.click(screen.getByRole("tab", { name: /^ตรวจยอด/ }));
    expect(screen.getByRole("note").textContent).toMatch(/ตรงกับยอดในแพลตฟอร์ม/);
  });
  it("ช่องทางแบ่งกลุ่ม เชื่อมได้แล้ว / ลำดับถัดไป · ช่องที่เลือกอยู่บอกด้วย aria-pressed", () => {
    open();
    const ready = screen.getByRole("group", { name: "เชื่อมได้แล้ว" });
    const next = screen.getByRole("group", { name: "ลำดับถัดไป" });
    expect(ready.textContent).toMatch(/Meta Ads.*Google Ads.*ChatGPT Ads/);   // 10 ธ.ค. 69: ChatGPT Ads เชื่อมด้วย API key ได้แล้ว
    expect(next.textContent).toMatch(/TikTok Ads.*Shopee Ads/);
    expect(next.textContent).not.toMatch(/ChatGPT Ads/);
    expect(screen.getByRole("button", { name: /Meta Ads/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Google Ads/ }));
    expect(screen.getByRole("button", { name: /Google Ads/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Meta Ads/ }).getAttribute("aria-pressed")).toBe("false");
  });
  it("แถวจับคู่: บอกชื่อบัญชี + เงิน·เวลาจาก Meta เป็นข้อความ ไม่มี dropdown ซ้ำทุกแถว", async () => {
    oauthState.authorizations = [{ id: "m1", status: "connected" }];
    oauthState.accounts = [{ external_account_id: "act_1", account_name: "TEAMDEE Main", authorization_id: "m1", currency: "THB", timezone: "Asia/Bangkok" }];
    oauthState.teamAccounts = oauthState.accounts;
    open({ mappings: { meta: { b_td: { accountId: "act_1", enabled: true, currency: "THB", timezone: "Asia/Bangkok" } } } });
    const row = await screen.findByRole("row", { name: /TEAMDEE/ });
    await within(row).findByText("TEAMDEE Main");
    expect(row.textContent).toContain("THB · Asia/Bangkok");
    expect(within(row).queryByRole("button", { name: /Timezone|Currency/ })).toBeNull();
    expect(row.textContent).not.toMatch(/เชื่อม Meta Ads แล้ว|ตั้งค่าครบ/);
    expect(within(row).getByRole("checkbox", { name: "ดึงข้อมูล TEAMDEE" }).checked).toBe(true);
  });
  it("แท็บตรวจยอด: ช่องทางที่ยังไม่เชื่อมรวมเป็นบรรทัดเดียว ไม่ซ้ำ \"ข้อมูลจำลอง\" ทีละแถว", () => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: /^ตรวจยอด/ }));
    expect(screen.queryByRole("list", { name: "สถานะข้อมูลแต่ละช่องทาง" })).toBeNull();   // ไม่มีช่องทางที่เชื่อมจริง
    const mock = screen.getByText(/ยังไม่เชื่อม/);
    expect(mock.textContent).toMatch(/Meta Ads.*Google Ads.*ChatGPT Ads/);
    expect(document.body.textContent.match(/ยังไม่ได้เชื่อมบัญชีจริง/g)).toBeNull();
  });
});

/* 10 ธ.ค. 69 (อาร์ตเห็นบนหน้าจริง) — สองบั๊กเก่า
   1) ระหว่างโหลดตัวเลขจริง ป้ายตกไปอ่านค่าที่บันทึกไว้นานแล้ว → ขึ้น "ข้อมูลขาด" สีแดงแวบหนึ่งก่อนเป็น "ข้อมูลใช้ได้"
   2) ช่องกฎแสดงค่าหลังยกขั้นต่ำ (26) แต่ค่าที่เก็บไว้ต่ำกว่านั้น → พิมพ์ 26 กลับ หน้ายังว่ามีการแก้ค้าง */
describe("บั๊กเก่าหน้าตั้งค่า (10 ธ.ค. 69)", () => {
  const stale = { sources: { meta: {} }, sync: { meta: [{ lastSuccessAt: "2026-09-21T05:00:00Z", status: "healthy" }] } };
  it("กำลังโหลดตัวเลขจริง = ป้ายบอกว่ากำลังตรวจ ไม่ใช่ ข้อมูลขาด", () => {
    for (const status of ["idle", "loading"]) {
      render(<MemoryRouter><AdsControlCenter brands={brands} saved={stale} ads={{ source: "meta_pilot", pilot: { status } }} onSave={() => {}} /></MemoryRouter>);
      const pill = document.querySelector(".acc-health-pill");
      expect(pill.textContent).toBe("กำลังตรวจข้อมูล…");
      expect(pill.className).not.toMatch(/missing|error/);
      cleanup();
    }
  });
  it("โหลดตัวเลขจริงไม่สำเร็จ = บอกว่าตรวจไม่ได้ ไม่เดาจากค่าที่บันทึกไว้", () => {
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={stale} ads={{ source: "meta_pilot", pilot: { status: "error" } }} onSave={() => {}} /></MemoryRouter>);
    expect(document.querySelector(".acc-health-pill").textContent).toBe("ตรวจสถานะไม่ได้");
  });
  it("ค่าที่บันทึกต่ำกว่าขั้นต่ำ: เปิดหน้าแล้วไม่ถือว่าแก้ค้าง · พิมพ์ค่าเดิมที่เห็นกลับ ก็ยังไม่ค้าง", () => {
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{ updatedAt: "2026-09-22T10:00:00Z", rules: { staleHours: 6, missingDataHours: 12 } }} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    const input = [...document.querySelectorAll(".acc-rule input")][0];
    expect(input.value).toBe("26");
    fireEvent.change(input, { target: { value: "30" } });
    expect(screen.getByRole("button", { name: /^บันทึก$/ }).disabled).toBe(false);
    fireEvent.change(input, { target: { value: "26" } });
    expect(screen.getByRole("button", { name: /บันทึกแล้ว/ }).disabled).toBe(true);
  });
});


/* รื้อแท็บบัญชีรอบ 2 (10 ธ.ค. 69 · อาร์ต: "ไม่เอา ui/ux slop") — ตารางจริง · เลือกบัญชีจากที่เชื่อมแล้ว
   เงิน/เวลาเอาจาก Meta (เดิมให้เลือกเองทุกแถว เลือก THB ทั้งที่บัญชีจ่ายเป็น USD ได้ = ตัวเลขผิด)
   ปัญหาบอกในแถวนั้น · ปกติไม่ต้องมีป้าย · ตัดการเชื่อมต้องยืนยันก่อน */
describe("แท็บบัญชีรอบ 2 (10 ธ.ค. 69)", () => {
  const two = [{ id: "b_td", name: "TEAMDEE" }, { id: "b_jk", name: "JK Design" }];
  const accounts = [
    { external_account_id: "act_1", account_name: "TEAMDEE Main", authorization_id: "m1", currency: "THB", timezone: "Asia/Bangkok" },
    { external_account_id: "act_2", account_name: "Shop US", authorization_id: "m1", currency: "USD", timezone: "America/Los_Angeles" },
    { external_account_id: "act_9", account_name: "Old JD", authorization_id: "m1", currency: "THB", timezone: "Asia/Bangkok", account_status: 2 },
  ];
  const connected = () => { oauthState.authorizations = [{ id: "m1", status: "connected" }]; oauthState.accounts = accounts; oauthState.teamAccounts = accounts; };
  const open = (saved = {}, onSave = () => {}, list = two) => render(<MemoryRouter><AdsControlCenter brands={list} saved={saved} onSave={onSave} toast={() => {}} /></MemoryRouter>);

  it("เป็นตารางจริง: หัวคอลัมน์ + คำบรรยายบอกว่าดึงข้อมูลกี่แบรนด์", async () => {
    connected();
    open({ mappings: { meta: { b_td: { accountId: "act_1", enabled: true, currency: "THB", timezone: "Asia/Bangkok" } } } });
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["แบรนด์", "บัญชีโฆษณา", "เงิน · เวลา", "ดึงข้อมูล"]);
    expect(table.querySelector("caption").textContent).toContain("ดึงข้อมูล 1 จาก 2 แบรนด์");
  });
  it("เลือกบัญชีจากรายการ: เงิน·เวลาตามบัญชีนั้นใน Meta แล้วบันทึกตามนั้น", async () => {
    connected();
    const onSave = vi.fn();
    open({}, onSave);
    fireEvent.click(await screen.findByRole("button", { name: "บัญชีโฆษณา TEAMDEE" }));
    fireEvent.click(screen.getByRole("option", { name: /Shop US/ }));
    const row = screen.getByRole("row", { name: /TEAMDEE/ });
    expect(row.textContent).toContain("USD · America/Los_Angeles");
    fireEvent.click(within(row).getByRole("checkbox", { name: "ดึงข้อมูล TEAMDEE" }));
    fireEvent.click(screen.getByRole("button", { name: /^บันทึก$/ }));
    expect(onSave.mock.calls[0][0].mappings.meta.b_td).toEqual(expect.objectContaining({ accountId: "act_2", currency: "USD", timezone: "America/Los_Angeles", enabled: true }));
  });
  it("ค่าที่บันทึกไว้ไม่ตรงกับ Meta: บอกในแถว + ปุ่มใช้ค่าจาก Meta", async () => {
    connected();
    open({ mappings: { meta: { b_td: { accountId: "act_2", enabled: true, currency: "THB", timezone: "Asia/Bangkok" } } } });
    const row = await screen.findByRole("row", { name: /TEAMDEE/ });
    await within(row).findByText(/Meta ใช้ USD · America\/Los_Angeles/);
    fireEvent.click(within(row).getByRole("button", { name: "ใช้ค่าจาก Meta" }));
    expect(row.textContent).not.toMatch(/Meta ใช้/);
    expect(row.textContent).toContain("USD · America/Los_Angeles");
  });
  it("บัญชีเดียวผูกสองแบรนด์: เตือนทั้งสองแถว", async () => {
    connected();
    open({ mappings: { meta: { b_td: { accountId: "act_1" }, b_jk: { accountId: "act_1" } } } });
    const td = await screen.findByRole("row", { name: /^TEAMDEE/ });
    await within(td).findByText(/ผูกกับ JK Design ด้วย/);
    expect(screen.getByRole("row", { name: /^JK Design/ }).textContent).toMatch(/ผูกกับ TEAMDEE ด้วย/);
  });
  it("รหัสที่ไม่อยู่ในบัญชีที่เชื่อม · บัญชีที่ Meta ปิดใช้งาน: บอกในแถว", async () => {
    connected();
    open({ mappings: { meta: { b_td: { accountId: "act_404" }, b_jk: { accountId: "act_9" } } } });
    const td = await screen.findByRole("row", { name: /TEAMDEE/ });
    await within(td).findByText(/ไม่พบบัญชีนี้ในที่เชื่อมไว้/);
    expect(screen.getByRole("row", { name: /JK Design/ }).textContent).toMatch(/Meta ปิดการใช้งานบัญชีนี้/);
  });
  it("ตัดการเชื่อมต้องยืนยันก่อน · กดยกเลิก = ไม่ตัด", async () => {
    connected();
    open();
    fireEvent.click(await screen.findByRole("button", { name: "ตัดการเชื่อม" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toMatch(/3 บัญชี/);
    fireEvent.click(within(dialog).getByRole("button", { name: "ยกเลิก" }));
    expect(disconnectCalls).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "ตัดการเชื่อม" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "ตัดการเชื่อม Meta Ads" }));
    await act(async () => {});
    expect(disconnectCalls).toEqual([["m1", true]]);
  });
  it("ไม่ใช่หัวหน้าทีม: เห็นบัญชีเป็นข้อความ ไม่มีตัวเลือกบัญชี", async () => {
    auth.user = { role: "staff" };
    connected();
    open({ mappings: { meta: { b_td: { accountId: "act_1", enabled: true } } } });
    const row = await screen.findByRole("row", { name: /TEAMDEE/ });
    await within(row).findByText("TEAMDEE Main");
    expect(screen.queryByRole("button", { name: "บัญชีโฆษณา TEAMDEE" })).toBeNull();
    expect(within(row).getByRole("checkbox", { name: "ดึงข้อมูล TEAMDEE" }).disabled).toBe(true);
  });
  it("รายการช่องทางบอกว่าดึงข้อมูลกี่แบรนด์ · ตัวเลือกการดึงสรุปค่าปัจจุบันให้เห็นโดยไม่ต้องเปิด", () => {
    open({ mappings: { meta: { b_td: { accountId: "act_1", enabled: true } } } });
    expect(screen.getByRole("button", { name: /Meta Ads/ }).textContent).toContain("ดึงข้อมูล 1 แบรนด์");
    expect(screen.getByRole("button", { name: /Google Ads/ }).textContent).toContain("ยังไม่ผูกแบรนด์");
    expect(document.querySelector(".acc-source-options summary").textContent).toMatch(/ย้อนหลัง 90 วัน/);
  });
});

/* รื้อหัวหน้า 10 ธ.ค. 69 รอบ 3 — หัวหน้าแบบเดียวกับหน้าสถานะ Sync / บิล: ชื่อ + สถานะเป็นบรรทัดรอง + ปุ่มขวา
   แท็บเป็น tablist จริง (ลูกศรซ้ายขวาเลื่อนได้) · ปุ่มบันทึกอยู่ที่เดียวทุกแท็บ */
describe("หัวหน้าตั้งค่า (รอบ 3)", () => {
  const open = () => render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
  it("แท็บ: เลือกอยู่ = aria-selected · กดลูกศรขวา = ไปแท็บถัดไปและโฟกัสตาม · แผงผูกกับแท็บ", () => {
    open();
    const first = screen.getByRole("tab", { name: /^บัญชี/ });
    expect(first.getAttribute("aria-selected")).toBe("true");
    expect(first.tabIndex).toBe(0);
    expect(screen.getByRole("tab", { name: /^เป้า/ }).tabIndex).toBe(-1);
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    const goals = screen.getByRole("tab", { name: /^เป้า/ });
    expect(goals.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(goals);
    expect(screen.getByRole("tabpanel", { name: /^เป้า/ })).toBeTruthy();
    fireEvent.keyDown(goals, { key: "End" });
    expect(screen.getByRole("tab", { name: /^ตรวจยอด/ }).getAttribute("aria-selected")).toBe("true");
  });
  it("ไม่มีเส้นคั่นแนวตั้งระหว่างลิงก์กลับกับหัวข้อ · ลิงก์กลับอยู่เหนือหัวข้อ", () => {
    open();
    const back = screen.getByRole("link", { name: /ภาพรวมโฆษณา/ });
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(back.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(back.parentElement).not.toBe(h1.parentElement);
  });
});

/* แท็บตรวจยอด รอบ 3 — ตารางจริง: ตัวเลขสองฝั่งมีหัวคอลัมน์ (เดิม "฿18,180.04 / ฿18,180.04" ไม่รู้ฝั่งไหนของใคร)
   ไม่มีป้ายสถานะรวมซ้ำในกล่อง (หัวหน้าบอกแล้ว) · เกณฑ์เป็นข้อความ ไม่ใช่ป้ายเม็ดยา */
describe("แท็บตรวจยอด (รอบ 3)", () => {
  const recon = (local7, remote7, local30, remote30) => ({ checkedAt: "2026-12-10T00:40:00Z", windows: { "7d": { localSpend: local7, remoteSpend: remote7 }, "30d": { localSpend: local30, remoteSpend: remote30 } } });
  const saved = (row) => ({ rules: { reconciliationTolerance: 1 }, mappings: { meta: { b_td: { enabled: true, accountId: "act_1", currency: "THB", timezone: "Asia/Bangkok", connectionId: "c1", oauthStatus: "connected", ...row } } } });
  const open = (cfg) => { render(<MemoryRouter><AdsControlCenter brands={brands} saved={cfg} onSave={() => {}} toast={() => {}} /></MemoryRouter>); fireEvent.click(screen.getByRole("tab", { name: /^ตรวจยอด/ })); };

  it("หัวคอลัมน์บอกฝั่ง: ในระบบ · แพลตฟอร์ม · ต่าง ของแต่ละช่วง · ตัวเลขอยู่คนละช่อง", () => {
    open(saved({ reconciliation: recon(100, 100, 900, 1000) }));
    const table = screen.getByRole("table", { name: /ตรวจยอด/ });
    const heads = within(table).getAllByRole("columnheader").map((th) => th.textContent);
    expect(heads).toEqual(expect.arrayContaining(["7 วันล่าสุด", "30 วันล่าสุด", "ในระบบ", "แพลตฟอร์ม", "ต่าง", "สถานะ"]));
    const row = within(table).getByRole("row", { name: /^TEAMDEE/ });
    const cells = within(row).getAllByRole("cell").map((td) => td.textContent);
    expect(cells).toEqual(expect.arrayContaining(["฿100.00", "฿900.00", "฿1,000.00", "10.00%"]));
    expect(row.textContent).toMatch(/ยอดไม่ตรง/);
    expect(row.textContent).not.toMatch(/ \/ ฿/);
  });

  it("สรุปบนตาราง: ผ่านกี่บัญชี · เกณฑ์เป็นข้อความ · บอกเวลาตรวจล่าสุด · ไม่มีป้ายสถานะซ้ำในกล่อง", () => {
    open(saved({ reconciliation: recon(100, 100, 1000, 1001) }));
    const table = screen.getByRole("table", { name: /ตรวจยอด/ });
    expect(table.querySelector("caption").textContent).toMatch(/ตรงกันครบ 1 จาก 1 บัญชี/);
    expect(within(table).getByRole("row", { name: /^TEAMDEE/ }).textContent).toMatch(/ใช้ได้/);
    expect(document.body.textContent).toMatch(/ต่างได้ไม่เกิน 1%/);
    expect(document.body.textContent).toMatch(/ตรวจล่าสุด/);
    expect(document.querySelector(".acc-tolerance")).toBeNull();
    expect(document.querySelectorAll(".acc-health-pill")).toHaveLength(1);   // ที่หัวหน้าที่เดียว
  });
});

/* ChatGPT Ads (spec 2026-12-10 หัวข้อ ช.): บันทึกส่ง provider ตัวที่สามไปด้วย (บั๊กเดิม: server เข้าใจเป็น meta ทุกครั้ง)
   แบรนด์ที่มีบัญชีแบบไฟล์อยู่แล้ว → server ตอบ FILE_CONNECTION_EXISTS → ให้อาร์ตเลือกเองว่าจะใช้ key นี้แทนแถวไฟล์ไหม */
describe("AdsControlCenter — บันทึกบัญชี ChatGPT Ads", () => {
  const openaiAccounts = [{ external_account_id: "adacct_1", account_name: "TD ChatGPT", authorization_id: "k1", currency: "THB", timezone: "Asia/Bangkok" }];
  const connectedOpenAi = () => {
    oauthImpl.fn = (provider) => Promise.resolve(provider === "openai"
      ? { authorizations: [{ id: "k1", status: "connected" }], accounts: openaiAccounts, teamAccounts: openaiAccounts, isLead: true }
      : oauthState);
  };
  const saved = { mappings: { openai: { b_td: { accountId: "adacct_1", authorizationId: "k1", enabled: true, currency: "THB", timezone: "Asia/Bangkok" } } } };
  const open = () => render(<MemoryRouter><AdsControlCenter brands={brands} saved={saved} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
  const editAndSave = async () => {
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    fireEvent.change([...document.querySelectorAll(".acc-rule input")][0], { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: /^บันทึก$/ }));
    await act(async () => {});
  };
  const fileConflict = (candidates) => async (rows, source, provider, options) => (provider === "openai" && !options?.replace?.b_td
    ? { connections: [], errors: [{ brandId: "b_td", accountId: "adacct_1", code: "FILE_CONNECTION_EXISTS", candidates }] }
    : { connections: [], errors: [] });

  it("บันทึกแล้ว saveConnections ถูกเรียกด้วยอาร์กิวเมนต์ที่สาม \"openai\"", async () => {
    auth.demo = false;
    connectedOpenAi();
    open();
    await editAndSave();
    const call = saveCalls.find((args) => args[2] === "openai");
    expect(call).toBeTruthy();
    expect(call[0].b_td).toEqual(expect.objectContaining({ accountId: "adacct_1", enabled: true }));
    expect(call[3]).toEqual({ replace: {} });
  });

  it("FILE_CONNECTION_EXISTS: แถวบอกเหตุผล + ปุ่มใช้ key นี้แทน → บันทึกซ้ำพร้อม replace[brandId] = candidate", async () => {
    auth.demo = false;
    connectedOpenAi();
    saveImpl.fn = fileConflict(["conn_file_1"]);
    open();
    await editAndSave();
    fireEvent.click(screen.getByRole("tab", { name: /^บัญชี/ }));
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    const row = await screen.findByRole("row", { name: /TEAMDEE/ });
    expect(within(row).getByRole("alert").textContent).toContain("แบรนด์นี้มีบัญชีแบบไฟล์อยู่แล้ว");
    fireEvent.click(await within(row).findByRole("button", { name: "ใช้ key นี้แทนบัญชีแบบไฟล์เดิม" }));
    await act(async () => {});
    expect(saveCalls.filter((args) => args[2] === "openai").at(-1)[3]).toEqual({ replace: { b_td: "conn_file_1" } });
    await act(async () => {});
    expect(within(screen.getByRole("row", { name: /TEAMDEE/ })).queryByRole("button", { name: "ใช้ key นี้แทนบัญชีแบบไฟล์เดิม" })).toBeNull();
  });

  it("FILE_CONNECTION_EXISTS หลายแถวไฟล์: เลือกแถวที่จะแทนจากรายการก่อน (ไม่เดา)", async () => {
    auth.demo = false;
    connectedOpenAi();
    connectionsImpl.fn = async () => [
      { id: "conn_file_1", provider: "openai", brand_id: "b_td", external_account_id: "adacct_old", account_name: "TD ไฟล์ปี 68", config: { source: "file" } },
      { id: "conn_file_2", provider: "openai", brand_id: "b_td", external_account_id: "adacct_old2", account_name: "TD ไฟล์ปี 69", config: { source: "file" } },
    ];
    saveImpl.fn = fileConflict(["conn_file_1", "conn_file_2"]);
    open();
    await editAndSave();
    fireEvent.click(screen.getByRole("tab", { name: /^บัญชี/ }));
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    const row = await screen.findByRole("row", { name: /TEAMDEE/ });
    fireEvent.click(await within(row).findByRole("button", { name: "บัญชีแบบไฟล์ที่จะแทน TEAMDEE" }));
    fireEvent.click(await screen.findByRole("option", { name: /TD ไฟล์ปี 69/ }));
    fireEvent.click(within(row).getByRole("button", { name: "ใช้ key นี้แทนบัญชีแบบไฟล์เดิม" }));
    await act(async () => {});
    expect(saveCalls.filter((args) => args[2] === "openai").at(-1)[3]).toEqual({ replace: { b_td: "conn_file_2" } });
  });
});

/* รีวิว Task 10 รอบ 1 (task-10-review.md) */
describe("AdsControlCenter — รีวิวรอบ 1", () => {
  const openaiAccounts = [{ external_account_id: "adacct_1", account_name: "TD ChatGPT", authorization_id: "k1", currency: "THB", timezone: "Asia/Bangkok" }];
  const saved = { mappings: { openai: { b_td: { accountId: "adacct_1", authorizationId: "k1", enabled: true, currency: "THB", timezone: "Asia/Bangkok" } } } };
  const editAndSave = async () => {
    fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
    fireEvent.change([...document.querySelectorAll(".acc-rule input")][0], { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: /^บันทึก$/ }));
    await act(async () => {});
  };
  const rateLimited = () => { throw Object.assign(new Error("OPENAI_RATE_LIMIT"), { code: "OPENAI_RATE_LIMIT" }); };

  /* I1: saveConnections โยน (502 ตอนตรวจเหตุการณ์ของ OpenAI · 400 REPLACE_TARGET_INVALID) — เดิมปุ่มค้าง "กำลังผูกบัญชี…" ไม่มี toast */
  it("I1: saveConnections ล้ม = toast ภาษาไทย · ปุ่มบันทึกกลับมาใช้ได้ · ไม่มี unhandled rejection", async () => {
    auth.demo = false;
    const unhandled = [];
    const onUnhandled = (reason) => unhandled.push(reason?.code ?? String(reason));
    process.on("unhandledRejection", onUnhandled);
    oauthImpl.fn = (provider) => Promise.resolve(provider === "openai" ? { authorizations: [{ id: "k1", status: "connected" }], accounts: openaiAccounts, teamAccounts: openaiAccounts, isLead: true } : oauthState);
    saveImpl.fn = rateLimited;
    const toast = vi.fn();
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={saved} onSave={() => {}} toast={toast} /></MemoryRouter>);
    await editAndSave();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    process.off("unhandledRejection", onUnhandled);
    expect(unhandled).toEqual([]);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("OpenAI จำกัดจำนวนคำขอชั่วคราว"), "bad");
    const button = document.querySelector(".acc-save");
    expect(button.textContent.trim()).toBe("ลองบันทึกอีกครั้ง");
    expect(button.textContent).not.toMatch(/กำลังผูกบัญชี/);
    expect(button.disabled).toBe(false);
  });

  it("I1: บันทึกซ้ำเพื่อแทนแถวไฟล์ล้ม = toast แล้วปุ่ม ใช้ key นี้แทน… ยังกดได้อีก", async () => {
    auth.demo = false;
    oauthImpl.fn = (provider) => Promise.resolve(provider === "openai" ? { authorizations: [{ id: "k1", status: "connected" }], accounts: openaiAccounts, teamAccounts: openaiAccounts, isLead: true } : oauthState);
    saveImpl.fn = async (rows, source, provider, options) => {
      if (options?.replace?.b_td) rateLimited();
      return { connections: [], errors: [{ brandId: "b_td", accountId: "adacct_1", code: "FILE_CONNECTION_EXISTS", candidates: ["conn_file_1"] }] };
    };
    const toast = vi.fn();
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={saved} onSave={() => {}} toast={toast} /></MemoryRouter>);
    await editAndSave();
    fireEvent.click(screen.getByRole("tab", { name: /^บัญชี/ }));
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    const replace = await screen.findByRole("button", { name: "ใช้ key นี้แทนบัญชีแบบไฟล์เดิม" });
    fireEvent.click(replace);
    await act(async () => {});
    expect(toast).toHaveBeenLastCalledWith(expect.stringContaining("OpenAI จำกัดจำนวนคำขอชั่วคราว"), "bad");
    const before = saveCalls.length;
    fireEvent.click(screen.getByRole("button", { name: "ใช้ key นี้แทนบัญชีแบบไฟล์เดิม" }));
    await act(async () => {});
    expect(saveCalls.length).toBeGreaterThan(before);
  });

  /* I2: key ถูกเก็บแล้วแต่ปิดกล่องด้วย ✕/Esc — เดิมหน้ายังขึ้น "ยังไม่ได้เชื่อม" เพราะโหลดสถานะเฉพาะตอนกด ใช้บัญชีนี้ */
  it("I2: เชื่อม key สำเร็จแล้วปิดด้วย Escape = โหลดสถานะ openai ใหม่", async () => {
    keyImpl.fn = async () => ({ account: { id: "adacct_1", name: "TD ChatGPT" } });
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    fireEvent.click(await screen.findByRole("button", { name: "เชื่อมด้วย API key" }));
    fireEvent.change(screen.getByLabelText("API key"), { target: { value: "KEY-1" } });
    fireEvent.click(screen.getByRole("button", { name: "ตรวจและเชื่อม" }));
    await screen.findByRole("button", { name: "ใช้บัญชีนี้" });
    fireEvent.keyDown(document, { key: "Escape" });
    await act(async () => {});
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(oauthCalls.filter((p) => p === "openai")).toHaveLength(2);   // เปิดการ์ด + หลัง key ถูกเก็บ (ไม่ต้องกด ใช้บัญชีนี้)
  });

  it("I2: กดปิดระหว่างรอ (ยืนยันทิ้ง) แล้ว server ตอบสำเร็จทีหลัง = ยังโหลดสถานะใหม่", async () => {
    let release;
    keyImpl.fn = () => new Promise((resolve) => { release = () => resolve({ account: { id: "adacct_1", name: "TD ChatGPT" } }); });
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    fireEvent.click(await screen.findByRole("button", { name: "เชื่อมด้วย API key" }));
    fireEvent.change(screen.getByLabelText("API key"), { target: { value: "KEY-1" } });
    fireEvent.click(screen.getByRole("button", { name: "ตรวจและเชื่อม" }));
    fireEvent.click(screen.getByRole("button", { name: "ปิด (Esc)" }));
    fireEvent.click(screen.getByRole("button", { name: "ปิดโดยไม่บันทึก" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const before = oauthCalls.filter((p) => p === "openai").length;
    await act(async () => { release(); });
    expect(oauthCalls.filter((p) => p === "openai").length).toBe(before + 1);
  });

  /* I4: 1 key = 1 บัญชีแอด (spec) — ต้องเพิ่ม key ของแบรนด์ที่สอง/เปลี่ยน key ได้โดยไม่ต้องตัดของเดิม · ตัดทีละบัญชี */
  it("I4: เชื่อม 2 key = เห็นทั้งสองบัญชี · ปุ่มเพิ่มหรือเปลี่ยน key ยังอยู่ · ตัดบัญชีที่สองส่ง id ของบัญชีที่สอง", async () => {
    const two = [
      { external_account_id: "adacct_1", account_name: "TD ChatGPT", authorization_id: "k1" },
      { external_account_id: "adacct_2", account_name: "JD ChatGPT", authorization_id: "k2" },
    ];
    oauthImpl.fn = (provider) => Promise.resolve(provider === "openai"
      ? { authorizations: [{ id: "k1", status: "connected" }, { id: "k2", status: "connected" }], accounts: two, teamAccounts: two, isLead: true }
      : oauthState);
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    const list = await screen.findByRole("list", { name: "บัญชี ChatGPT Ads ที่เชื่อมด้วย key" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([expect.stringContaining("TD ChatGPT"), expect.stringContaining("JD ChatGPT")]);
    expect(items[1].textContent).toContain("adacct_2");
    expect(screen.getByRole("button", { name: "เพิ่มหรือเปลี่ยน key" })).toBeTruthy();
    fireEvent.click(within(items[1]).getByRole("button", { name: "ตัดการเชื่อม JD ChatGPT" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-label")).toContain("JD ChatGPT");
    expect(dialog.textContent).toContain("ระบบจะลบ key ที่เก็บไว้และหยุดดึงค่าแอดของบัญชีนี้ · ถ้าไม่ใช้ key นี้แล้วให้ลบใน Ads Manager ด้วย");
    fireEvent.click(within(dialog).getByRole("button", { name: "ตัดการเชื่อม ChatGPT Ads" }));
    await act(async () => {});
    expect(disconnectCalls).toEqual([["k2", false]]);
  });

  it("I4: Meta ยังเป็นแบบเดิม — เชื่อมแล้วมีปุ่ม ตัดการเชื่อม ปุ่มเดียว ไม่มีรายการ key", async () => {
    oauthState.authorizations = [{ id: "m1", status: "connected" }];
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
    expect(await screen.findByRole("button", { name: "ตัดการเชื่อม" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: /ที่เชื่อมด้วย key/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /เพิ่มหรือเปลี่ยน key|เชื่อมด้วย API key/ })).toBeNull();
  });

  /* M6: รหัสบัญชีของ ChatGPT Ads ขึ้นต้นด้วย adacct_ — placeholder เดิม "000000000" ชวนกรอกผิด */
  it("M6: ช่องพิมพ์รหัสบัญชี ChatGPT Ads มี placeholder adacct_…", async () => {
    render(<MemoryRouter><AdsControlCenter brands={brands} saved={{}} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    await screen.findByRole("button", { name: "เชื่อมด้วย API key" });
    expect(screen.getByRole("textbox", { name: "รหัสบัญชี TEAMDEE" }).getAttribute("placeholder")).toBe("adacct_…");
  });
});

it("รอคำตอบเซิร์ฟเวอร์ เก็บแบบร่างเมื่อ 500 แล้วลองใหม่โดยไม่ผูกบัญชีซ้ำ", async () => {
  auth.demo = false;
  let rejectFirst;
  const save = vi.fn().mockImplementationOnce(() => new Promise((_, reject) => { rejectFirst = reject; })).mockResolvedValueOnce({});
  const toast = vi.fn();
  const saved = { mappings: { meta: { b_td: { enabled: true, accountId: "act_1", connectionId: "linked" } } } };
  render(<MemoryRouter><AdsControlCenter brands={brands} saved={saved} onSave={save} toast={toast} /></MemoryRouter>);
  fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
  const field = document.querySelector(".acc-rule input");
  fireEvent.change(field, { target: { value: "33" } });
  fireEvent.click(screen.getByRole("button", { name: /^บันทึก$/ }));
  expect(document.querySelector(".acc-save").disabled).toBe(true);
  expect(toast).not.toHaveBeenCalled();
  await act(async () => rejectFirst(new Error("HTTP 500")));
  expect(screen.getByRole("alert").textContent).toContain("ไม่สำเร็จ");
  expect(field.value).toBe("33");
  expect(toast.mock.calls.some(([, kind]) => kind === "ok")).toBe(false);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "ลองบันทึกอีกครั้ง" })));
  expect(save).toHaveBeenCalledTimes(2);
  expect(toast).toHaveBeenLastCalledWith("บันทึกการตั้งค่าค่าแอดแล้ว", "ok");
  expect(saveCalls).toEqual([]);
});

it("โหมดเดโมบันทึกในหน่วยความจำและไม่ส่งคำขอผูกบัญชี", async () => {
  const saved = { mappings: { openai: { b_td: { enabled: true, accountId: "demo" } } } };
  render(<MemoryRouter><AdsControlCenter brands={brands} saved={saved} onSave={() => {}} toast={() => {}} /></MemoryRouter>);
  fireEvent.click(screen.getByRole("tab", { name: /^กฎ/ }));
  fireEvent.change(document.querySelector(".acc-rule input"), { target: { value: "33" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /^บันทึก$/ })));
  expect(saveCalls).toEqual([]);
});
