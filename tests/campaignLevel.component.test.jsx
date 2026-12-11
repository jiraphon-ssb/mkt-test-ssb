// @vitest-environment jsdom
/* Explorer ที่อนุมัติ: กดชื่อ = การตั้งค่าของชั้นนั้น · c/s/a และ Back ยังใช้ได้ */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-09-15T12:00:00"));
const NAME = "JD1 | หว่าน & ทดสอบ / VDO";
const card = (id, group, ad, name, spend, leads, extra = {}) => ({ id, track: "project", status: "measured", archived: true, brand_id: "b_td", campaign: NAME, campaign_id: "c-meta", creative: name, ad_group: group, ad_id: ad,
  source: "meta", ad_platform: "Meta Ads", brief: { channels: ["Meta Ads"] }, metrics: { spend, leads, impressions: 10000, reach: 8000, link_clicks: 60, revenue: null, measured_at: "2026-09-14T12:00:00Z" }, ...extra });
let cards, pilot, metaBudgets;
const reload = vi.fn();
vi.mock("../src/modules/marketing/useMkt.jsx", () => ({ useApp: () => ({ data: { brands: [{ id: "b_td", name: "TEAMDEE" }], settings: {} }, inBrandScope: () => true, brandFilter: "all" }) }));
vi.mock("../src/modules/marketing/ads/useAdsData.js", () => ({ useAdsData: () => ({ cards, source: "meta_pilot", metaBudgets, pilot, reload }) }));
vi.mock("../src/modules/marketing/ads/AdsSourceControl.jsx", () => ({ AdsSourceNotice: () => null }));
vi.mock("../src/modules/marketing/creatives/CreativeMedia.jsx", () => ({ CreativeMedia: () => <div>ภาพแอด</div> }));
const { CampaignsView } = await import("../src/modules/marketing/campaigns/CampaignsView.jsx");
beforeEach(() => { cards = [card("a1", "หว่าน 30-55", "111", "วิดีโอ", 4000, 40), card("a2", "หว่าน 30-55", "222", "ภาพนิ่ง", 2000, 5, { creative_data: { provider: "meta", media: [], adId: "222", format: "image", copy: { primaryText: "ข้อความจริงของแอด", callToAction: "MESSAGE_PAGE" }, destinationUrl: "https://example.com/product" } }), card("a3", "RETARGET", "333", "คารูเซล", 1500, 15), card("z", "", "z", "ไม่ระบุ", 500, 1, { campaign: "แคมเปญไม่มีชุด" })]; pilot = { status: "ready" }; metaBudgets = []; window.scrollTo = vi.fn(); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); sessionStorage.clear(); localStorage.clear(); vi.clearAllMocks(); });
function Probe() { const loc = useLocation(); const nav = useNavigate(); return <><output data-testid="url">{loc.search}</output><button onClick={() => nav(-1)}>ย้อนเบราว์เซอร์</button></>; }
const view = (q = "?period=7d") => render(<MemoryRouter initialEntries={[`/mkt/campaigns${q}`]}><CampaignsView /><Probe /></MemoryRouter>);
const param = k => new URLSearchParams(screen.getByTestId("url").textContent).get(k);
const pick = (word, name) => fireEvent.click(screen.getByRole("button", { name: `ดูการตั้งค่า${word} ${name}`, exact: true }));
const inspector = () => within(screen.getByRole("region", { name: "รายละเอียดรายการ" }));
const title = () => inspector().getByRole("heading", { level: 2 }).textContent;

