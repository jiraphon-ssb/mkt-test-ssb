// @vitest-environment jsdom
/* หน้า Optimize แอด (แผนงาน 7 · สเปก 2026-12-11 ads-optimize ข้อ 7) — บอกว่าแคมเปญไหนควรปิด/ลด/เพิ่ม/ย้ายงบ
   เว็บอ่านอย่างเดียว: ไม่มีปุ่มเปลี่ยนงบ มีแค่ลิงก์ไป Ads Manager */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { campaignCards, cards as jkCards, snapshot, snapshots as jkSnapshots } from "./fixtures/optimizeJk1.js";

vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-11T12:00:00+07:00"));
const NEWBIE = { id: "120200000000000009", name: "NEW · ทดลอง · VDO", budget: 300, spend: 120, leads: 1, frequency: 1.1 };
let ads;
const baseAds = () => ({
  cards: [...jkCards, ...campaignCards(NEWBIE, { startIso: "2026-12-10T00:00:00.000Z", days: 1 })], source: "meta_pilot", canPreview: false, reload: () => {},
  sales: [], salesGoals: [], mockFallback: false, metaBudgets: [...jkSnapshots, snapshot(NEWBIE)], budgetsFailed: false, budgetsAt: "2026-12-11T01:12:00.000Z",
  pilot: { status: "ready", summary: { lastSuccessAt: "2026-12-11T01:10:00.000Z" } },
});
vi.mock("../src/modules/marketing/useMkt.jsx", () => ({ useApp: () => ({ data: { brands: [{ id: "b_jk", name: "JK Design" }], settings: {} }, inBrandScope: () => true, brandFilter: "all", toast: () => {} }) }));
vi.mock("../src/modules/marketing/ads/useAdsData.js", () => ({ useAdsData: () => ads }));
vi.mock("../src/modules/marketing/ads/AdsSourceControl.jsx", () => ({ AdsSourceNotice: () => null }));
vi.mock("../src/modules/marketing/creatives/CreativeMedia.jsx", () => ({ CreativeMedia: () => null }));
vi.mock("../src/modules/marketing/dash/charts/ChartBox.jsx", () => ({ ChartBox: () => <div data-testid="chart" /> }));
const { MetaBudgetView } = await import("../src/modules/marketing/optimize/MetaBudgetView.jsx");

beforeEach(() => { ads = baseAds(); });
afterEach(() => { cleanup(); sessionStorage.clear(); localStorage.clear(); });
const view = () => {
  const result = render(<MemoryRouter initialEntries={["/mkt/optimize"]}><MetaBudgetView /></MemoryRouter>);
  return result;
};
const itemOf = (name) => screen.getByText(name, { selector: ".op-item-name" }).closest("button");
const actions = (c) => [...c.querySelectorAll(".op-item")].map((el) => el.dataset.action);
const detail = () => document.querySelector("article.od");
const tab = (name) => screen.getByRole("tab", { name: new RegExp(`^${name}`) });

