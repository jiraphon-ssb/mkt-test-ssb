// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const data = { brands: [{ id: "b_td", name: "TEAMDEE" }], settings: {} };
const make = (name, day, leads) => ({
  id: name + day,
  brand_id: "b_td",
  track: "project",
  status: "measured",
  archived: true,
  source: "meta",
  campaign: name,
  campaign_id: name,
  ad_group: "Set " + name,
  ad_group_id: "g" + name,
  creative: "Ad " + name,
  ad_id: "a" + name,
  ad_platform: "Meta Ads",
  brief: { channels: ["Meta Ads"] },
  fact_date: day,
  metrics: { spend: 200, leads, impressions: 280, clicks: 40, link_clicks: 32, reach: 200, measured_at: day + "T05:00:00Z" },
});
const cards = ["North", "South"].flatMap((n) => [make(n, "2026-12-06", 12), make(n, "2026-12-09", 6), make(n, "2026-12-10", 0)]);
const mock = { source: "mock", cards, mockFallback: true };
let ads = mock;
const fetchSettings = vi.fn();
vi.mock(
  "../src/modules/marketing/useMkt.jsx",
  () => ({ useApp: () => ({ data, brandFilter: "all", inBrandScope: () => true, currentUser: { id: "tester" } }) }),
);
vi.mock(
  "../src/foundation/data/apiClient.js",
  () => ({ apiClient: { ads: { settingSnapshots: (...args) => fetchSettings(...args) } } }),
);
vi.mock("../src/modules/marketing/ads/useAdsData.js", () => ({ useAdsData: () => ads }));
vi.mock("../src/modules/marketing/ads/AdsSourceControl.jsx", () => ({ AdsSourceNotice: () => null }));
vi.mock("../src/modules/marketing/creatives/CreativeMedia.jsx", () => ({ CreativeMedia: () => null }));
const { CampaignsView } = await import("../src/modules/marketing/campaigns/CampaignsView.jsx");
const view = () =>
  render(
    <MemoryRouter initialEntries={["/mkt/campaigns?period=7d"]}>
      <CampaignsView />
    </MemoryRouter>,
  );
const btn = (name) => screen.getByRole("button", { name });
const click = (name) => fireEvent.click(btn(name));
const tab = (name) => fireEvent.click(screen.getByRole("tab", { name }));
const inDialog = () => within(screen.getByRole("dialog"));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00+07:00"));
  ads = mock;
  fetchSettings.mockReset();
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.useRealTimers();
});

