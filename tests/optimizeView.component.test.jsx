// @vitest-environment jsdom
/* หน้า Optimize แอด (แผนงาน 7 · สเปก 2026-12-11 ads-optimize ข้อ 7) — บอกว่าแคมเปญไหนควรปิด/ลด/เพิ่ม/ย้ายงบ
   เว็บอ่านอย่างเดียว: ไม่มีปุ่มเปลี่ยนงบ มีแค่ลิงก์ไป Ads Manager */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CAMPAIGNS, campaignCards, cards as jkCards, snapshot, snapshots as jkSnapshots } from "./fixtures/optimizeJk1.js";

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
const { OptimizeView } = await import("../src/modules/marketing/optimize/OptimizeView.jsx");

beforeEach(() => { ads = baseAds(); });
afterEach(() => { cleanup(); sessionStorage.clear(); localStorage.clear(); });
const view = () => render(<MemoryRouter initialEntries={["/mkt/optimize"]}><OptimizeView /></MemoryRouter>);
const actions = (c) => [...c.querySelectorAll("[data-action]")].map((el) => el.dataset.action);
const rowOf = (name) => screen.getByText(name, { selector: ".op-name b" }).closest("[data-action]");

describe("หน้า Optimize แอด", () => {
  it("เรียงกลุ่ม ปิด → ลด → เพิ่ม → คงไว้ → รอข้อมูล", () => {
    const { container } = view();
    expect(actions(container)).toEqual(["pause", "decrease", "increase", "keep", "wait"]);
    expect(within(rowOf("RE · PIC")).getByText("ปิด")).toBeTruthy();
    expect(rowOf("NEW · หว่าน · VDO").textContent).toMatch(/500.*600/);
  });

  it("ไม่มีปุ่มใดที่เปลี่ยนงบ — มีแค่ลิงก์ไป adsmanager.facebook.com", () => {
    view();
    const names = screen.queryAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent.trim());
    for (const word of ["เพิ่มงบ", "ลดงบ", "ปิด", "ย้ายงบ", "ปิดแคมเปญ"]) expect(names).not.toContain(word);
    const links = screen.getAllByRole("link").filter((a) => a.getAttribute("href").includes("adsmanager.facebook.com"));
    expect(links.length).toBe(CAMPAIGNS.length + 1);
    for (const a of links) { expect(a.getAttribute("target")).toBe("_blank"); expect(a.getAttribute("rel")).toContain("noopener"); }
  });

  it("หัวหน้าสรุปจำนวน + งบรวมที่เปลี่ยน + คาดผล (บอกว่าเป็นค่าประมาณ)", () => {
    const { container } = view();
    const head = container.querySelector(".op-today");
    expect(head.textContent).toContain("ปิด 1");
    expect(head.textContent).toContain("ลด 1");
    expect(head.textContent).toContain("เพิ่ม 1");
    expect(head.textContent).toMatch(/−฿300\/วัน/);
    expect(head.textContent).toContain("ประมาณ");
  });

  it("ไม่มีงบจาก Meta = ข้อความ 'ยังไม่มีงบจาก Meta — ดึงในรอบ sync ถัดไป' ไม่มีตัวเลขงบ", () => {
    ads = { ...baseAds(), metaBudgets: [], budgetsAt: null };
    const { container } = view();
    expect(screen.getByText("ยังไม่มีงบจาก Meta — ดึงในรอบ sync ถัดไป")).toBeTruthy();
    expect(container.querySelector(".op-list").textContent).not.toMatch(/฿500/);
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
    ads = { ...baseAds(), metaBudgets: [...jkSnapshots, old], budgetsAt: "2026-12-11T01:12:00.000Z" };
    view();
    expect(document.querySelector(".op-budget-at").textContent).toBe("งบ ณ 9 ธ.ค. 08:12 — ยังไม่ได้ดึงงบของวันนี้");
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

  /* แผงรื้อใหม่ 11 ธ.ค. (อาร์ต "รื้อแล้วทำใหม่"): ใบสั่งงานของแคมเปญเดียว ไม่ใช่กองตัวเลข
     ทำอะไร (คำสั่ง + งบ + ลิงก์ + ติ๊ก) → ทำไม (ไม้บรรทัด + สิ่งที่เกณฑ์ดู) → 7 วัน → ชิ้นงาน · ตัวเลขอื่นพับเก็บ */
  it("กดแถว = เปิดใบสั่งงาน: คำตัดสินเดียวกับแถว · งบตอนนี้ · ลิงก์ Ads Manager · ปิดแผงได้", () => {
    view();
    fireEvent.click(rowOf("RE · PIC"));
    const dlg = screen.getByRole("dialog", { name: "รายละเอียด RE · PIC" });
    expect(within(dlg).getByRole("heading", { level: 2, name: "RE · PIC" })).toBeTruthy();
    const order = dlg.querySelector(".od-order");
    expect(order.dataset.action).toBe("pause");
    expect(order.querySelector(".od-verdict").textContent).toBe("ปิด");
    expect(order.textContent).toContain("คืนงบ ฿200/วัน");
    const am = within(dlg).getByRole("link", { name: /เปิดใน Ads Manager/ });
    expect(am.getAttribute("href")).toContain("adsmanager.facebook.com");
    expect(am.getAttribute("target")).toBe("_blank");
    fireEvent.click(within(dlg).getByRole("button", { name: "ปิดรายละเอียด" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("กดชิ้นงานในแผง = เปลี่ยนเป็นหน้าชิ้นงานในแผงเดิม (ไม่เด้งหน้าต่างซ้อน) · Esc กลับหน้าแคมเปญก่อน แล้วค่อยปิดแผง", () => {
    view();
    fireEvent.click(rowOf("RE · PIC"));
    const dlg = screen.getByRole("dialog", { name: "รายละเอียด RE · PIC" });
    const rowBtn = within(dlg).getAllByRole("button", { name: /^ดูชิ้นงาน / })[0];
    const name = rowBtn.getAttribute("aria-label").replace("ดูชิ้นงาน ", "");
    fireEvent.click(rowBtn);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    const back = within(dlg).getByRole("button", { name: "ชิ้นงานทั้งหมด" });
    expect(document.activeElement).toBe(back);
    expect(within(dlg).getByRole("heading", { level: 3, name })).toBeTruthy();
    expect(within(dlg).getByRole("list", { name: "สิ่งที่กฎชิ้นงานดู" })).toBeTruthy();
    expect(within(dlg).getByRole("img", { name: /ต้นทุนต่อแชทของชิ้นงาน|ยังไม่มีแชท/ })).toBeTruthy();
    expect(within(dlg).queryByRole("heading", { name: "ทำไม" })).toBeNull();
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(within(dlg).getByRole("heading", { name: "ทำไม" })).toBeTruthy();
    expect(document.activeElement.getAttribute("aria-label")).toBe(`ดูชิ้นงาน ${name}`);
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("ทำไม: ไม้บรรทัดบอกว่าแพงกี่เท่า · สิ่งที่เกณฑ์ดูบอกคนเห็นซ้ำเกินเกณฑ์ล้า · 7 วันมีแท่งวันละแท่ง · ตัวเลขอื่นพับไว้", () => {
    view();
    fireEvent.click(rowOf("RE · PIC"));
    const dlg = screen.getByRole("dialog", { name: "รายละเอียด RE · PIC" });
    expect(within(dlg).getByRole("img", { name: /เท่าของเฉลี่ยแบรนด์/ })).toBeTruthy();
    const checks = Object.fromEntries([...dlg.querySelectorAll(".od-check")].map((li) => [li.dataset.key, li.dataset.state]));
    expect(checks).toMatchObject({ freq: "bad", data: "ok" });
    expect(checks.cost).toBeUndefined();   // ไม้บรรทัดบอกต้นทุนแล้ว ไม่ซ้ำเป็นแถว
    expect(dlg.querySelectorAll(".od-bar").length).toBeGreaterThanOrEqual(6);
    const more = dlg.querySelector("details.od-more");
    expect(more.open).toBe(false);
    expect(more.querySelector("summary").textContent).toContain("ตัวเลขอื่นจาก Meta");
  });
  it("ติ๊กทำแล้วในแผง = ติ๊กในแถวด้วย (สถานะเดียวกัน) · แถวที่ไม่ต้องแก้ไม่มีช่องติ๊ก", () => {
    view();
    fireEvent.click(rowOf("RE · PIC"));
    const dlg = screen.getByRole("dialog", { name: "รายละเอียด RE · PIC" });
    fireEvent.click(within(dlg).getByRole("checkbox", { name: /ทำใน Ads Manager แล้ว/ }));
    fireEvent.click(within(dlg).getByRole("button", { name: "ปิดรายละเอียด" }));
    expect(within(rowOf("RE · PIC")).getByRole("checkbox").checked).toBe(true);
    const keep = screen.getAllByText((_, el) => el?.matches?.("[data-action='keep']"))[0];
    fireEvent.click(keep);
    expect(within(screen.getByRole("dialog")).queryByRole("checkbox")).toBeNull();
  });

  it("ชิ้นงานใหม่ที่ต้องเตรียม: RE · VDO ความถี่ 4.97 (ตัวที่ควรปิดไม่นับ)", () => {
    const { container } = view();
    const box = container.querySelector(".op-refresh");
    expect(box.textContent).toContain("RE · VDO");
    expect(box.textContent).not.toContain("RE · PIC");
  });
});

describe("ชิ้นงานดี · ต้องจับตา · แย่ (อาร์ต 11 ธ.ค.)", () => {
  const col = (c, k) => [...c.querySelectorAll(`.op-cr-col--${k} .op-cr-name`)].map((el) => el.textContent);
  it("แบ่ง 3 กลุ่มตามคำตัดสินคลัง Creative · ชิ้นแพงไม่ล้า = แย่ · ล้า = จับตา · ถูกกว่าเฉลี่ย = ดี", () => {
    const { container } = view();
    expect([...container.querySelectorAll(".op-cr-col h3")].map((h) => h.firstChild.textContent)).toEqual(["ดี", "ต้องจับตา", "แย่"]);
    expect(col(container, "good")).toContain("NEW · หว่าน · VDO ชิ้น 1");
    expect(col(container, "bad")).toContain("NEW · หว่าน · PIC ชิ้น 1");
    expect(col(container, "watch")).toContain("RE · VDO ชิ้น 1");
  });
  it("หัวส่วนไม่มีคำอธิบายยาว (อาร์ต 11 ธ.ค. \"คำใช้เยอะเกินไป\") และไม่อ้างว่าคำตัดสินเดียวกับหน้า Creative", () => {
    const { container } = view();
    expect(container.querySelector(".op-creatives .op-sec-head p")).toBeNull();
    expect(container.querySelector(".op-creatives").textContent).not.toContain("คำตัดสินเดียวกับ");
  });
  it("กดชิ้นงาน = เปิดแผงแคมเปญของชิ้นนั้น", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: /NEW · หว่าน · VDO ชิ้น 1/ }));
    expect(screen.getByRole("dialog", { name: "รายละเอียด NEW · หว่าน · VDO" })).toBeTruthy();
  });
});

/* หน้าตาใหม่ (อาร์ต 11 ธ.ค. "uiux ให้สุด") */
describe("หัวหน้า: สะพานงบ + ติ๊กทำแล้ว", () => {
  it("สะพานงบ: งบรวมต่อวันตอนนี้ → หลังทำตาม พร้อมส่วนต่างแยกคำตัดสิน", () => {
    const { container } = view();
    const bridge = container.querySelector(".op-bridge");
    expect(bridge.textContent).toContain("฿2,000");
    expect(bridge.textContent).toContain("฿1,700");
    const width = (track) => [...track.querySelectorAll(".op-seg")].reduce((n, el) => n + parseFloat(el.style.width), 0);
    const [now, after] = bridge.querySelectorAll(".op-bridge-track");
    expect(width(after)).toBeCloseTo(100, 5);                      // ฿1,600 คงไว้ + ฿100 เพิ่ม + ฿400 ที่ตัด (ขีด) = เต็มราง
    expect(width(now)).toBeCloseTo((2000 / 2100) * 100, 5);
    expect([...bridge.querySelectorAll(".op-bridge-legend li")].map((li) => li.textContent)).toEqual(["ปิด 1−฿200/วัน", "ลด 1−฿200/วัน", "เพิ่ม 1+฿100/วัน"]);
  });
  it("ติ๊ก 'ทำใน Ads Manager แล้ว' เฉพาะแถวที่ต้องปรับ · นับความคืบหน้า · จำไว้ในเครื่องนี้ (วันนี้)", () => {
    view();
    expect(screen.getByText("ทำแล้ว 0/3")).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /NEW · ทดลอง · VDO/ })).toBe(null);   // รอข้อมูล = ไม่มีอะไรให้ทำ
    fireEvent.click(screen.getByRole("checkbox", { name: "ทำใน Ads Manager แล้ว: RE · PIC" }));
    expect(screen.getByText("ทำแล้ว 1/3")).toBeTruthy();
    expect(rowOf("RE · PIC").dataset.done).toBe("true");
    cleanup(); view();
    expect(screen.getByRole("checkbox", { name: "ทำใน Ads Manager แล้ว: RE · PIC" }).checked).toBe(true);
  });
});

describe("แถวแคมเปญ: แนวโน้มต้นทุน + หัวกลุ่มบอกเงิน", () => {
  it("แต่ละแถวมีจุด 7 วัน สีตามเขตของวันนั้น พร้อมคำอธิบายให้โปรแกรมอ่านจอ", () => {
    view();
    const days = rowOf("RE · PIC").querySelector(".op-days");
    expect(days.getAttribute("aria-label")).toMatch(/^7 วันล่าสุด: /);
    expect(days.querySelectorAll(".op-day").length).toBe(6);   // fixture: RE · PIC มีค่าแอด 6 วันในช่วงตัดสิน — จุดละวันที่มีข้อมูล
    expect(days.querySelectorAll(".op-day--pause, .op-day--decrease").length).toBeGreaterThan(0);   // แคมเปญที่ต้องปิด มีวันที่แพง
    expect(days.textContent).toMatch(/แพงขึ้น|ถูกลง|ทรงตัว/);
  });
  it("หัวกลุ่มปิด/ลด บอกเงินที่คืน · เพิ่ม บอกเงินที่เติม", () => {
    const { container } = view();
    expect(container.querySelector(".op-group--pause h3").textContent).toContain("คืน ฿200/วัน");
    expect(container.querySelector(".op-group--increase h3").textContent).toContain("เติม ฿100/วัน");
  });
});

describe("แผนที่แคมเปญ (ตัวเอก)", () => {
  it("หัวหน้าเป็นประโยคเดียว บอกจำนวนแคมเปญที่ต้องแก้วันนี้", () => {
    view();
    expect(screen.getByRole("heading", { level: 2, name: "วันนี้ต้องแก้ 3 แคมเปญ" })).toBeTruthy();
  });
  it("ป้ายบนจุดที่ต้องทำ บอกงบที่จะเปลี่ยนด้วย", () => {
    const { container } = view();
    expect(container.querySelector(".op-dot--pause .op-dot-label").textContent).toMatch(/^RE · PIC.*−฿\d/);
    expect(container.querySelector(".op-dot--increase .op-dot-label").textContent).toMatch(/\+฿\d/);
  });

  it("จุดละแคมเปญ กดได้ด้วยคีย์บอร์ด บอกคำตัดสินและต้นทุนเทียบเฉลี่ย · กดแล้วเปิดรายละเอียด", () => {
    view();
    const map = screen.getByRole("region", { name: "แผนที่แคมเปญ" });
    const dot = within(map).getByRole("button", { name: /^RE · PIC .*: ปิด ต้นทุน [\d.]+ เท่าของเฉลี่ยแบรนด์/ });
    expect(dot.className).toContain("op-dot--pause");
    fireEvent.click(dot);
    expect(screen.getByRole("dialog", { name: "รายละเอียด RE · PIC" })).toBeTruthy();
  });
  it("เขตตามเกณฑ์จริง: ปิด ≥ 2.5 เท่า ลด ≥ 1.5 เท่า เพิ่ม ≤ 0.7 เท่า · จุดที่ต้องปิดอยู่สูงกว่าจุดที่ต้องเพิ่ม", () => {
    const { container } = view();
    expect([...container.querySelectorAll(".op-zone")].map((z) => z.textContent)).toEqual(["ยังไม่มีแชท", "ปิด≥ 2.5 เท่า", "ลดงบ≥ 1.5 เท่า", "คงไว้ใกล้เฉลี่ย", "เพิ่มงบ≤ 0.7 เท่า"]);
    const top = (cls) => parseFloat(container.querySelector(cls).style.top);
    expect(top(".op-dot--pause")).toBeLessThan(top(".op-dot--increase"));
  });
});