describe("หน้า Optimize แอด", () => {
  it("แท็บต้องทำ: คิวเรียง ปิด → ลด → เพิ่ม · แท็บไม่ต้องแก้: คงไว้ → รอข้อมูล", () => {
    const { container } = view();
    expect(tab("ต้องทำ").getAttribute("aria-selected")).toBe("true");
    expect(actions(container)).toEqual(["pause", "decrease", "increase"]);
    expect(within(itemOf("RE · PIC")).getByText("ปิด")).toBeTruthy();
    expect(itemOf("NEW · หว่าน · VDO").textContent).toMatch(/500.*600/);
    fireEvent.click(tab("ไม่ต้องแก้ตอนนี้"));
    expect(actions(container)).toEqual(["keep", "wait"]);
  });

  it("ไม่มีปุ่มใดที่เปลี่ยนงบ — มีแค่ลิงก์ไป adsmanager.facebook.com", () => {
    view();
    const names = screen.queryAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent.trim());
    for (const word of ["เพิ่มงบ", "ลดงบ", "ปิด", "ย้ายงบ", "ปิดแคมเปญ"]) expect(names).not.toContain(word);
    const links = screen.getAllByRole("link").filter((a) => a.getAttribute("href").includes("adsmanager.facebook.com"));
    expect(links.length).toBeGreaterThanOrEqual(1);
    for (const a of links) { expect(a.getAttribute("target")).toBe("_blank"); expect(a.getAttribute("rel")).toContain("noopener"); }
  });

  it("แถบสรุป: จำนวนแยกคำตัดสิน + งบรวมที่เปลี่ยน + ต้นทุนบอกว่าเป็นค่าประมาณ + ทำแล้ว 0/3", () => {
    view();
    const sum = document.querySelector(".op-sum");
    expect(sum.textContent).toContain("3 แคมเปญ");
    expect(sum.textContent).toContain("ปิด 1");
    expect(sum.textContent).toContain("ลดงบ 1");
    expect(sum.textContent).toContain("เพิ่มงบ 1");
    expect(sum.textContent).toContain("฿2,000");
    expect(sum.textContent).toContain("฿1,700");
    expect(sum.textContent).toMatch(/−฿300\/วัน/);
    expect(sum.textContent).toContain("ประมาณ");
    expect(sum.textContent).toContain("0 / 3");
  });

  it("หัวหน้ามีลิงก์ 'เกณฑ์' ไปแท็บกฎในหน้าตั้งค่า", () => {
    view();
    expect(screen.getByRole("link", { name: /เกณฑ์/ }).getAttribute("href")).toBe("/mkt/ads?panel=settings&tab=rules");
  });

  it("ไม่มีงบจาก Meta = ข้อความ 'ยังไม่มีงบจาก Meta — ดึงในรอบ sync ถัดไป' ไม่มีตัวเลขงบ", () => {
    ads = { ...baseAds(), metaBudgets: [], budgetsAt: null };
    const { container } = view();
    expect(screen.getByText("ยังไม่มีงบจาก Meta — ดึงในรอบ sync ถัดไป")).toBeTruthy();
    expect(container.querySelector(".op-panel").textContent).not.toMatch(/฿500/);
  });

  it("โหลดงบพัง = บอกตรงๆ ค่าแอดยังดูได้", () => {
    ads = { ...baseAds(), metaBudgets: [], budgetsAt: null, budgetsFailed: true };
    view();
    expect(screen.getByRole("alert").textContent).toContain("โหลดงบแคมเปญไม่สำเร็จ");
  });

  /* รีวิวท้ายงาน: งบ ณ = observed_at ล่าสุด "ของทุกบัญชีรวมกัน" → บัญชีหนึ่งดึงพังแต่อีกบัญชีสด หัวหน้าบอกสด
     แก้: ต่อบัญชีเอาเวลาล่าสุด แล้วเลือกบัญชีที่เก่าที่สุดในหน้านี้ */
  it("2 บัญชี บัญชีหนึ่งค้างเมื่อวานซืน = หัวหน้าบอกเวลาของบัญชีที่ค้าง ไม่ใช่บัญชีที่สด", () => {
    const old = { ...snapshot(NEWBIE), connection_id: "conn-other", observed_at: "2026-12-09T01:12:00.000Z" };
    const fixture = baseAds();
    const cards = fixture.cards.map((c) => c.campaign_id === NEWBIE.id
      ? { ...c, connection_id: old.connection_id, account_id: "act_2" } : c);
    ads = { ...fixture, cards, metaBudgets: [...jkSnapshots, old], budgetsAt: "2026-12-11T01:12:00.000Z" };
    view();
    expect(document.querySelector(".op-budget-at").textContent).toBe("งบ ณ 9 ธ.ค. 08:12 — ยังไม่ได้ดึงงบของวันนี้");
  });

  it("snapshot เก่าที่รหัสแคมเปญตรงกันแต่เป็นอีกบัญชี ไม่เปลี่ยนวันที่งบของบัญชีที่เปิด", () => {
    const other = { ...snapshot(NEWBIE), connection_id: "conn-other", observed_at: "2026-12-09T01:12:00.000Z" };
    ads = { ...baseAds(), metaBudgets: [...jkSnapshots, snapshot(NEWBIE), other] };
    view();
    expect(document.querySelector(".op-budget-at").textContent).toBe("งบ ณ 11 ธ.ค. 08:12");
  });

  it("budgetsAt เก่ากว่าวันนี้ = หัวหน้าบอก 'งบ ณ <วันเวลา>' ตามจริง", () => {
    ads = { ...baseAds(), metaBudgets: baseAds().metaBudgets.map((r) => ({ ...r, observed_at: "2026-12-09T01:12:00.000Z" })) };   // เวลามาจากแถวงบเอง (ต่อบัญชี)
    const { container } = view();
    const at = container.querySelector(".op-budget-at");
    expect(at.textContent).toContain("งบ ณ 9 ธ.ค. 08:12");
    expect(at.classList.contains("is-stale")).toBe(true);
    ads = baseAds(); cleanup();
    const fresh = view().container.querySelector(".op-budget-at");
    expect(fresh.textContent).toContain("งบ ณ 11 ธ.ค. 08:12");
    expect(fresh.classList.contains("is-stale")).toBe(false);
  });

  it("ชิ้นงานใหม่ที่ต้องเตรียม: RE · VDO ความถี่ 4.97 (ตัวที่ควรปิดไม่นับ)", () => {
    const { container } = view();
    fireEvent.click(tab("ชิ้นงาน"));
    const box = container.querySelector(".op-refresh");
    expect(box.textContent).toContain("RE · VDO");
    expect(box.textContent).not.toContain("RE · PIC");
  });
});