it("opens a three-level hierarchy, shows the selected ad and returns to its original table", async () => {
  view();
  click("ดูการตั้งค่าแคมเปญ North");
  await screen.findByRole("dialog");
  click("เปิดการตั้งค่า Set North");
  await screen.findByRole("heading", { name: "Set North" });
  click("เปิดการตั้งค่า Ad North");
  await screen.findByRole("heading", { name: "Ad North" });
  tab("ผลลัพธ์");
  await screen.findByText("ตัวเลขอื่น");
  fireEvent.keyDown(document, { key: "Escape" });
  await screen.findByRole("tab", { name: /แคมเปญ 2/ });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(fetchSettings).not.toHaveBeenCalled();
});
it("persists column order and hidden changes per level and can reopen a named view", async () => {
  const { unmount } = view();
  click(/คอลัมน์ 7/);
  const dialog = inDialog();
  fireEvent.click(dialog.getByRole("checkbox", { name: "รหัส" }));
  fireEvent.click(dialog.getByRole("checkbox", { name: /แสดง %/ }));
  click("เลื่อนใช้ไปขึ้น");
  click("ใช้คอลัมน์");
  expect(screen.getAllByRole("columnheader")[2].textContent).toContain("ใช้ไป");
  expect(btn("คอลัมน์ 8")).toBeTruthy();
  tab(/กลุ่มโฆษณา 2/);
  await screen.findByRole("button", { name: "คอลัมน์ 7" });
  click("บันทึกมุมมอง");
  fireEvent.change(inDialog().getByLabelText("ชื่อมุมมอง"), { target: { value: "กลุ่มที่ติดตาม" } });
  fireEvent.click(inDialog().getByRole("button", { name: "บันทึก" }));
  unmount();
  view();
  expect(btn("คอลัมน์ 8")).toBeTruthy();
  expect(screen.getAllByRole("columnheader")[2].textContent).toContain("ใช้ไป");
  click("กลุ่มที่ติดตาม");
  await screen.findByRole("button", { name: "คอลัมน์ 7" });
  expect(screen.getByRole("tab", { name: /กลุ่มโฆษณา/ }).getAttribute("aria-selected")).toBe("true");
});
it("compares peers, changes the reference item, and follows selection into the history page", async () => {
  view();
  for (const name of ["North", "South"]) fireEvent.click(screen.getByRole("checkbox", { name: "เลือก " + name + " เพื่อเทียบ" }));
  click("เปรียบเทียบ 2 รายการ");
  click("ใช้เป็นฐาน");
  const matrix = within(screen.getByRole("table", { name: "เปรียบเทียบรายการ" }));
  expect(matrix.getAllByRole("columnheader")[1].textContent).toContain("South");
  click("การตั้งค่า");
  fireEvent.click(screen.getByRole("checkbox", { name: "เฉพาะค่าที่ต่าง" }));
  click("ดูประวัติรายการที่เลือก");
  expect(screen.getByRole("heading", { name: "ประวัติการเปลี่ยนแปลง" })).toBeTruthy();
  expect(btn("ล้างขอบเขต · 2 รายการ")).toBeTruthy();
});
it("marks a review, undoes it and drills into the same campaign breakdown", () => {
  view();
  click(/ควรตรวจ 6/);
  click("ตรวจแล้ว ดูรายการถัดไป");
  expect(btn(/ตรวจแล้ว 1/)).toBeTruthy();
  click("ย้อนกลับ");
  expect(btn(/ตรวจแล้ว 0/)).toBeTruthy();
  click("แยกผลต่างทั้งแคมเปญ");
  expect(screen.getByRole("table", { name: "ผลต่างแยกตามรายการ" })).toBeTruthy();
  click("เรียงตามผลต่าง");
  expect(btn("เรียงตามผลต่าง").getAttribute("aria-pressed")).toBe("true");
});
it("renders settings-only inventory, full history and safe links even when the account has no ads with spend", async () => {
  ads = {
    cards: [],
    source: "meta_pilot",
    pilot: { status: "ready", loadedAt: "2026-12-11" },
    connections: [{ id: "live", brand_id: "b_td", provider: "google", currency: "USD" }],
  };
  const row = { connection_id: "live", object_id: "1", campaign_id: "1", object_name: "Search US", level: "campaign" };
  fetchSettings.mockResolvedValue([{ ...row, observed_at: "2026-12-02T02:00:00Z", settings: { daily_budget: 40 } }, {
    ...row,
    observed_at: "2026-12-04T02:00:00Z",
    settings: { daily_budget: 50 },
  }]);
  view();
  const open = await screen.findByRole("button", { name: "ดูการตั้งค่าแคมเปญ Search US" });
  expect(fetchSettings).toHaveBeenCalledWith({ since: "2026-10-12", connectionIds: ["live"] });
  fireEvent.click(open);
  await inDialog().findByText("$50.00");
  click("ประวัติการเปลี่ยนแปลง");
  await screen.findByText("$40.00");
  expect(screen.getAllByText("$50.00").length).toBeGreaterThan(0);
  expect(fetchSettings).toHaveBeenCalledTimes(1);
});
it("preserves visible facts when settings cannot be loaded", async () => {
  ads = {
    ...mock,
    source: "meta_pilot",
    pilot: { status: "ready" },
    connections: [{ id: "live", brand_id: "b_td", provider: "meta" }],
  };
  fetchSettings.mockRejectedValue(new Error("not migrated"));
  view();
  expect((await screen.findByRole("alert")).textContent).toContain("โหลดการตั้งค่าล่าสุดไม่ได้");
  expect(btn("ดูการตั้งค่าแคมเปญ North")).toBeTruthy();
});

