// @vitest-environment jsdom
/* หน้า Creative Library — จำนวนการซื้อ + กรองตามกฎคัดครีเอทีฟที่ตั้งในหน้าตั้งค่า */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { creativeMediaKey, factsToAdCards, withCreativeMedia } from "../src/modules/marketing/ads/adsFacts.js";

const state = { settings: {}, ads: {}, user: "tester" };
/* ข้อมูลจริงดึงวันละครั้ง ค่าแอดล่าสุดคือเมื่อวาน — เดิม fixture เป็น "วันนี้" ซึ่งหลังตัดช่วงที่วันที่มีข้อมูล (ตรวจรอบ 28 ก.ย.) จะหลุดจากเดือนนี้
   ล็อกวันที่กลางเดือน กันวันที่ 1 ที่เมื่อวานเป็นเดือนก่อน */
vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-09-15T12:00:00"));
const day = new Date("2026-09-14T12:00:00");
const ad = (id, creative, metrics) => ({ id, track: "project", status: "measured", archived: true, brand_id: "b_td", campaign: "c1", creative, source: "meta", ad_platform: "Meta Ads",
  brief: { channels: ["Meta Ads"] }, metrics: { impressions: 10000, clicks: 100, reach: 8000, leads: 5, revenue: null, measured_at: day.toISOString(), ...metrics } });
const cards = [
  ad("a", "ชิ้นแพง", { spend: 3000, purchases: 2 }),      // 1,500 ต่อการซื้อ
  ad("b", "ชิ้นคุ้ม", { spend: 1600, purchases: 2 }),      // 800
  ad("c", "ชิ้นเผาเงิน", { spend: 2500, purchases: 0 }),   // ใช้เกินเพดานยังไม่มีการซื้อ
  ad("d", "ชิ้นใหม่", { spend: 200, purchases: 0 }),       // ต่ำกว่าขั้นต่ำ
];
vi.mock("../src/modules/marketing/useMkt.jsx", () => ({ useApp: () => ({ currentUser: { id: state.user }, data: { brands: [{ id: "b_td", name: "TEAMDEE" }], settings: state.settings }, inBrandScope: () => true, brandFilter: "all", toast: () => {} }) }));
vi.mock("../src/modules/marketing/ads/useAdsData.js", () => ({ useAdsData: () => ({ cards, source: "meta_pilot", canPreview: false, reload: () => {}, ...state.ads }) }));
vi.mock("../src/modules/marketing/ads/AdsSourceControl.jsx", () => ({ AdsSourceNotice: () => null }));
const { CreativeLibraryView } = await import("../src/modules/marketing/creatives/CreativeLibraryView.jsx");

afterEach(() => { cleanup(); state.settings = {}; state.ads = {}; state.user = "tester"; sessionStorage.clear(); localStorage.clear(); if (cards.length > 4) cards.length = 4; });
const view = (url = "/mkt/creatives") => render(<MemoryRouter initialEntries={[url]}><CreativeLibraryView /></MemoryRouter>);
const card = (name) => screen.getByText(name).closest("article");
const shown = () => [...document.querySelectorAll(".cc-title b")].map((el) => el.textContent);