describe("กดดูการตั้งค่าทุกชั้น", () => {
  it("กดชื่อตารางเปิดป๊อปอัปตั้งค่า · เปิดชุดและแอดได้ตรงๆ", () => {
    view(); pick("แคมเปญ", NAME);
    expect(title()).toBe(NAME);
    expect(screen.getByRole("tab", { name: "การตั้งค่า" }).getAttribute("aria-selected")).toBe("true");
    pick("ชุดโฆษณา", "หว่าน 30-55");
    expect(title()).toBe("หว่าน 30-55");
    expect(param("s")).toBe("หว่าน 30-55");
    expect(screen.getByRole("region", { name: "กลุ่มเป้าหมาย" }).textContent).toContain("ยังไม่ได้ดึงจาก Meta");
    pick("แอด", "ภาพนิ่ง");
    expect(title()).toBe("ภาพนิ่ง");
    expect(param("a")).toBe("222");
    expect(screen.getByText("ข้อความจริงของแอด")).toBeTruthy();
    expect(screen.getByRole("link", { name: "https://example.com/product" }).href).toBe("https://example.com/product");
  });
  it("ลิงก์ตรงถึงแอดและชื่อที่มีอักขระพิเศษเปิดได้", () => {
    view(`?period=7d&c=${encodeURIComponent(`b_td|Meta Ads|${NAME}`)}&s=${encodeURIComponent("หว่าน 30-55")}&a=222`);
    expect(title()).toBe("ภาพนิ่ง");
    expect(screen.getByText("ข้อความจริงของแอด")).toBeTruthy();
  });
  it("ลิงก์เก่า open แปลงเป็น c และเปิดการตั้งค่า", () => {
    view(`?period=7d&open=${encodeURIComponent(NAME)}`);
    expect(title()).toBe(NAME);
    expect(param("open")).toBeNull();
    expect(param("c")).toContain(NAME);
  });
  it("ลิงก์รายการ fc/fs กรองตารางโดยไม่เปิดป๊อปอัป", () => {
    view(`?period=7d&tab=ad&fc=${encodeURIComponent(`b_td|Meta Ads|${NAME}`)}&fs=RETARGET`);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(param("tab")).toBe("ad");
    expect(screen.getByRole("button", { name: "ดูการตั้งค่าแอด คารูเซล" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ดูการตั้งค่าแอด ภาพนิ่ง" })).toBeNull();
  });
  it("ปุ่ม Back ย้อนทีละรายการ · กลับรายการบนมือถือคงข้อมูล", () => {
    view(); pick("แคมเปญ", NAME); pick("ชุดโฆษณา", "RETARGET");
    fireEvent.click(screen.getByRole("button", { name: "ย้อนเบราว์เซอร์" }));
    expect(title()).toBe(NAME);
    fireEvent.click(screen.getByText("เลือกรายการอื่น"));
    expect(param("c")).toContain(NAME);
    expect(screen.getByRole("navigation", { name: "แคมเปญ ชุดโฆษณา และแอด" })).toBeTruthy();
  });
  it("ไม่มีชุดก็เปิดแอดใต้แคมเปญได้", () => {
    view(); pick("แคมเปญ", "แคมเปญไม่มีชุด"); pick("แอด", "ไม่ระบุ");
    expect(title()).toBe("ไม่ระบุ");
    expect(param("s")).toBeNull();
  });
  it("ค้นรหัสแอดได้พร้อมต้นทาง และล้างคำค้นได้", () => {
    view(); pick("แคมเปญ", NAME);
    fireEvent.change(screen.getByRole("searchbox", { name: "ค้นหาแคมเปญ ชุด หรือแอด" }), { target: { value: "333" } });
    expect(screen.getByRole("button", { name: "ดูการตั้งค่าแอด คารูเซล" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ดูการตั้งค่าแอด ภาพนิ่ง" })).toBeNull();
    pick("แอด", "คารูเซล"); expect(title()).toBe("คารูเซล");
    fireEvent.click(screen.getByRole("button", { name: "ล้างคำค้น" }));
    expect(param("q")).toBeNull();
  });
  it("งบร่วมไปยังการตั้งค่าแคมเปญได้", () => {
    metaBudgets = [{ campaign_id: "c-meta", budget_level: "campaign", daily_budget: 600, observed_at: "2026-09-15T02:00:00Z" }];
    view(); pick("แคมเปญ", NAME); pick("ชุดโฆษณา", "RETARGET");
    expect(screen.getByText("งบก้อนนี้ใช้ร่วมกันทุกชุด ไม่ใช่งบเฉพาะชุดนี้")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ดูการตั้งค่างบแคมเปญ" }));
    expect(title()).toBe(NAME);
  });
  it("รายการที่ไม่มีตามลิงก์ไม่เงียบไปเปิดตัวอื่น", () => {
    view("?period=7d&c=missing");
    expect(title()).toBe("ไม่พบรายการนี้ในข้อมูลที่โหลดไว้");
  });
});

describe("ผลงานแยกจากการตั้งค่า", () => {
  it("ช่วงวันที่ไม่มีตัวเลขยังดูการตั้งค่าชุด/แอดได้", () => {
    view(`?period=custom&from=2026-09-01&to=2026-09-02&c=${encodeURIComponent(`b_td|Meta Ads|${NAME}`)}&s=RETARGET`);
    expect(title()).toBe("RETARGET");
    fireEvent.click(screen.getByRole("tab", { name: "ผลลัพธ์" }));
    expect(screen.getByText("ไม่มีตัวเลขของรายการนี้ในช่วงที่เลือก")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "การตั้งค่า" }));
    expect(screen.getByRole("region", { name: "กลุ่มเป้าหมาย" })).toBeTruthy();
  });
  it("ผลลัพธ์ของแคมเปญรวมชุด และกดชื่อชุดเปิดการตั้งค่าโดยตรง", () => {
    view(); pick("แคมเปญ", NAME); fireEvent.click(screen.getByRole("tab", { name: "ผลลัพธ์" }));
    const results = screen.getByRole("region", { name: "ผลลัพธ์รายการข้างใน" });
    expect(results.textContent).toContain("฿6,000.00");
    expect(results.textContent).toContain("฿1,500.00");
    fireEvent.click(within(results).getByRole("button", { name: "RETARGET" }));
    expect(title()).toBe("RETARGET");
    expect(screen.getByRole("tab", { name: "การตั้งค่า" }).getAttribute("aria-selected")).toBe("true");
  });
  it("กำลังโหลดกับโหลดไม่สำเร็จไม่แสดงเป็นรายการว่าง", () => {
    pilot = { status: "loading" }; const r = view();
    expect(screen.getByText("กำลังโหลดแคมเปญ…").textContent).toContain("กำลังโหลด");
    r.unmount(); pilot = { status: "error", error: new Error("network") }; view();
    expect(screen.getByRole("alert").textContent).toContain("โหลดข้อมูลแคมเปญไม่สำเร็จ");
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" })); expect(reload).toHaveBeenCalledOnce();
  });
});


describe("ตารางและป๊อปอัปทำงานแยกกัน", () => {
  it("ลงชั้นกรองตารางได้ และกดชื่อเปิดรายละเอียดพร้อมเก็บต้นทาง", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: `ดูชุดโฆษณาใน ${NAME}` }));
    expect(param("tab")).toBe("adset");
    expect(screen.queryByRole("dialog")).toBeNull();
    const table = screen.getByRole("table");
    expect(table.textContent).toContain("฿6,000.00");
    expect(table.textContent).toContain("฿1,500.00");
    fireEvent.click(screen.getByRole("button", { name: "ดูแอดใน RETARGET" }));
    expect(param("tab")).toBe("ad"); expect(param("fs")).toBe("RETARGET");
    const opener = screen.getByRole("button", { name: "ดูการตั้งค่าแอด คารูเซล" });
    opener.focus(); fireEvent.click(opener);
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(param("fs")).toBe("RETARGET");
    expect(document.activeElement).toBe(opener);
    fireEvent.click(screen.getByRole("button", { name: "ล้างตัวกรองแคมเปญ" }));
    expect(screen.getByRole("button", { name: "ดูการตั้งค่าแอด ภาพนิ่ง" })).toBeTruthy();
  });
  it("ค้นตารางรายแอดด้วย ID แล้วค้นในป๊อปอัปไม่เปลี่ยนคำค้นตาราง", () => {
    view("?period=7d&tab=ad&q=222&columns=delivery");
    expect(screen.getByRole("columnheader", { name: "คลิกลิงก์" })).toBeTruthy();
    pick("แอด", "ภาพนิ่ง");
    fireEvent.change(screen.getByRole("searchbox", { name: "ค้นหาแคมเปญ ชุด หรือแอด" }), { target: { value: "333" } });
    pick("แอด", "คารูเซล");
    fireEvent.click(screen.getByRole("button", { name: "ปิดรายละเอียด กลับตาราง" }));
    expect(param("q")).toBe("222"); expect(param("columns")).toBe("delivery");
    expect(screen.getByRole("button", { name: "ดูการตั้งค่าแอด ภาพนิ่ง" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ดูการตั้งค่าแอด คารูเซล" })).toBeNull();
  });
  it("เปิดและปิดรายละเอียดไม่รีเซ็ตหน้าตารางหรือการเรียง", () => {
    cards = Array.from({ length: 25 }, (_, i) => card(`ad-${i}`, "กลุ่ม", `id-${i}`, `ชื่อ ${i}`, 100 + i, 2));
    view("?period=7d&tab=ad");
    fireEvent.click(screen.getByRole("button", { name: "แอด", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "หน้าถัดไป" }));
    const before = screen.getByRole("table").textContent;
    fireEvent.click(screen.getAllByRole("button", { name: /^ดูการตั้งค่าแอด/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: "ปิดรายละเอียด กลับตาราง" }));
    expect(screen.getByRole("table").textContent).toBe(before);
    expect(screen.getByRole("button", { name: "หน้า 2" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("columnheader", { name: "แอด" }).getAttribute("aria-sort")).toBe("ascending");
  });
});

describe("ข้อบกพร่องจากการตรวจหน้าจริง", () => {
  it("เปลี่ยนชุดคอลัมน์แล้วไม่แอบเรียงตามคอลัมน์ที่ซ่อน", () => {
    view("?period=7d&tab=ad");
    fireEvent.click(screen.getByRole("button", { name: "ต้นทุนต่อแชท", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: /^คอลัมน์ / }));
    const editor = within(screen.getByRole("dialog", { name: "ปรับคอลัมน์" }));
    fireEvent.click(editor.getByRole("button", { name: "การส่งโฆษณา" }));
    fireEvent.click(editor.getByRole("button", { name: "ใช้คอลัมน์" }));
    expect(screen.queryByRole("columnheader", { name: "ต้นทุนต่อแชท" })).toBeNull();
    expect(screen.getByRole("columnheader", { name: "ค่าแอด" }).getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(screen.getByRole("button", { name: "ค่าแอด", exact: true }));
    expect(screen.getByRole("columnheader", { name: "ค่าแอด" }).getAttribute("aria-sort")).toBe("ascending");
  });
  it("ตารางบอกข้อมูลไม่ครบและไม่แสดงผลลัพธ์ที่ไม่รู้เป็น 0", () => {
    cards[1].metrics.leads = null;
    view("?period=7d&tab=ad&q=222");
    const row = screen.getByRole("row", { name: /ภาพนิ่ง/ });
    expect(row.textContent).toContain("ข้อมูลผลงานยังไม่ครบ");
    const cells = within(row).getAllByRole("cell");
    expect(cells[1].textContent).toContain("฿2,000.00");
    expect(cells[2].textContent).toBe("—");
    expect(cells[3].textContent).toBe("—");
  });
});