/* 12 ธ.ค. 69 — ยึดแบบ campaigns-multichannel (อาร์ตเลือก): เครื่องมือแยกเป็นแถบบนสุด · ตาราง 7 ช่อง · คำว่า "โฆษณา" */
it("lays out the page like the chosen multichannel mockup", () => {
  view();
  const strip = within(screen.getByRole("navigation", { name: "เครื่องมือแคมเปญ" }));
  const tools = strip.getAllByRole("button").map((b) => b.textContent.replace(/\d+/g, "").trim());
  expect(tools.slice(0, 4)).toEqual(["มุมมอง", "ควรตรวจ", "แยกผลต่าง", "งบวันนี้"]);
  expect(strip.getByRole("button", { name: "บันทึกมุมมอง" }).textContent).toContain("บันทึกมุมมอง");
  // ประวัติอยู่ข้างตัวเลือกวันที่ ไม่ใช่ในแถบเครื่องมือ
  expect(strip.queryByRole("button", { name: /ประวัติ/ })).toBeNull();
  expect(screen.getByRole("button", { name: /ประวัติ/ })).toBeTruthy();
  const heads = screen.getAllByRole("columnheader").map((th) => th.textContent.trim());
  expect(heads).toEqual(["แคมเปญ", "สถานะ", "งบต่อวัน", "ใช้ไป", "แชท", "ต้นทุนต่อแชท", "CTR ลิงก์"]);
  expect(screen.getByRole("tab", { name: /^โฆษณา \d/ })).toBeTruthy();
  const table = screen.getByRole("table");
  expect(table.textContent).not.toMatch(/[+−-]\d+(\.\d+)?%/);
  expect(within(table).getAllByText("ใช้งาน").length).toBeGreaterThan(0);
  expect(document.querySelector(".cg-foot").textContent).toMatch(/^2 รายการ · ใช้ไปรวม ฿/);
  // เจาะลงแคมเปญ Meta ในมุมมองทุกช่องทาง แท็บต้องเรียกตาม Meta
  click("ดูชุดโฆษณาใน North");
  expect(screen.getByRole("tab", { name: /^ชุดโฆษณา 1/ }).getAttribute("aria-selected")).toBe("true");
});

/* 12 ธ.ค. 69 — มือถือ (≤680px) ตามแบบ multichannel: การ์ดละรายการ + ตัวเลือกเรียง แทนตารางเลื่อนข้าง */
it("shows one card per row with a sort control on phones", () => {
  const original = window.matchMedia;
  window.matchMedia = (query) => ({ matches: query === "(max-width: 680px)", media: query, addEventListener() {}, removeEventListener() {} });
  try {
    view();
    expect(screen.queryByRole("table")).toBeNull();
    const list = screen.getByRole("list", { name: "รายการแคมเปญ" });
    const cards = within(list).getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    const first = within(cards[0]);
    expect(first.getByRole("button", { name: /^ดูการตั้งค่าแคมเปญ / })).toBeTruthy();
    expect(first.getByRole("checkbox", { name: /เพื่อเทียบ$/ })).toBeTruthy();
    expect(cards[0].querySelectorAll("dt").length).toBe(5);
    expect([...cards[0].querySelectorAll("dt")].map((d) => d.textContent)).toEqual(["งบต่อวัน", "ใช้ไป", "แชท", "ต้นทุนต่อแชท", "CTR ลิงก์"]);
    expect(cards[0].textContent).toContain("ใช้งาน");
    // ตัวเลือกเรียง: เปลี่ยนเป็นชื่อ แล้วสลับทิศ
    fireEvent.click(screen.getByRole("button", { name: /^เรียงตาม/ }));
    fireEvent.click(screen.getByRole("option", { name: "เรียงตามชื่อ" }));
    const names = () => within(screen.getByRole("list", { name: "รายการแคมเปญ" })).getAllByRole("button", { name: /^ดูการตั้งค่าแคมเปญ / }).map((b) => b.textContent);
    expect(names()).toEqual(["North", "South"]);
    click("ก → ฮ");
    expect(names()).toEqual(["South", "North"]);
    expect(btn("ฮ → ก")).toBeTruthy();
    // ปุ่มดูชุดโฆษณาในการ์ดยังพาไปตารางชั้นถัดไป
    click("ดูชุดโฆษณาใน North");
    expect(screen.getByRole("list", { name: "รายการชุดโฆษณา" })).toBeTruthy();
  } finally {
    window.matchMedia = original;
  }
});