describe("CreativeLibraryView", () => {
  it("หัวหน้าไม่มีปุ่มตั้งค่า (อยู่ในปุ่มเมนูแล้ว · อาร์ต 9 ธ.ค. 69)", () => {
    view();
    expect(document.querySelector(".aw-header .aw-settings-link")).toBeNull();
  });
  /* การ์ดตัวเดียว (อาร์ตเคาะ 25 ก.ย.): บนการ์ด = ค่าแอด/CTR/ROAS · การซื้อ ต่อการซื้อ %Ads อยู่ในหน้าต่างแบบละเอียด */
  it("การ์ดแสดงค่าแอด · CTR · ROAS · หน้าต่างแสดงการซื้อและต้นทุนต่อการซื้อ · สรุปการซื้อรวม", () => {
    view();
    expect(within(card("ชิ้นแพง")).getByText("฿3,000.00")).toBeTruthy();
    fireEvent.click(card("ชิ้นแพง"));
    fireEvent.click(screen.getByRole("tab", { name: "ตัวเลขทั้งหมด" }));
    const results = within(screen.getByRole("group", { name: "แชทและการซื้อ" }));
    expect(results.getByText("การซื้อ (Meta)").nextSibling.textContent).toBe("2");
    expect(results.getByText("ต่อการซื้อ").nextSibling.textContent).toBe("฿1,500.00");
  });

  /* แถบสรุปถอด (อาร์ต 9 ธ.ค. 69 "เอาออก") → ลิงก์ตั้ง/แก้กฎย้ายไปท้ายเมนูตัวกรอง */
  it("ยังไม่มีกฎ: ท้ายเมนูตัวกรองมีลิงก์ไปตั้งกฎ", () => {
    view();
    const menu = within(document.querySelector(".cl-more-body"));
    expect(menu.getByRole("link", { name: "ตั้งกฎคัดครีเอทีฟ" }).getAttribute("href")).toBe("/mkt/ads?panel=settings&tab=rules");
  });

  /* สเปก 2026-09-25: กล่องรายการกฎถูกยุบเข้าแถบสรุป — ยังต้องบอกว่ากฎรอค่าเกณฑ์ ไม่ใช่บอกว่าไม่มีกฎ */
  it("มีกฎแต่ยังไม่ใส่ค่าเกณฑ์: เมนูตัวกรองบอกว่ารอค่าเกณฑ์ + ลิงก์แก้กฎ ไม่บอกว่าไม่มีกฎ", () => {
    state.settings = { ads_control: { creativeRules: [
      { id: "r1", name: "คัด ROAS", brandId: "all", metric: "roas", op: "lte", value: null, minSpend: 1000 },
      { id: "r2", name: "คัด CPL", brandId: "all", metric: "cpl", op: "lte", value: null, minSpend: 1000 },
    ] } };
    view();
    const strip = document.querySelector(".cl-more-body");
    expect(strip.textContent).toContain("กฎ 2 ข้อยังไม่ใส่ค่าเกณฑ์");
    expect(within(strip).getByRole("link", { name: "แก้กฎ" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "ตั้งกฎคัดครีเอทีฟ" })).toBeNull();
  });

  it("เลือกกฎ: การ์ดบอกผ่าน/ไม่ผ่านพร้อมเหตุผล · สรุปนับชิ้นและเงินที่ใช้กับชิ้นที่ไม่ผ่าน · กดกรองเฉพาะไม่ผ่าน", () => {
    state.settings = { ads_control: { creativeRules: [{ id: "r1", name: "CPA ไม่เกิน 1,000", brandId: "all", metric: "cpa", op: "lte", value: 1000, minSpend: 500 }] } };
    view();
    fireEvent.click(screen.getByRole("button", { name: "กฎ" }));
    fireEvent.click(screen.getByRole("option", { name: "CPA ไม่เกิน 1,000" }));
    expect(within(card("ชิ้นแพง")).getByText("ไม่ผ่านกฎ")).toBeTruthy();
    expect(within(card("ชิ้นเผาเงิน")).getByText("ใช้ไป ฿2,500.00 ยังไม่มีการซื้อ (เพดาน ฿1,000.00 ต่อการซื้อ)")).toBeTruthy();
    expect(card("ชิ้นคุ้ม").querySelector(".cc-rule")).toBeNull();   // ผ่าน = ไม่ขึ้นบรรทัดกฎ ป้ายเป็นคำแนะนำ (27 ก.ย.) · ดูผ่าน/ไม่ผ่านรวมจากแถบกรองด้านล่าง
    expect(within(card("ชิ้นใหม่")).getByText("ยังตัดสินไม่ได้")).toBeTruthy();
    // แถบแบ่งช่องผลกฎถอด (9 ธ.ค. 69) → จำนวนและเงินของแต่ละผลอยู่ในตัวเลือกของดรอปดาวน์ "ผล" ในเมนูตัวกรอง
    const pick = (name) => { fireEvent.click(screen.getByRole("button", { name: "ผล" })); fireEvent.click(screen.getByRole("option", { name })); };
    fireEvent.click(screen.getByRole("button", { name: "ผล" }));
    const fail = screen.getByRole("option", { name: /^ไม่ผ่าน/ });
    expect(fail.textContent).toContain("2");
    expect(fail.textContent).toContain("฿5,500.00");
    expect(screen.getByRole("option", { name: /^ทั้งหมด/ }).textContent).toContain("4");
    fireEvent.click(fail);
    expect(shown().sort()).toEqual(["ชิ้นเผาเงิน", "ชิ้นแพง"]);
    pick(/^ผ่าน/);
    expect(shown()).toEqual(["ชิ้นคุ้ม"]);
    pick(/^ทั้งหมด/);
    expect(shown()).toHaveLength(4);
  });

  it("เรียงตามต้นทุนต่อการซื้อต่ำสุด", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "เรียง" }));
    fireEvent.click(screen.getByRole("option", { name: "ต้นทุนต่อการซื้อต่ำสุด" }));
    expect(shown().slice(0, 2)).toEqual(["ชิ้นคุ้ม", "ชิ้นแพง"]);
  });
  it("ตัวกรองมาจากลิงก์: ช่วงวัน การเรียง และคำค้นตามลิงก์ที่ส่งมา", () => {
    view("/mkt/creatives?period=lastWeek&sort=cpa&q=%E0%B8%84%E0%B8%B8%E0%B9%89%E0%B8%A1");
    expect(screen.getByRole("button", { name: "เรียง" }).textContent).toContain("ต้นทุนต่อการซื้อต่ำสุด");
    expect(screen.getByRole("searchbox", { name: "ค้นหาครีเอทีฟ" }).value).toBe("คุ้ม");
    expect(document.querySelector(".drp-trigger").textContent).toContain("สัปดาห์ก่อน");
  });

  it("ช่วงวันที่เลือกในหน้าอื่น (จำในแท็บ) ถูกใช้ต่อเมื่อเปิดหน้านี้โดยไม่มีตัวกรองในลิงก์ · ตัวกรองเฉพาะหน้าไม่ติดมา", () => {
    sessionStorage.setItem("ssb.report.filters", JSON.stringify({ period: "7d", brand: "all", status: "paused" }));
    view();
    expect(document.querySelector(".drp-trigger").textContent).toContain("7 วันล่าสุด");
  });
  /* อาร์ต 9 ธ.ค. 69 "ลบด้วย" — ตาราง "เทียบตามรูปแบบ" ถอดทั้งปุ่มและตาราง · กรองรูปแบบยังทำได้จากเมนูตัวกรอง */
  it("ไม่มีปุ่ม/ตารางเทียบตามรูปแบบ แม้มีหลายรูปแบบหรือเลือกรูปแบบไว้ · ตัวกรองรูปแบบยังกรองการ์ดได้", () => {
    cards.push(ad("v", "VDO รีวิวลูกค้า", { spend: 100, purchases: 0 }));
    view("/mkt/creatives?format=video");
    expect(screen.queryByRole("button", { name: "เทียบตามรูปแบบ" })).toBeNull();
    expect(screen.queryByRole("region", { name: "เทียบตามรูปแบบชิ้นงาน" })).toBeNull();
    expect(document.querySelector(".cl-formats, table")).toBeNull();
    expect(shown()).toEqual(["VDO รีวิวลูกค้า"]);
  });
});

