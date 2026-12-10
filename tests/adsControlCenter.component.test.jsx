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
vi.mock("../src/foundation/data/apiClient.js", () => ({
  apiClient: {
    ads: {
      oauthStatus: (provider) => (oauthImpl.fn ? oauthImpl.fn(provider) : Promise.resolve(oauthState)),
      startOAuth: async () => "https://example.test/authorize",
      disconnectOAuth: async (...args) => { disconnectCalls.push(args); return { disconnected: true }; },
      saveConnections: async () => ({ connections: [], errors: [] }),
      connections: async () => [],
      reconciliations: async () => [],
      salesGoals: async () => [],
      goalOverrides: async () => [],
    },
  },
}));
const { AdsControlCenter } = await import("../src/modules/marketing/ads/AdsControlCenter.jsx");

afterEach(() => {
  cleanup(); auth.user = { role: "team_lead" }; oauthImpl.fn = null; disconnectCalls.length = 0;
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
    expect(screen.getByRole("note").textContent).toMatch(/ใช้แทนค่าที่ดึงมา/);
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
    const labels = [...document.querySelectorAll(".acc-rule strong")].map((el) => el.textContent);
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

  it("ChatGPT Ads ยังไม่มีปุ่มเชื่อม เพราะไม่มี API ให้ดึง — ต้องบอกว่าใช้การนำเข้าไฟล์", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /ChatGPT Ads/ }));
    await screen.findByText(/ยังไม่เปิดเชื่อมต่อแพลตฟอร์มนี้/);
    expect(screen.queryByRole("button", { name: /เชื่อมบัญชี/ })).toBeNull();
    expect(document.body.textContent).toMatch(/นำเข้าจากไฟล์/);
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
    expect(screen.getByRole("note").textContent).toMatch(/จับคู่บัญชีโฆษณากับแบรนด์/);
    expect(screen.getByRole("note").textContent).not.toMatch(/เป้า/);
    fireEvent.click(screen.getByRole("tab", { name: /^ตรวจยอด/ }));
    expect(screen.getByRole("note").textContent).toMatch(/ตรงกับยอดในแพลตฟอร์ม/);
  });
  it("ช่องทางแบ่งกลุ่ม เชื่อมได้แล้ว / ลำดับถัดไป · ช่องที่เลือกอยู่บอกด้วย aria-pressed", () => {
    open();
    const ready = screen.getByRole("group", { name: "เชื่อมได้แล้ว" });
    const next = screen.getByRole("group", { name: "ลำดับถัดไป" });
    expect(ready.textContent).toMatch(/Meta Ads.*Google Ads/);
    expect(next.textContent).toMatch(/TikTok Ads.*Shopee Ads.*ChatGPT Ads/);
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