/* 12 ธ.ค. 69 — แยกผลต่างตามแบบ campaigns-breakdown: ชื่อแคมเปญเป็นหัวหน้า · ประโยคสรุปผลต่าง · คำสถานะเดียวกับตาราง */
it("lays out the breakdown like the chosen mockup", () => {
  view();
  click("แยกผลต่าง");
  const h1 = screen.getByRole("heading", { level: 1 });
  expect(h1.textContent).toContain("North");
  expect(h1.textContent).not.toContain("ที่มาของผลต่าง");
  expect(within(h1).getByRole("button", { name: "North · เลือกแคมเปญอื่น" })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2, name: "ที่มาของผลต่าง" })).toBeTruthy();
  expect(screen.queryByRole("group", { name: "ช่องทางโฆษณา" })).toBeNull();
  expect(document.querySelector(".cw-dx-source").textContent).toMatch(/Meta Ads · TEAMDEE/);
  const callout = () => document.querySelector(".cw-callout").textContent;
  expect(callout()).toMatch(/^แชทลดลง 6 ครั้ง/);
  expect(callout()).toMatch(/Ad North ลดลง 6 ครั้ง มากที่สุดในแคมเปญนี้/);
  fireEvent.click(within(screen.getByRole("table", { name: "ผลต่างแยกตามรายการ" })).getByRole("button", { name: "Ad North" }));
  expect(callout()).toMatch(/เป็นโฆษณาเดียวในชุดโฆษณานี้/);
  expect(document.querySelector(".cw-node").textContent).toMatch(/โฆษณา · ใช้งาน/);
  expect(screen.getByRole("table", { name: /^ผลงานของ / }).textContent).not.toContain("ค่าแอด");
});

/* 12 ธ.ค. 69 — เปรียบเทียบตามแบบ campaigns-compare: หัวบอกระดับ · หัวคอลัมน์มีสถานะและป้ายอ้างอิง · ภาพรวมมีตัวเลขหลักและสรุปการตั้งค่าที่ต่าง */
it("lays out compare like the chosen mockup", () => {
  view();
  for (const name of ["North", "South"]) fireEvent.click(screen.getByRole("checkbox", { name: "เลือก " + name + " เพื่อเทียบ" }));
  click("เปรียบเทียบ 2 รายการ");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("เปรียบเทียบแคมเปญ");
  expect(screen.queryByRole("group", { name: "ช่องทางโฆษณา" })).toBeNull();
  const table = screen.getByRole("table", { name: "เปรียบเทียบรายการ" });
  const heads = within(table).getAllByRole("columnheader");
  expect(heads[1].textContent).toMatch(/อ้างอิง.*North.*ใช้งาน/);
  expect(heads[1].textContent).not.toContain("เปิด");
  expect(within(heads[2]).getByRole("button", { name: "ใช้เป็นฐาน" })).toBeTruthy();
  const rows = within(table).getAllByRole("rowheader").map((th) => th.textContent);
  expect(rows.slice(0, 4)).toEqual(["ต้นทุนต่อแชทใช้ไป ÷ แชท", "แชท", "ใช้ไป", "CTR ลิงก์"]);
  expect(table.textContent).not.toContain("ข้อมูลทั่วไป");
  expect(table.textContent).toMatch(/การตั้งค่า(ต่างกัน \d+ จาก \d+ ค่า|เหมือนกันทั้ง \d+ ค่า)/);
  click("ดูการตั้งค่าทั้งหมด");
  expect(btn("การตั้งค่า").getAttribute("aria-pressed")).toBe("true");
});