/* อาร์ตแจ้ง 21 ก.ย. ค่ำ: "ตั้งกฎไว้แล้ว พออยู่ในหน้าครีเอทีฟมันไม่แสดง"
   เหตุ: ตัวกรองกฎตั้งต้นเป็น "ไม่ใช้กฎ" → การ์ดไม่มีบรรทัดผลกฎเลยจนกว่าจะไปเลือกเองจากดรอปดาวน์ */
describe("กฎที่ตั้งไว้ต้องทำงานทันทีที่เข้าหน้า", () => {
  const ready = [
    { id: "r1", name: "", brandId: "all", metric: "cpa", op: "lte", value: 1000, minSpend: 500 },
  ];
  it("มีกฎพร้อมใช้ = การ์ดขึ้นผลกฎทันที ไม่ต้องไปเลือกจากดรอปดาวน์ก่อน", () => {
    state.settings = { ads_control: { creativeRules: ready } };
    view();
    expect(document.querySelectorAll(".cc .cc-rule").length).toBeGreaterThan(0);
    expect(within(card("ชิ้นแพง")).getByText("ไม่ผ่านกฎ")).toBeTruthy();   // 1,500 เกินเพดาน 1,000
    expect(within(card("ชิ้นคุ้ม")).queryByText("ไม่ผ่านกฎ")).toBeNull();   // 800 อยู่ในเพดาน — ผ่านแล้วไม่ขึ้นบรรทัด "ผ่านกฎ" (27 ก.ย.)
    expect(card("ชิ้นคุ้ม").querySelector(".cc-rule")).toBeNull();
    expect(screen.getByRole("button", { name: "ผล" })).toBeTruthy();
  });
  it("เลือก 'ไม่ใช้กฎ' เองแล้วต้องเคารพ ไม่เด้งกลับมาเปิดเอง", () => {
    state.settings = { ads_control: { creativeRules: ready } };
    view("/mkt/creatives?rule=none");
    expect(document.querySelectorAll(".cc .cc-rule")).toHaveLength(0);
  });
});