/* รื้อหน้าตา 12 ธ.ค. (สเปก 2026-12-12 optimize-queue): รายการซ้าย · รายละเอียดขวา ในหน้าเดียว ไม่มีแผงเลื่อน */
describe("คิว: รายการซ้าย · รายละเอียดขวา", () => {
  it("เปิดหน้า = เลือกแคมเปญแรกที่ยังไม่ทำ · คำตัดสินเดียวกับแถว · งบตอนนี้ · ลิงก์ Ads Manager", () => {
    view();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(itemOf("RE · PIC").getAttribute("aria-current")).toBe("true");
    const d = detail();
    expect(within(d).getByRole("heading", { level: 2, name: "RE · PIC" })).toBeTruthy();
    const order = d.querySelector(".od-order");
    expect(order.dataset.action).toBe("pause");
    expect(order.querySelector(".od-verdict").textContent).toBe("ปิดแคมเปญ");
    expect(order.textContent).toContain("คืนงบ ฿200/วัน");
    const am = within(d).getByRole("link", { name: /เปิดใน Ads Manager/ });
    expect(am.getAttribute("href")).toContain("adsmanager.facebook.com");
    expect(am.getAttribute("target")).toBe("_blank");
  });

  it("กดแถวอื่น = รายละเอียดเปลี่ยนตาม · ปุ่มก่อนหน้า/ถัดไปเดินในคิว", () => {
    view();
    fireEvent.click(itemOf("NEW · หว่าน · VDO"));
    expect(within(detail()).getByRole("heading", { level: 2, name: "NEW · หว่าน · VDO" })).toBeTruthy();
    expect(detail().querySelector(".od-pager").textContent).toContain("3 / 3");
    fireEvent.click(screen.getByRole("button", { name: "แคมเปญถัดไป" }));
    expect(itemOf("RE · PIC").getAttribute("aria-current")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "แคมเปญก่อนหน้า" }));
    expect(itemOf("NEW · หว่าน · VDO").getAttribute("aria-current")).toBe("true");
  });

  it("'ทำใน Ads Manager แล้ว · ถัดไป' = ขีดฆ่าแถว · ไปตัวถัดไป · นับ 1/3 · จำไว้ในเครื่องนี้ · ย้ายกลับได้", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: /ทำใน Ads Manager แล้ว · ถัดไป/ }));
    expect(itemOf("RE · PIC").dataset.done).toBe("true");
    expect(itemOf("RE · PIC").getAttribute("aria-current")).toBeNull();
    expect(document.querySelector(".op-sum").textContent).toContain("1 / 3");
    cleanup(); view();
    expect(itemOf("RE · PIC").dataset.done).toBe("true");
    expect(itemOf("RE · PIC").getAttribute("aria-current")).toBeNull();   // เปิดใหม่ = ไปตัวแรกที่ยังไม่ทำ
    fireEvent.click(itemOf("RE · PIC"));
    fireEvent.click(screen.getByRole("button", { name: "ย้ายกลับไปต้องทำ" }));
    expect(itemOf("RE · PIC").dataset.done).toBeUndefined();
  });

  it("แท็บไม่ต้องแก้: ไม่มีปุ่มทำแล้ว (ไม่มีอะไรให้ทำ) · ยังมีลิงก์ Ads Manager", () => {
    view();
    fireEvent.click(tab("ไม่ต้องแก้ตอนนี้"));
    expect(screen.queryByRole("button", { name: /ทำใน Ads Manager แล้ว/ })).toBeNull();
    expect(within(detail()).getByRole("link", { name: /เปิดใน Ads Manager/ })).toBeTruthy();
  });

  it("แท็บใช้ลูกศรซ้าย/ขวาได้ (role=tab)", () => {
    view();
    const first = tab("ต้องทำ");
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(tab("ไม่ต้องแก้ตอนนี้").getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tab("ไม่ต้องแก้ตอนนี้"));
  });

  it("กดชิ้นงานในรายละเอียด = หน้าชิ้นงานในที่เดิม · ปุ่ม 'ชิ้นงานทั้งหมด' กลับมา โฟกัสคืนแถวเดิม", () => {
    view();
    const rowBtn = within(detail()).getAllByRole("button", { name: /^ดูชิ้นงาน / })[0];
    const name = rowBtn.getAttribute("aria-label").replace("ดูชิ้นงาน ", "");
    fireEvent.click(rowBtn);
    const back = within(detail()).getByRole("button", { name: "ชิ้นงานทั้งหมด" });
    expect(document.activeElement).toBe(back);
    expect(within(detail()).getByRole("heading", { level: 3, name })).toBeTruthy();
    expect(within(detail()).getByRole("list", { name: "สิ่งที่กฎชิ้นงานดู" })).toBeTruthy();
    expect(within(detail()).queryByRole("heading", { name: "ทำไม" })).toBeNull();
    fireEvent.click(back);
    expect(within(detail()).getByRole("heading", { name: "ทำไม" })).toBeTruthy();
    expect(document.activeElement.getAttribute("aria-label")).toBe(`ดูชิ้นงาน ${name}`);
  });

  it("ทำไม: ไม้บรรทัดบอกว่าแพงกี่เท่า · สิ่งที่เกณฑ์ดูบอกคนเห็นซ้ำเกินเกณฑ์ล้า · 7 วันมีแท่งวันละแท่ง · ตัวเลขอื่นพับไว้", () => {
    view();
    const d = detail();
    expect(within(d).getByRole("img", { name: /เท่าของเฉลี่ยแบรนด์/ })).toBeTruthy();
    const checks = Object.fromEntries([...d.querySelectorAll(".od-check")].map((li) => [li.dataset.key, li.dataset.state]));
    expect(checks).toMatchObject({ freq: "bad", data: "ok" });
    expect(checks.cost).toBeUndefined();   // ไม้บรรทัดบอกต้นทุนแล้ว ไม่ซ้ำเป็นแถว
    expect(d.querySelectorAll(".od-bar").length).toBeGreaterThanOrEqual(6);
    const more = d.querySelector("details.od-more");
    expect(more.open).toBe(false);
    expect(more.querySelector("summary").textContent).toContain("ตัวเลขอื่นจาก Meta");
  });

  it("หัวกลุ่มปิด/ลด บอกเงินที่คืน · เพิ่ม บอกเงินที่เติม", () => {
    const { container } = view();
    expect(container.querySelector(".op-qgroup--pause h3").textContent).toContain("คืน ฿200/วัน");
    expect(container.querySelector(".op-qgroup--increase h3").textContent).toContain("เติม ฿100/วัน");
  });
});