/* 12 ธ.ค. 69 — ประวัติตามแบบ campaigns-history: รายการขึ้นด้วยสิ่งที่เปลี่ยน · ค่าเดิม → ใหม่ · กล่องรายละเอียดบอก % */
it("lays out history like the chosen mockup", async () => {
  ads = {
    cards: [],
    source: "meta_pilot",
    pilot: { status: "ready", loadedAt: "2026-12-11" },
    connections: [{ id: "live", brand_id: "b_td", provider: "google", currency: "USD" }],
  };
  const row = { connection_id: "live", object_id: "1", campaign_id: "1", object_name: "Search US", level: "campaign" };
  fetchSettings.mockResolvedValue([{ ...row, observed_at: "2026-12-02T02:00:00Z", settings: { daily_budget: 40 } }, {
    ...row,
    observed_at: "2026-12-04T02:00:00Z",
    settings: { daily_budget: 50 },
  }]);
  view();
  fireEvent.click(await screen.findByRole("button", { name: "ดูการตั้งค่าแคมเปญ Search US" }));
  await inDialog().findByText("$50.00");
  click("ประวัติการเปลี่ยนแปลง");
  await screen.findAllByText(/\$40\.00/);
  const entry = document.querySelector(".cw-entry");
  const what = entry.querySelector(".cw-entry-what").textContent;
  expect(entry.textContent.startsWith(what)).toBe(true);
  expect(entry.textContent).toMatch(/Search US.*\$40\.00 → \$50\.00/);
  const change = document.querySelector(".cw-change");
  expect(change.textContent).toContain(what);
  expect(change.textContent).toMatch(/\$40\.00.*\$50\.00.*\+25(\.0)?%/);
  expect(screen.queryByRole("button", { name: "ประวัติ" })).toBeNull();
});