describe("%Ads (อาร์ตขอ 21 ก.ย. ค่ำ) — ย้ายไปหน้าต่างแบบละเอียด", () => {
  it("ไม่มีรายได้ = ขีด ไม่ใช่ศูนย์", () => {
    view();
    fireEvent.click(card("ชิ้นแพง"));
    fireEvent.click(screen.getByRole("tab", { name: "ตัวเลขทั้งหมด" }));
    const sales = within(screen.getByRole("group", { name: "แชทและการซื้อ" }));
    expect(sales.getByText("ROAS").nextSibling.textContent).toBe("—");
    expect(sales.getByText("%Ads").nextSibling.textContent).toBe("—");
  });
});

/* สเปก 2026-09-25 ทาง A: เปิดมาเป็นรูปเต็ม · ปุ่ม รูป/ตาราง ในหัวหน้า · ส่วนบนแถบเดียว · คลิก = หน้าต่างเดียว */
describe("หน้าคลัง (สเปก 2026-09-25)", () => {
  /* อาร์ต 9 ธ.ค. 69 "หน้านี้ไม่เอาแบบตารางละ" — เหลือการ์ดอย่างเดียว ไม่มีปุ่ม รูป/ตาราง · ลิงก์เก่า ?view=table ก็ขึ้นการ์ด */
  it("มีแต่การ์ด · ไม่มีปุ่ม รูป/ตาราง · ลิงก์เก่า view=table ก็เป็นการ์ด", () => {
    view();
    expect(screen.queryByRole("button", { name: "ตาราง" })).toBeNull();
    expect(screen.queryByRole("button", { name: "รูป" })).toBeNull();
    expect(document.querySelector(".cc")).toBeTruthy();
    cleanup();
    view("/mkt/creatives?view=table");
    expect(document.querySelector(".cc")).toBeTruthy();
    expect(document.querySelector(".cl-table-wrap")).toBeNull();
  });
  /* หัวแบบเดียวกับหน้าค่าแอด/แคมเปญ (9 ธ.ค. 69): ชื่อซ้าย ตัวกรองขวา วันที่ท้ายสุด · ไม่มีบรรทัดอธิบายใต้ชื่อ */
  it("หัวหน้า: ชื่อซ้าย ตัวกรองขวา · วันที่ท้ายสุด · ไม่มีบรรทัดใต้ชื่อ", () => {
    view();
    const head = document.querySelector(".aw-toolbar.aw-toolbar--bare .aw-header");
    expect(head.querySelector(".aw-title h1").textContent).toBe("คลัง Creative");
    expect(head.querySelector(".aw-title p")).toBeNull();
    expect(head.querySelector(".aw-controls").lastElementChild.classList.contains("drp")).toBe(true);
    expect(document.querySelector(".cl-command")).toBeNull();
  });

  it("ไม่มีแถบสรุปเหนือการ์ด · ช่องค้นหาเป็นตัวแรกของแถวตัวกรอง", () => {
    view();
    expect(screen.queryByRole("region", { name: "สรุปและผลกฎ" })).toBeNull();
    expect(screen.queryByRole("group", { name: "สรุปชุดที่กำลังดู" })).toBeNull();
    expect(document.querySelector(".cl-bar, .cl-stats, .cl-seg")).toBeNull();
    const controls = document.querySelector(".cl-tools");
    expect(controls.firstElementChild.querySelector('input[type="search"]')).toBe(screen.getByRole("searchbox", { name: "ค้นหาครีเอทีฟ" }));
  });
  it("การ์ดโชว์จุดสถานะเฉพาะเมื่อรู้สถานะ (ไม่ขึ้น 'ไม่ทราบสถานะ' ทุกใบ)", () => {
    view();
    expect(within(card("ชิ้นแพง")).queryByText("ไม่ทราบสถานะ")).toBeNull();
  });
  it("คลิกการ์ด = หน้าต่างเดียว", () => {
    view();
    fireEvent.click(screen.getByText("ชิ้นแพง").closest("article"));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "ชิ้นแพง" })).toBeTruthy();
  });
});