describe("ชิ้นงาน: ได้ผลดี · ต้องจับตา · ได้ผลน้อย", () => {
  const col = (c, k) => [...c.querySelectorAll(`.op-cr-col--${k} .op-cr-name`)].map((el) => el.textContent);
  it("แบ่ง 3 กลุ่มตามคำตัดสินคลัง Creative · ชิ้นแพงไม่ล้า = ได้ผลน้อย · ล้า = จับตา · ถูกกว่าเฉลี่ย = ได้ผลดี", () => {
    const { container } = view();
    fireEvent.click(tab("ชิ้นงาน"));
    expect([...container.querySelectorAll(".op-cr-col h3")].map((h) => h.firstChild.textContent)).toEqual(["ได้ผลดี", "ต้องจับตา", "ได้ผลน้อย"]);
    expect(col(container, "good")).toContain("NEW · หว่าน · VDO ชิ้น 1");
    expect(col(container, "bad")).toContain("NEW · หว่าน · PIC ชิ้น 1");
    expect(col(container, "watch")).toContain("RE · VDO ชิ้น 1");
    expect(container.querySelector(".op-creatives").textContent).not.toContain("คำตัดสินเดียวกับ");
  });
  it("กดชิ้นงาน = กลับแท็บคิว เลือกแคมเปญของชิ้นนั้น", () => {
    view();
    fireEvent.click(tab("ชิ้นงาน"));
    fireEvent.click(screen.getByRole("button", { name: /^NEW · หว่าน · VDO ชิ้น 1/ }));
    expect(tab("ต้องทำ").getAttribute("aria-selected")).toBe("true");
    expect(within(detail()).getByRole("heading", { level: 2, name: "NEW · หว่าน · VDO" })).toBeTruthy();
  });
});