/* 12 ธ.ค. 69 — มุมมองที่บันทึกตามแบบ campaigns-saved-views: แบ่งกลุ่มปักหมุด/อื่น · บรรทัดรองบอกหน้า ช่องทาง ช่วงวัน · คำสั่งอื่นอยู่ใน ⋯ */
it("lists saved views like the chosen mockup", () => {
  view();
  for (const [name, pinned] of [["งบวันนี้ของฉัน", true], ["ไว้ดูทีหลัง", false]]) {
    click("บันทึกมุมมอง");
    fireEvent.change(inDialog().getByLabelText("ชื่อมุมมอง"), { target: { value: name } });
    if (!pinned) fireEvent.click(inDialog().getByRole("checkbox", { name: "ปักหมุดทางลัด" }));
    fireEvent.click(inDialog().getByRole("button", { name: "บันทึก" }));
  }
  click(/^มุมมอง/);
  const dialog = inDialog();
  const groups = dialog.getAllByRole("list").map((l) => l.getAttribute("aria-label"));
  expect(groups).toEqual(["ปักหมุด 1", "มุมมองอื่น 1"]);
  const first = dialog.getByRole("button", { name: /^งบวันนี้ของฉัน/ });
  expect(first.textContent).toMatch(/แคมเปญ · ทุกช่องทาง · 7 วันล่าสุด/);
  expect(dialog.queryByRole("button", { name: "แก้ชื่อ งบวันนี้ของฉัน" })).toBeNull();
  const more = dialog.getByRole("button", { name: "จัดการ งบวันนี้ของฉัน" });
  expect(more.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(more);
  expect(more.getAttribute("aria-expanded")).toBe("true");
  expect(dialog.getByRole("button", { name: "แก้ชื่อ งบวันนี้ของฉัน" })).toBeTruthy();
  expect(dialog.getByText(/แถบด้านบนแสดงได้ครั้งละ 3 มุมมอง/)).toBeTruthy();
});

/* 12 ธ.ค. 69 — ควรตรวจตามแบบ campaigns-review: ช่วงวันใต้หัว · เกณฑ์/วันบนหัว · ตัวกรองข้างช่องทาง · ตารางบอกช่วงก่อน/ล่าสุด + ธงเข้าเกณฑ์ */
it("lays out review like the chosen mockup", () => {
  view();
  click(/ควรตรวจ 6/);
  const head = document.querySelector(".cx-topbar");
  expect(within(head).getByRole("heading", { level: 1 }).textContent).toBe("รายการที่ควรตรวจ");
  expect(head.textContent).toMatch(/เทียบกับ .+ · ไม่รวมวันนี้/);
  expect(within(head).getByRole("button", { name: "ตั้งเกณฑ์" })).toBeTruthy();
  expect(within(head).getByRole("button", { name: /จำนวนวันต่อช่วง/ })).toBeTruthy();
  expect(within(head).queryByRole("button", { name: "ประวัติ" })).toBeNull();
  const controls = document.querySelector(".cg-page-controls");
  expect(within(controls).getByRole("button", { name: /ระดับที่ตรวจ/ })).toBeTruthy();
  expect(within(controls).getByRole("button", { name: /กรองตามเกณฑ์/ })).toBeTruthy();
  const callout = document.querySelector(".cw-review-callout");
  expect(callout.textContent).toMatch(/ใช้ไป(ลดลง|เพิ่มขึ้น|คงเดิม)/);
  expect(callout.textContent).not.toContain("ค่าแอด");
  const table = screen.getByRole("table", { name: /^ผลงานของ / });
  const heads = within(table).getAllByRole("columnheader").map((th) => th.textContent);
  expect(heads[1]).toMatch(/ช่วงก่อน$/);
  expect(heads[2]).toMatch(/ล่าสุด$/);
  expect(heads[3]).toBe("เปลี่ยนแปลง");
  expect(within(table).getAllByRole("rowheader").some((th) => th.textContent.includes("(เข้าเกณฑ์)"))).toBe(true);
});
it("opens the existing history for the exact Optimize account and observation", async () => {
  const observation = { account: "live", campaign: "1", at: "2026-12-04T02:00:00Z" };
  const connections = ["live","other"].map(id=>({id,brand_id:"b_td",provider:"google",currency:"USD"}));
  ads = { cards: [], source: "meta_pilot", pilot: { status:"ready" }, connections };
  fetchSettings.mockResolvedValue(connections.flatMap(({id}) => [2,4,6].map((day) => ({
    connection_id:id, object_id:"1",campaign_id:"1",level:"campaign",object_name:id,
    observed_at:"2026-12-0"+day+"T02:00:00Z",settings:{daily_budget:day*10},
  }))));
  render(<MemoryRouter initialEntries={[{ pathname:"/mkt/campaigns", state:{observation} }]}><CampaignsView /></MemoryRouter>);
  await screen.findByText("$20.00");
  expect(screen.getByText(/ประวัติที่พบ · 1/)).toBeTruthy();
  const evidence = within(screen.getByText("$20.00").closest("article"));
  expect(evidence.getByText("$40.00")).toBeTruthy();
  expect(evidence.getByRole("heading", {name: "live"})).toBeTruthy();
  expect(evidence.queryByText("$60.00")).toBeNull();
  expect(screen.getByText("ก่อนและหลัง 7 วัน")).toBeTruthy();
});