/* อาร์ต 9 ธ.ค. 69 "ลบภาพแรก" — "สูตรและที่มา" ท้ายหน้าถอดออก */
it("ไม่มี 'สูตรและที่มา' ท้ายหน้า", () => {
  view();
  expect(screen.queryByText("สูตรและที่มา")).toBeNull();
  expect(document.querySelector(".cl-notes")).toBeNull();
});

/* 26 ก.ย. อาร์ตเคาะ: ระหว่างโหลดห้ามบอกว่า "ไม่พบชิ้นงาน" / ฿0.00 · ภาพพังต้องบอกตรงๆ พร้อมลองใหม่ */
describe("CreativeLibraryView — สถานะโหลด", () => {
  it("กำลังโหลด = บอกว่ากำลังโหลด ไม่ขึ้นไม่พบชิ้นงาน ไม่ขึ้นตัวเลขสรุป", () => {
    state.ads = { cards: [], pilot: { status: "loading" } };
    view();
    expect(screen.getByRole("status").textContent).toContain("กำลังโหลดชิ้นงาน");
    expect(screen.queryByText("ไม่พบชิ้นงานในช่วงนี้")).toBeNull();
    expect(screen.queryByRole("group", { name: "สรุปชุดที่กำลังดู" })).toBeNull();
  });
  it("ภาพครีเอทีฟโหลดไม่สำเร็จ = บอกตรงๆ + ปุ่มลองใหม่ · ยังเห็นการ์ดพร้อมตัวเลข", () => {
    const reload = vi.fn();
    state.ads = { pilot: { status: "ready", creativesFailed: true }, reload };
    view();
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("โหลดภาพครีเอทีฟไม่สำเร็จ");
    fireEvent.click(within(alert).getByRole("button", { name: "ลองใหม่" }));
    expect(reload).toHaveBeenCalled();
    expect(shown().length).toBeGreaterThan(0);   // การ์ดพร้อมตัวเลขยังขึ้น (แถบสรุปถอดแล้ว 9 ธ.ค. 69)
  });
});