describe("แผนที่แคมเปญ", () => {
  it("หัวแผนที่ + คำอธิบายสีจุด", () => {
    view();
    const map = screen.getByRole("region", { name: "แผนที่แคมเปญ" });
    expect([...within(map).getByRole("list", { name: "สีของจุด" }).querySelectorAll("li")].map((li) => li.textContent)).toEqual(["ปิด", "ลดงบ", "ย้ายงบ", "เพิ่มงบ", "ไม่ต้องแก้"]);
  });
  it("ป้ายบนจุดที่ต้องทำ บอกงบที่จะเปลี่ยนด้วย", () => {
    const { container } = view();
    expect(container.querySelector(".op-dot--pause .op-dot-label").textContent).toMatch(/^RE · PIC.*−฿\d/);
    expect(container.querySelector(".op-dot--increase .op-dot-label").textContent).toMatch(/\+฿\d/);
  });
  it("จุดละแคมเปญ กดได้ด้วยคีย์บอร์ด บอกคำตัดสินและต้นทุนเทียบเฉลี่ย · กดแล้วเลือกแคมเปญนั้นในคิว", () => {
    view();
    const map = screen.getByRole("region", { name: "แผนที่แคมเปญ" });
    const dot = within(map).getByRole("button", { name: /^NEW · หว่าน · VDO .*: เพิ่มงบ ต้นทุน [\d.]+ เท่าของเฉลี่ยแบรนด์/ });
    expect(dot.className).toContain("op-dot--increase");
    fireEvent.click(dot);
    expect(itemOf("NEW · หว่าน · VDO").getAttribute("aria-current")).toBe("true");
  });
  it("กดจุดที่ไม่ต้องแก้ = ไปแท็บไม่ต้องแก้ตอนนี้", () => {
    view();
    const map = screen.getByRole("region", { name: "แผนที่แคมเปญ" });
    fireEvent.click(within(map).getAllByRole("button", { name: /: คงไว้/ })[0]);
    expect(tab("ไม่ต้องแก้ตอนนี้").getAttribute("aria-selected")).toBe("true");
  });
  it("เขตตามเกณฑ์จริง: ปิด ≥ 2.5 เท่า ลด ≥ 1.5 เท่า เพิ่ม ≤ 0.7 เท่า · จุดที่ต้องปิดอยู่สูงกว่าจุดที่ต้องเพิ่ม", () => {
    const { container } = view();
    expect([...container.querySelectorAll(".op-zone")].map((z) => z.textContent)).toEqual(["ยังไม่มีแชท", "ปิด≥ 2.5 เท่า", "ลดงบ≥ 1.5 เท่า", "คงไว้ใกล้เฉลี่ย", "เพิ่มงบ≤ 0.7 เท่า"]);
    const top = (cls) => parseFloat(container.querySelector(cls).style.top);
    expect(top(".op-dot--pause")).toBeLessThan(top(".op-dot--increase"));
  });
});