describe("CreativeLibraryView — โหลดไม่สำเร็จ (ชุด A ข้อ 5)", () => {
  it("ไม่ขึ้น 'ไม่พบชิ้นงาน' หรือตัวเลขสรุป ฿0 · มีปุ่มลองใหม่", () => {
    const reload = vi.fn();
    state.ads = { cards: [], pilot: { status: "error", error: "SALES_READ_FAILED" }, reload };
    view();
    expect(screen.getByRole("alert").textContent).toMatch(/โหลดตัวเลขไม่สำเร็จ · \S/);   // เหตุผลเฉพาะอยู่ในกล่องนี้ (ทดสอบละเอียดรอบ 2)
    expect(screen.queryByText("ไม่พบชิ้นงานในช่วงนี้")).toBeNull();
    expect(screen.queryByRole("group", { name: "สรุปชุดที่กำลังดู" })).toBeNull();
    expect(document.body.textContent).toContain("โหลดตัวเลขไม่สำเร็จ");
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    expect(reload).toHaveBeenCalled();
  });
});

/* ชุด B ข้อ 17: ‹ › ในหน้าต่างครีเอทีฟเลื่อนได้ครบทุกชิ้น ไม่หยุดที่ขอบหน้าที่แบ่งไว้ */
describe("CreativeLibraryView — หน้าต่างเลื่อนข้ามหน้า", () => {
  it("มี 14 ชิ้น แบ่งหน้า 12 → หน้าต่างบอก 1 / 14", () => {
    for (let i = 0; i < 10; i++) cards.push(ad(`x${i}`, `ชิ้นเพิ่ม ${i}`, { spend: 50 + i, purchases: 0 }));
    view();
    fireEvent.click(screen.getByRole("button", { name: /ดูรายละเอียด ชิ้นแพง/ }));
    expect(within(screen.getByRole("dialog")).getByText(/^\d+ \/ 14$/)).toBeTruthy();
  });
});

/* ตรวจรอบ 28 ก.ย.: "วันนี้" เดิมขึ้น "ไม่พบชิ้นงาน ลองเปลี่ยนช่วงเวลา" — ข้อมูลของวันนี้ยังไม่ดึง ต้องบอกเหมือนหน้าภาพรวม */
it("ช่วงวันนี้ (ข้อมูลถึงเมื่อวาน) = กล่องข้อมูลยังไม่เข้า + ลิงก์ไปวันล่าสุด ไม่ใช่ 'ไม่พบชิ้นงาน'", () => {
  view("/mkt/creatives?period=today");
  expect(screen.getByText(/ข้อมูลของ 15 ก.ย. 2569 ยังไม่เข้า/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "ดูข้อมูลล่าสุด (14 ก.ย.)" })).toBeTruthy();
  expect(screen.queryByText("ไม่พบชิ้นงานในช่วงนี้")).toBeNull();
});

/* รีวิวโค้ด 28 ก.ย.: เปิดลิงก์ที่มีตัวกรองรูปแบบ + ช่วงวันนี้ = ตารางเทียบรูปแบบว่างขึ้นเหนือกล่องข้อมูลยังไม่เข้า */
it("ช่วงวันนี้ + ตัวกรองรูปแบบ = ไม่มีตารางเทียบรูปแบบ (มีแต่กล่องข้อมูลยังไม่เข้า)", () => {
  view("/mkt/creatives?period=today&format=video");
  expect(screen.getByText(/ยังไม่เข้า/)).toBeTruthy();
  expect(document.querySelector(".cl-formats")).toBeNull();
});

/* ตัวกรองรองเป็นเมนูลอย (9 ธ.ค. 69) — กดนอกเมนูหรือ Esc = ปิด ไม่ค้างทับการ์ด */
it("เมนูตัวกรอง: กดนอกเมนู หรือ Esc = ปิด", () => {
  view();
  const more = document.querySelector(".cl-more");
  more.open = true;
  fireEvent.pointerDown(document.body);
  expect(more.open).toBe(false);
  more.open = true;
  fireEvent.pointerDown(more.querySelector(".cl-more-body"));
  expect(more.open).toBe(true);                 // กดในเมนู (เลือกตัวกรอง) ไม่ปิด
  fireEvent.keyDown(document, { key: "Escape" });
  expect(more.open).toBe(false);
});


describe("ตรวจชิ้นงานจากชุดข้อมูลจริงของรายงาน", () => {
  function tiredAds() {
    cards.push(ad("e", "เห็นซ้ำ", { spend: 1900, reach: 3000 }));
    cards.push(ad("f", "คลิกลด", { spend: 1100, clicks: 50 }));
    cards.push(ad("g", "คลิกลด", { spend: 900, clicks: 100, measured_at: "2026-09-02T12:00:00Z" }));
  }
  const button = name => screen.getByRole("button", { name });
  it("ตรวจจากงบสูงไปต่ำ ย้ายไปชิ้นถัดไป จำตามผู้ใช้และช่วงวัน และยกเลิกได้", () => {
    tiredAds();
    view();
    fireEvent.click(button(/^เริ่มล้า\s*2/));
    expect(shown()).toEqual(["คลิกลด", "เห็นซ้ำ"]);
    expect(card("คลิกลด").textContent).toContain("CTR ทั้งหมดลดลง 50.00%");
    expect(card("เห็นซ้ำ").textContent).toContain("เห็นซ้ำเฉลี่ย 3.33");
    fireEvent.click(button("ตรวจชิ้นที่เริ่มล้า"));
    expect(screen.getByRole("dialog", { name: "คลิกลด" }).querySelectorAll(".cl-chart b")).toHaveLength(2);
    fireEvent.click(button("ตรวจแล้ว ไปชิ้นถัดไป"));
    expect(screen.getByRole("dialog", { name: "เห็นซ้ำ" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "ตรวจแล้ว" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button("ตรวจครบแล้ว").disabled).toBe(true);
    cleanup();
    view("/mkt/creatives?group=seen&period=7d");
    expect(shown()).toEqual([]);
    cleanup();
    state.user = "someone-else";
    view("/mkt/creatives?group=seen&period=mtd");
    expect(shown()).toEqual([]);
    cleanup();
    state.user = "tester";
    view("/mkt/creatives?group=seen&period=mtd");
    expect(shown()).toEqual(["คลิกลด", "เห็นซ้ำ"]);
    fireEvent.click(card("เห็นซ้ำ"));
    fireEvent.click(button("ยกเลิกตรวจแล้ว"));
    expect(shown()).toEqual(["คลิกลด"]);
  });

  it("ใช้ตัวกรองสาเหตุและคำค้นกับคิวตรวจ ไม่ใช้ CTR ลิงก์หรือข้อมูลปริมาณน้อยมาติดธง", () => {
    tiredAds();
    cards.push(ad("s", "คลิกน้อย", { spend: 200, clicks: 1, impressions: 100 }));
    cards.push(ad("t", "คลิกน้อย", { spend: 200, clicks: 10, impressions: 100, measured_at: "2026-09-02T12:00:00Z" }));
    view("/mkt/creatives?cause=fallingCtr&q=คลิก");
    expect(shown()).toEqual(["คลิกลด"]);
    fireEvent.click(button("ตรวจชิ้นที่เริ่มล้า"));
    expect(within(screen.getByRole("dialog")).getByText("1 / 1")).toBeTruthy();
  });

  it("เปิดแท็บไม่ผ่านจากลิงก์ที่เลือกผ่านอยู่ได้ตามกฎทีม", () => {
    state.settings = { ads_control: { creativeRules: [{ id: "a", brandId: "all", metric: "cpa", op: "lte", value: 1000, minSpend: 500 }] } };
    view("/mkt/creatives?outcome=pass");
    expect(shown()).toEqual(["ชิ้นคุ้ม"]);
    fireEvent.click(button(/^ไม่ผ่านกฎ\s*2/));
    expect(shown()).toEqual(["ชิ้นแพง", "ชิ้นเผาเงิน"]);
  });

  it("เลือกข้ามหน้าและเทียบได้สูงสุดสี่ชิ้น รวมกรณีข้อมูลการซื้อไม่ครบ", () => {
    for (let i = 1; i <= 9; i++) cards.push(ad("new"+i, "เพิ่ม "+i, { spend: i, purchases: null }));
    view();
    document.querySelector(".cl-list-top").scrollIntoView = vi.fn();
    fireEvent.click(button("เปรียบเทียบ"));
    const compare = () => within(document.querySelector(".cl-tray")).getByRole("button", { name: "เปรียบเทียบ" });
    fireEvent.click(card("ชิ้นแพง"));
    expect(compare().disabled).toBe(true);
    fireEvent.click(button("หน้าถัดไป"));
    fireEvent.click(card("เพิ่ม 1"));
    fireEvent.click(compare());
    const dialog = within(screen.getByRole("dialog", { name: "เปรียบเทียบ 2 ชิ้น" }));
    expect(dialog.getByText("ชิ้นแพง")).toBeTruthy();
    expect(dialog.getByText("เพิ่ม 1")).toBeTruthy();
    expect(dialog.getAllByText("การซื้อ (Meta)")[1].nextSibling.textContent).toBe("—");
    fireEvent.click(dialog.getByRole("button", { name: "ปิด" }));
    fireEvent.click(button("หน้าก่อนหน้า"));
    for (const name of ["ชิ้นคุ้ม", "ชิ้นเผาเงิน", "ชิ้นใหม่"]) fireEvent.click(card(name));
    fireEvent.click(compare());
    expect(screen.getByRole("dialog", { name: "เปรียบเทียบ 4 ชิ้น" })).toBeTruthy();
  });
});

it("ต่อข้อมูลแยกตารางจาก Meta รวมโพสต์เดียวข้ามโฆษณา และผูกภาพตามบัญชีกับรหัสโฆษณา", () => {
  const connections = [{ id: "acct", provider: "meta", brand_id: "b_td", currency: "THB" }];
  const ads = ["a", "b"].map(id => ({ connection_id: "acct", external_ad_id: id, format: "image", effective_story_id: "123_456", effective_status: "ACTIVE" }));
  const media = new Map([
    [creativeMediaKey({ ...ads[0], connection_id: "wrong" }), [{ type: "image", imageUrl: "https://example.org/wrong.jpg" }]],
    [creativeMediaKey(ads[0]), [{ type: "image", imageUrl: "https://example.org/full.jpg", thumbnailUrl: "https://example.org/thumb.jpg" }]],
  ]);
  const facts = ["a", "b"].map((id, index) => ({
    connection_id: "acct", fact_date: index ? "2026-09-14" : "2026-09-02", campaign_name: "Campaign "+id,
    ad_id: id, ad_name: "PIC | โปโล " + id, lead_event: "messaging_conversation_started_7d",
    spend: 500, impressions: 2000, reach: 1700, leads: 10, clicks: index ? 25 : 50, link_clicks: 10,
    attributed_conversions: 2, attributed_value: 1500,
  }));
  const creatives = withCreativeMedia(ads, media, "ready");
  state.ads = { cards: factsToAdCards(facts, connections, { today: "2026-09-15", creatives }), canPreview: true };
  view("/mkt/creatives?group=tired&format=image&state=ready");
  expect(shown()).toEqual(["PIC | โปโล a"]);
  const tile = card("PIC | โปโล a");
  expect(tile.querySelector(".cl-media-img").getAttribute("src")).toBe("https://example.org/thumb.jpg");
  expect(tile.textContent).toContain("฿1,000.00");
  expect(tile.textContent).toContain("ต่อแชท฿50.00");
  expect(tile.textContent).toContain("CTR ลิงก์0.50%");
  expect(tile.textContent).toContain("ROAS (Meta)3.00×");
  fireEvent.click(tile.querySelector(".cl-media-open"));
  const detail = screen.getByRole("dialog");
  expect(detail.querySelector(".cl-media-img").getAttribute("src")).toBe("https://example.org/full.jpg");
  fireEvent.click(within(detail).getByRole("tab", { name: /แคมเปญ/ }));
  expect(within(detail).getByText("อยู่ใน 2 แคมเปญ")).toBeTruthy();
  expect(within(detail).getByRole("button", { name: "ตัวอย่างจาก Meta" })).toBeTruthy();
});
