// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { readSession } from "../src/modules/marketing/ui/useReportFilters.js";
import { readContext } from "../src/modules/marketing/campaigns/campaignNavigation.js";
import { cleanView } from "../src/modules/marketing/campaigns/campaignPreferences.js";
import { factsToAdCards } from "../src/modules/marketing/ads/adsFacts.js";
import { addDays } from "../src/modules/marketing/optimize/optimizeAnalysis.js";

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
// Explicit measurements of zero keep both 3-day windows complete in the positive signal tests.
const idleDay = (name, day) => {
  const card = make(name, day, 0);
  return { ...card, metrics: { ...card.metrics, spend: 0, impressions: 0, clicks: 0, link_clicks: 0, reach: 0 } };
};
const cards = ["North", "South"].flatMap((n) => [
  idleDay(n, "2026-12-05"), make(n, "2026-12-06", 12), idleDay(n, "2026-12-07"),
  idleDay(n, "2026-12-08"), make(n, "2026-12-09", 6), make(n, "2026-12-10", 0),
]);
const mock = { source: "mock", cards, mockFallback: true };
let ads = mock;
const fetchSettings = vi.fn();
vi.mock(
  "../src/modules/marketing/useMkt.jsx",
  () => ({ useApp: () => ({ data, brandFilter: "all", inBrandScope: () => true, currentUser: { id: "tester" } }) }),
);
vi.mock(
  "../src/foundation/data/apiClient.js",
  () => ({ apiClient: { ads: { settingSnapshots: (...args) => fetchSettings(...args), syncCoverage: async () => [] } } }),
);
vi.mock("../src/modules/marketing/ads/useAdsData.js", () => ({ useAdsData: () => ads }));
vi.mock("../src/modules/marketing/ads/AdsSourceControl.jsx", () => ({ AdsSourceNotice: () => null }));
vi.mock("../src/modules/marketing/creatives/CreativeMedia.jsx", () => ({ CreativeMedia: () => null }));
const { apiClient } = await import("../src/foundation/data/apiClient.js");
const { CampaignsView } = await import("../src/modules/marketing/campaigns/CampaignsView.jsx");
function NavigationProbe() {
  const { search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="query">{search}</output>
      <button onClick={() => navigate(-1)}>Browser Back</button>
    </>
  );
}
const currentParams = () => new URLSearchParams(screen.getByTestId("query").textContent);
const viewWithHistory = (query) => render(
  <MemoryRouter initialEntries={["/mkt/campaigns?period=yesterday", "/mkt/campaigns?" + query]}>
    <CampaignsView />
    <NavigationProbe />
  </MemoryRouter>,
);
const view = (period = "7d") =>
  render(
    <MemoryRouter initialEntries={["/mkt/campaigns?period=" + period]}>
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
  click("มุมมอง");
  click("บันทึกมุมมองปัจจุบัน");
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
  for (const name of ["North", "South"]) {
    fireEvent.click(screen.getByRole("checkbox", { name: "เลือก " + name + " เพื่อเทียบ" }));
  }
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
it.each([true, false])("starts compact reports at the top and restores Back without moving desktop (%s)", (compact) => {
  const scroll = vi.fn();
  vi.stubGlobal("scrollTo", scroll);
  vi.stubGlobal("scrollY", 950);
  vi.stubGlobal("matchMedia", (media) => ({ media, matches: compact && media.includes("max-width"), addEventListener() {}, removeEventListener() {} }));
  try {
    viewWithHistory("period=7d");
    for (const name of ["North", "South"]) {
      fireEvent.click(screen.getByRole("checkbox", { name: "เลือก " + name + " เพื่อเทียบ" }));
    }
    click("เปรียบเทียบ 2 รายการ");
    click("การตั้งค่า");
    scroll.mockClear();
    click("ดูประวัติรายการที่เลือก");
    expect(currentParams().get("panel")).toBe("history");
    if (compact) expect(scroll).toHaveBeenLastCalledWith(0, 0);
    else expect(scroll).not.toHaveBeenCalled();
    scroll.mockClear();
    click("Browser Back");
    expect(currentParams().get("panel")).toBe("compare");
    if (compact) expect(scroll).toHaveBeenLastCalledWith(0, 950);
    else expect(scroll).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("keeps only a valid peer from the selected list in both links and saved views", () => {
  const selection = { page: "compare", ids: ["A", "B", "C", "A", "D", "E"] };
  for (const peer of ["D", "A", "E", "foreign", 3, null]) {
    const route = { ...selection, peer };
    const saved = cleanView({ route, filters: {} }).route;
    for (const result of [saved, readContext(route)]) {
      expect(result.ids).toEqual(["A", "B", "C", "D"]);
      expect(result.peer).toBe(peer === "D" ? "D" : undefined);
    }
  }
});
it.each([3, 4])("restores the phone peer, its numbers and the swapped base with %i items", (count) => {
  const names = ["North", "South", "East", "West"].slice(0, count);
  ads = { ...mock, cards: names.map((name, i) => make(name, "2026-12-09", i + 1)) };
  vi.stubGlobal("matchMedia", (media) => ({
    media, matches: media === "(max-width: 680px)", addEventListener() {}, removeEventListener() {},
  }));
  try {
    const first = viewWithHistory("period=7d");
    for (const name of names) fireEvent.click(screen.getByRole("checkbox", { name: "เลือก " + name + " เพื่อเทียบ" }));
    click("เปรียบเทียบ " + count + " รายการ");
    click("รายการที่เทียบ");
    fireEvent.click(screen.getAllByRole("option").at(-1));
    const pair = () => Array.from(document.querySelectorAll(".cd-phone-compare header > div:not(.cd-peer-actions) button"),
      (button) => button.textContent);
    const costs = () => Array.from(document.querySelectorAll(".cd-phone-compare dl > div:first-child dd"),
      (cell) => cell.firstChild.textContent).slice(0, 2);
    const chosen = [names[0], names.at(-1)];
    const values = ["฿200.00", count === 3 ? "฿66.67" : "฿50.00"];
    expect(pair()).toEqual(chosen);
    expect(costs()).toEqual(values);
    const link = currentParams().toString();
    click("มุมมอง");
    click("บันทึกมุมมองปัจจุบัน");
    fireEvent.change(inDialog().getByLabelText("ชื่อมุมมอง"), { target: { value: "คู่ที่เลือก" } });
    fireEvent.click(inDialog().getByRole("button", { name: "บันทึก" }));
    first.unmount();
    const restored = viewWithHistory(link);
    expect(pair()).toEqual(chosen);
    expect(costs()).toEqual(values);
    click("ใช้เป็นฐาน");
    const swapped = currentParams().toString();
    restored.unmount();
    viewWithHistory(swapped);
    expect(pair()).toEqual([...chosen].reverse());
    expect(costs()).toEqual([...values].reverse());
    click("คู่ที่เลือก");
    expect(pair()).toEqual(chosen);
    click("นำ " + names.at(-1) + " ออก");
    expect(pair()).toEqual(names.slice(0, 2));
    expect(JSON.parse(currentParams().get("context")).peer).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
  }
});
it("marks a review, undoes it and drills into the same campaign breakdown", () => {
  view("custom&from=2026-12-08&to=2026-12-10");
  click("Optimize แอด");
  click("เจาะลึก");
  click("เข้าเกณฑ์ทีม 2 แคมเปญ · 6 สัญญาณ");
  click("ตรวจแล้ว ดูรายการถัดไป");
  expect(btn(/ตรวจแล้ว 1/)).toBeTruthy();
  expect(btn("เข้าเกณฑ์ทีม 1 แคมเปญ · 3 สัญญาณ")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("South");
  click("ตั้งเกณฑ์");
  expect(inDialog().getByText(/เข้าเกณฑ์ทีม 1 แคมเปญ · 3 สัญญาณ/)).toBeTruthy();
  click("ยกเลิก");
  click("เลิกทำ");
  expect(btn("เข้าเกณฑ์ทีม 2 แคมเปญ · 6 สัญญาณ")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /ตรวจแล้ว 1/ })).toBeNull();
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("North");
  click("แยกผลต่างทั้งแคมเปญ");
  expect(screen.getByRole("table", { name: "ผลต่างแยกตามรายการ" })).toBeTruthy();
  click("เรียงตามผลต่าง");
  expect(btn("เรียงตามผลต่าง").getAttribute("aria-pressed")).toBe("true");
});
it("keeps a reviewed campaign and its undo action when clearing search or switching channel", () => {
  view("custom&from=2026-12-08&to=2026-12-10&panel=optimize&q=North");
  click("เจาะลึก");
  click("ตรวจแล้ว");
  click("ล้างคำค้นในตาราง");
  expect(btn("ตรวจแล้ว 1")).toBeTruthy();
  expect(btn("เข้าเกณฑ์ทีม 1 แคมเปญ · 3 สัญญาณ")).toBeTruthy();
  click("Meta Ads");
  click("ตรวจแล้ว 1");
  expect(document.querySelector(".ox-identity .ox-badge").textContent).toBe("ตรวจแล้ว");
  expect(document.querySelector(".ox-item[aria-pressed=true] .ox-badge").textContent).toBe("ตรวจแล้ว");
  click("เลิกทำ");
  expect(document.querySelector(".ox-identity .ox-badge").textContent).not.toBe("ตรวจแล้ว");
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("North");
  expect(btn("เข้าเกณฑ์ทีม 2 แคมเปญ · 6 สัญญาณ")).toBeTruthy();
});
it("dismisses a settings dialog to the original breakdown and goes back to Optimize in one step", () => {
  viewWithHistory("period=custom&from=2026-12-08&to=2026-12-10&panel=optimize&q=North");
  click("เจาะลึก");
  click("แยกผลต่างทั้งแคมเปญ");
  const breakdown = currentParams().toString();
  click("ดูการตั้งค่า");
  click("เปิดการตั้งค่า Set North");
  click("เปิดการตั้งค่า Ad North");
  click("Browser Back");
  expect(inDialog().getByRole("heading", { name: "Set North" })).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(currentParams().toString()).toBe(breakdown);
  click("กลับ Optimize แอด");
  expect(currentParams().get("panel")).toBe("optimize");
  expect(screen.getByLabelText("ค้นหาในตาราง").value).toBe("North");
});
it("can change the date in results and close settings without adding a duplicate browser history entry", () => {
  viewWithHistory("period=7d&q=North");
  click("ดูการตั้งค่าแคมเปญ North");
  click("แคมเปญถัดไป");
  tab("ผลลัพธ์");
  click(/7 วันล่าสุด/);
  fireEvent.click(screen.getByRole("radio", { name: "14 วันล่าสุด" }));
  click("ใช้ช่วงนี้");
  click("ปิดรายละเอียด กลับตาราง");
  expect(currentParams().get("period")).toBe("14d");
  expect(currentParams().get("q")).toBe("North");
  click("Browser Back");
  expect(currentParams().get("period")).toBe("yesterday");
  expect(screen.queryByRole("dialog")).toBeNull();
});
it.each(["open=North", "c=missing"])("closes a direct settings link in place (%s)", (detail) => {
  viewWithHistory("period=7d&panel=optimize&" + detail);
  expect(screen.getByRole("dialog")).toBeTruthy();
  click(/^ปิดรายละเอียด/);
  expect(currentParams().get("panel")).toBe("optimize");
  expect(currentParams().has("open")).toBe(false);
  expect(currentParams().has("c")).toBe(false);
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("shows the affected ad even when the campaign is flat and follows review, undo and filtering", () => {
  const ad = (name, id, day, n) => ({
    ...make(name, day, n), id:name + id + day, ad_id:id, creative:id, result_event:"lead",
  });
  ads = { ...mock, cards: ["North","South"].flatMap((name) => [
    ad(name, name + " A", "2026-12-09",70), ad(name, name + " B", "2026-12-09",35),
    ad(name, name + " A", "2026-12-10",49), ad(name, name + " B", "2026-12-10",56),
  ]) };
  viewWithHistory("period=yesterday&panel=optimize");
  click("เจาะลึก");
  const guide = () => screen.getByRole("region", {name:"รายการแนะนำ"});
  expect(guide().textContent).toMatch(/North.*โฆษณา.*Lead 70 → 49.*North A/);
  expect(guide().textContent).not.toContain("South");
  fireEvent.click(within(guide()).getByRole("button"));
  expect(currentParams().get("panel")).toBe("breakdown");
  expect(document.querySelector(".cw-node h2").textContent).toBe("North A");
  click("กลับ Optimize แอด");
  click("ตรวจแล้ว ดูรายการถัดไป");
  expect(guide().textContent).toContain("South A");
  click("เลิกทำ");
  expect(guide().textContent).toContain("North A");
  fireEvent.change(screen.getByLabelText("ค้นหาในตาราง"), {target:{value:"South"}});
  expect(guide().textContent).toContain("South A");
  click("ตรวจแล้ว");
  expect(screen.queryByRole("region", {name:"รายการแนะนำ"})).toBeNull();
  expect(screen.getByText("ตรวจครบทุกงานในรายการนี้แล้ว")).toBeTruthy();
});

it("reopens a campaign if an ad deteriorates under the same rules while its sibling offsets the entire loss", () => {
  const period = "yesterday&panel=optimize&context=" + encodeURIComponent(JSON.stringify({mode:"analysis"}));
  const snapshot = (leads) => {
    const ad = (id, day, n) => ({ ...make("North", day, n), id: id + day, ad_id: id, creative: id });
    ads = { ...mock, cards: [
      ad("A", "2026-12-09", 70), ad("B", "2026-12-09", 35),
      ad("A", "2026-12-10", leads), ad("B", "2026-12-10", 105 - leads),
    ] };
    return view(period);
  };
  const first = snapshot(49);
  expect(document.querySelector(".cd-signals").textContent).toContain("70 → 49");
  click("ตรวจแล้ว");
  first.unmount();
  const same = snapshot(49);
  expect(btn("ตรวจแล้ว 1")).toBeTruthy();
  same.unmount();
  snapshot(7);
  expect(document.querySelector(".cd-signals").textContent).toContain("70 → 7");
  expect(btn("เข้าเกณฑ์ทีม 1 แคมเปญ · 1 สัญญาณ")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "ตรวจแล้ว 1" })).toBeNull();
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
  expect(fetchSettings).toHaveBeenCalledTimes(2);
  expect(fetchSettings.mock.calls[1][0].since).toBe("2026-05-25");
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
  expect(tools).toEqual(["มุมมอง"]);
  expect(btn("Optimize แอด")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /เปรียบเทียบ/ })).toBeNull();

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
  window.matchMedia = (query) => ({
    matches: query === "(max-width: 680px)",
    media: query,
    addEventListener() {},
    removeEventListener() {},
  });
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
    expect([...cards[0].querySelectorAll("dt")].map((d) => d.textContent)).toEqual([
      "งบต่อวัน",
      "ใช้ไป",
      "แชท",
      "ต้นทุนต่อแชท",
      "CTR ลิงก์",
    ]);
    expect(cards[0].textContent).toContain("ใช้งาน");
    // ตัวเลือกเรียง: เปลี่ยนเป็นชื่อ แล้วสลับทิศ
    expect(screen.queryByRole("button", { name: /^เรียงตาม/ })).toBeNull();
    click("ตัวกรอง");
    fireEvent.click(screen.getByRole("button", { name: /^เรียงตาม/ }));
    fireEvent.click(screen.getByRole("option", { name: "เรียงตามชื่อ" }));
    const names = () =>
      within(screen.getByRole("list", { name: "รายการแคมเปญ" })).getAllByRole("button", { name: /^ดูการตั้งค่าแคมเปญ / }).map((
        b,
      ) => b.textContent);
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
  view("custom&from=2026-12-08&to=2026-12-10");
  click("Optimize แอด");
  click("เจาะลึก");
  click("แยกผลต่างทั้งแคมเปญ");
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
  fireEvent.click(
    within(screen.getByRole("table", { name: "ผลต่างแยกตามรายการ" })).getByRole("button", { name: "Ad North" }),
  );
  expect(callout()).toMatch(/เป็นโฆษณาเดียวในชุดโฆษณานี้/);
  expect(document.querySelector(".cw-node").textContent).toMatch(/โฆษณา · ใช้งาน/);
  expect(screen.getByRole("table", { name: /^ผลงานของ / }).textContent).not.toContain("ค่าแอด");
});

/* 12 ธ.ค. 69 — เปรียบเทียบตามแบบ campaigns-compare: หัวบอกระดับ · หัวคอลัมน์มีสถานะและป้ายอ้างอิง · ภาพรวมมีตัวเลขหลักและสรุปการตั้งค่าที่ต่าง */
it("lays out compare like the chosen mockup", () => {
  view();
  for (const name of ["North", "South"]) {
    fireEvent.click(screen.getByRole("checkbox", { name: "เลือก " + name + " เพื่อเทียบ" }));
  }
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
    click("มุมมอง");
    click("บันทึกมุมมองปัจจุบัน");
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
  expect(dialog.getByText(/แถบบนแสดงได้ 3 มุมมอง/)).toBeTruthy();
});

it("combines all 6 rule hits into two campaigns with a shared date picker and a distinct diagnosis", () => {
  view("custom&from=2026-12-08&to=2026-12-10");
  click("Optimize แอด");
  click("เจาะลึก");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("แคมเปญ");
  expect(document.querySelectorAll(".drp")).toHaveLength(1);
  expect(document.querySelector(".cd-summary").textContent).toMatch(/8–10 ธ.ค. เทียบ 5–7 ธ.ค./);
  expect(btn("เข้าเกณฑ์ทีม 2 แคมเปญ · 6 สัญญาณ")).toBeTruthy();
  expect(btn("ระดับที่เข้าเกณฑ์")).toBeTruthy();
  expect(btn("เหตุผลที่เข้าเกณฑ์")).toBeTruthy();
  expect(document.querySelectorAll(".cd-signals section")).toHaveLength(3);
  expect(document.querySelector(".cd-signals summary").textContent).toBe("เข้าเกณฑ์ทีม 1 แคมเปญ · 3 สัญญาณ");
  expect(document.querySelector(".cw-entry .cd-hit").textContent).toBe("3 สัญญาณ · ฐานน้อย");
  expect(document.querySelector(".cd-signals").textContent).toContain("12 → 6");
  expect(document.querySelector(".cd-signals").textContent).toContain("ฐานต่ำกว่า 10");
  click("ตั้งเกณฑ์");
  expect(inDialog().getByText(/เข้าเกณฑ์ทีม 2 แคมเปญ · 6 สัญญาณ/)).toBeTruthy();
  fireEvent.change(inDialog().getByLabelText("ผลลัพธ์ขั้นต่ำในช่วงก่อน"), { target: { value: "13" } });
  expect(inDialog().getByText(/เข้าเกณฑ์ทีม 0 แคมเปญ · 0 สัญญาณ/)).toBeTruthy();
  click("ใช้เกณฑ์");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByRole("button", { name: /^เข้าเกณฑ์ทีม/ })).toBeNull();
});
it("warns about a low-volume ad even if the combined campaign has enough results", () => {
  ads = { ...mock, cards: cards.map((card) => ({ ...card, campaign: "Multi", campaign_id: "multi" })) };
  view("custom&from=2026-12-08&to=2026-12-10&panel=optimize");
  click("เจาะลึก");
  expect(document.querySelector(".cw-entry").textContent).toContain("5 สัญญาณ · ฐานน้อยในบางรายการ");
});
it("previews and applies criteria in the same filtered queue", () => {
  ads = { ...mock, cards: cards.map((card) =>
    card.campaign === "South" && card.fact_date === "2026-12-09" ? make("South", card.fact_date, 12) : card
  ) };
  view("custom&from=2026-12-08&to=2026-12-10&panel=optimize");
  click("เจาะลึก");
  expect(btn("เข้าเกณฑ์ทีม 2 แคมเปญ · 6 สัญญาณ")).toBeTruthy();
  click("เหตุผลที่เข้าเกณฑ์");
  fireEvent.click(screen.getByRole("option", { name: "ผลลัพธ์ลดลง" }));
  expect(btn("เข้าเกณฑ์ทีม 1 แคมเปญ · 3 สัญญาณ")).toBeTruthy();
  click("ตั้งเกณฑ์");
  expect(inDialog().getByText(/เข้าเกณฑ์ทีม 1 แคมเปญ · 3 สัญญาณ/)).toBeTruthy();
  click("ใช้เกณฑ์");
  expect(btn("เข้าเกณฑ์ทีม 1 แคมเปญ · 3 สัญญาณ")).toBeTruthy();
});
it("keeps only the two calendar windows in the breakdown and displays the full-day cutoff in the report", async () => {
  vi.setSystemTime(new Date("2026-12-14T12:00:00+07:00"));
  view("mtd&panel=optimize");
  click("เจาะลึก");
  const shown = () => document.querySelector(".drp-trigger").textContent;
  expect(shown()).toMatch(/1 – 13 ธ.ค./);
  click("ดูการตั้งค่า");
  tab("ผลลัพธ์");
  expect(inDialog().getByRole("button", { name: /1 – 13 ธ.ค./ })).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  click("แยกผลต่างทั้งแคมเปญ");
  fireEvent.click(screen.getByText("ดูตัวเลขรายวัน"));
  const table = await within(document.querySelector(".cw-days")).findByRole("table");
  const dates = [...table.querySelectorAll("tbody th")].map((th) => th.textContent);
  expect(dates).toHaveLength(26);
  expect(dates.slice(12, 14)).toEqual(["13 พ.ย.", "1 ธ.ค."]);
  expect(table.textContent).not.toContain("เว้นวันเปลี่ยน");
  click("กลับ Optimize แอด");
  click("ตาราง");
  expect(shown()).toMatch(/1 – 14 ธ.ค./);
});
it("shows 70 and 50 raw results across 7 and 5 days without a trend, signal or delta in any panel", () => {
  ads = { ...mock, cards: Array.from({ length: 12 }, (_, i) => make("Daily", addDays("2026-11-27", i), 10)) };
  view("7d&panel=optimize");
  click("เจาะลึก");
  expect(screen.getByText("พบข้อมูล 5 จาก 7 วัน")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^เข้าเกณฑ์ทีม/ })).toBeNull();
  click("ดูการตั้งค่า");
  tab("ผลลัพธ์");
  expect(inDialog().getByRole("tabpanel").textContent).toContain("5/7 วัน");
  expect(document.querySelector(".cx-metrics").textContent).not.toMatch(/[▲▼]/);
  click(/^ปิดรายละเอียด/);
  click("แยกผลต่างทั้งแคมเปญ");
  const output = screen.getByRole("article");
  expect(output.textContent).toMatch(/7\/7 วัน.*5\/7 วัน/);
  expect(output.textContent).not.toMatch(/ลดลง 20|ยอดเท่าเดิม|28\.6%/);
  const tree = screen.getByRole("table", { name: "ผลต่างแยกตามรายการ" });
  expect(tree.querySelector("tbody tr").textContent).toMatch(/70.*50.*—/);
  expect(document.querySelector(".cw-equation")).toBeNull();
});
it.each([
  ["2026-11-01", "2026-12-10", "2026-10-01", 71, /ช่วงเทียบซ้อนกัน/],
  ["2026-03-01", "2026-03-31", "2026-02-01", 59, /จำนวนวันไม่เท่ากัน/],
])("does not compare full but mismatched calendar windows from %s", (from, to, start, count, reason) => {
  vi.setSystemTime(new Date(addDays(to, 1) + "T12:00:00+07:00"));
  ads = { ...mock, cards: Array.from({ length: count }, (_, i) => make("Calendar", addDays(start, i), i < 31 ? 10 : 2)) };
  view("custom&from=" + from + "&to=" + to + "&compare=lastMonth&panel=optimize");
  click("เจาะลึก");
  expect(screen.queryByRole("button", { name: /^เข้าเกณฑ์ทีม/ })).toBeNull();
  click("แยกผลต่างทั้งแคมเปญ");
  expect(screen.getByRole("article").textContent).toMatch(reason);
  expect(document.querySelector(".cw-equation")).toBeNull();
  expect([...document.querySelectorAll(".cw-pair tbody td:last-child")].every((td) => td.textContent === "—")).toBe(true);
});
it("labels only the actual change day in history", async () => {
  const row = { connection_id: "acct", campaign_id: "11", object_id: "11", object_name: "Same", level: "campaign" };
  ads = {
    source: "meta_pilot", cards: [], pilot: { status: "ready" },
    connections: [{ id: "acct", brand_id: "b_td", provider: "meta", currency: "THB" }],
  };
  fetchSettings.mockResolvedValue([1, 3].map((day) => ({
    ...row, observed_at: "2026-12-0" + day + "T02:00:00Z", settings: { daily_budget: day * 100 },
  })));
  view("7d&panel=history");
  fireEvent.click(await screen.findByText("ดูตัวเลขรายวัน"));
  const table = await within(document.querySelector(".cw-days")).findByRole("table");
  expect(table.querySelectorAll("tbody tr")).toHaveLength(15);
  expect(within(table).getByText(/เว้นวันเปลี่ยน/).textContent).toBe("3 ธ.ค. · เว้นวันเปลี่ยน");
});
it("shows the last full day without overwriting a custom selection ending today", () => {
  view("custom&from=2026-12-01&to=2026-12-11&panel=optimize");
  click("เจาะลึก");
  click(/กำหนดเอง · 1 – 10 ธ.ค./);
  expect(document.querySelector(".drp-summary").textContent).toMatch(/1 – 11 ธ.ค./);
  click("ใช้ช่วงนี้");
  click("ตาราง");
  expect(btn(/กำหนดเอง · 1 – 11 ธ.ค./)).toBeTruthy();
});
it("keeps today's raw results without a full-day comparison even when a date flag is missing", () => {
  ads = { ...mock, cards: [make("Today", "2026-12-10", 10), make("Today", "2026-12-11", 1)] };
  view("today");
  click(/คอลัมน์ 7/);
  fireEvent.click(inDialog().getByRole("checkbox", { name: /แสดง %/ }));
  click("ใช้คอลัมน์");
  expect(document.querySelector(".cg-incomplete").textContent).toContain("ยังไม่เต็มวัน");
  expect(screen.getByRole("table").textContent).not.toContain("−90%");
  click("ดูการตั้งค่าแคมเปญ Today");
  tab("ผลลัพธ์");
  expect(inDialog().getByRole("tabpanel").textContent).toContain("ยังไม่เต็มวัน");
  expect(document.querySelector(".cx-metrics").textContent).not.toMatch(/[▲▼]/);
});
it.each([5, 7])("only compares peers with a full common period, even if no prior period exists (%i days)", (count) => {
  const schedule = (name, days, leads) => Array.from({ length: days }, (_, i) => make(name, addDays("2026-12-04", i), leads));
  ads = { ...mock, cards: [...schedule("North", 7, 10), ...schedule("South", count, 5)] };
  view("custom&from=2026-12-04&to=2026-12-10");
  for (const name of ["North", "South"]) fireEvent.click(screen.getByRole("checkbox", { name: "เลือก " + name + " เพื่อเทียบ" }));
  click("เปรียบเทียบ 2 รายการ");
  const matrix = screen.getByRole("table", { name: "เปรียบเทียบรายการ" });
  expect(matrix.textContent).toContain("฿20.00");
  expect(matrix.textContent).toContain("฿40.00");
  if (count === 7) {
    expect(matrix.textContent).toContain("+100%");
    expect(matrix.textContent).toContain("−50%");
  } else {
    expect(matrix.textContent).toContain("5/7 วัน");
    expect(matrix.textContent).not.toMatch(/[+−]\d+/);
    click("ใช้เป็นฐาน");
    expect(matrix.textContent).not.toMatch(/[+−]\d+/);
  }
});
it("flags a decline from five to four in the campaign list", () => {
  ads = { ...mock, cards: [make("Small", "2026-12-09", 5), make("Small", "2026-12-10", 4)] };
  view("yesterday&panel=optimize");
  click("เจาะลึก");
  const entry = document.querySelector(".cw-entry");
  expect(entry.textContent).toMatch(/ติดตาม.*5 → 4.*ฐานน้อย/);
  expect(entry.textContent).not.toContain("ควรตรวจ");
  const guide = screen.getByRole("region",{name:"รายการแนะนำ"});
  expect(guide.textContent).toMatch(/ติดตาม.*5 → 4.*ฐานน้อย/);
  expect(guide.textContent).not.toContain("เริ่มตรวจที่นี่");
});
it("warns about a small base in the queue even when team thresholds are not met", () => {
  ads = { ...mock, cards: [make("Small", "2026-12-09", 4), make("Small", "2026-12-10", 3)] };
  view("yesterday&panel=optimize");
  click("เจาะลึก");
  const entry = document.querySelector(".cw-entry");
  expect(entry.textContent).toContain("4 → 3");
  expect(entry.textContent).toContain("ฐานน้อย");
  expect(entry.textContent).not.toContain("สัญญาณ");
});
it.each([false, true])("distinguishes same-name campaigns by platform, account and result in comparison (phone %s)", (phone) => {
  const original = window.matchMedia;
  window.matchMedia = (query) => ({
    matches: phone && query === "(max-width: 680px)", addEventListener() {}, removeEventListener() {},
  });
  try {
    const card = make("Same", "2026-12-10", 4);
    ads = { ...mock, cards: [
      { ...card, connection_id: "a", account_id: "111", result_label: "แชท" },
      { ...card, id: "other", connection_id: "b", account_id: "222", source: "google", ad_platform: "Google Ads",
        brief: { channels: ["Google Ads"] }, result_label: "คอนเวอร์ชัน" },
    ] };
    view();
    for (const box of screen.getAllByRole("checkbox", { name: "เลือก Same เพื่อเทียบ" })) fireEvent.click(box);
    click("เปรียบเทียบ 2 รายการ");
    const headers = () => [...document.querySelectorAll(phone
      ? ".cd-phone-compare header > div:not(.cd-peer-actions)"
      : ".cw-matrix thead th:not(:first-child)")].map((el) => el.textContent);
    const [base, peer] = headers();
    expect([base, peer]).toEqual(expect.arrayContaining([
      expect.stringContaining("Meta Ads"),
      expect.stringContaining("Google Ads"),
    ]));
    expect(headers().join(" ")).not.toMatch(/111|222/);
    expect(headers().find((s) => s.includes("Meta Ads"))).toContain("แชท");
    expect(headers().find((s) => s.includes("Google Ads"))).toContain("คอนเวอร์ชัน");
    click("ใช้เป็นฐาน");
    expect(headers()[0]).toContain(peer.includes("Meta Ads") ? "Meta Ads" : "Google Ads");
  } finally {
    window.matchMedia = original;
  }
});
it("opens the existing history for the exact Optimize account and observation", async () => {
  const observation = { account: "live", campaign: "1", at: "2026-12-04T02:00:00Z" };
  const connections = ["live", "other"].map((id) => ({ id, brand_id: "b_td", provider: "google", currency: "USD" }));
  ads = { cards: [], source: "meta_pilot", pilot: { status: "ready" }, connections };
  fetchSettings.mockResolvedValue(connections.flatMap(({ id }) =>
    [2, 4, 6].map((day) => ({
      connection_id: id,
      object_id: "1",
      campaign_id: "1",
      level: "campaign",
      object_name: id,
      observed_at: "2026-12-0" + day + "T02:00:00Z",
      settings: { daily_budget: day * 10 },
    }))
  ));
  render(
    <MemoryRouter initialEntries={[{ pathname: "/mkt/campaigns", state: { observation } }]}>
      <CampaignsView />
    </MemoryRouter>,
  );
  await screen.findByText("$20.00");
  expect(screen.getByText(/ประวัติที่พบ · 1/)).toBeTruthy();
  const evidence = within(screen.getByText("$20.00").closest("article"));
  expect(evidence.getByText("$40.00")).toBeTruthy();
  expect(evidence.getByRole("heading", { name: "live" })).toBeTruthy();
  expect(evidence.queryByText("$60.00")).toBeNull();
  expect(screen.getByText("ก่อนและหลัง 7 วัน")).toBeTruthy();
});

const historyAccounts = ["A", "B"].map((id) => ({
  id, brand_id: "b_td", provider: "meta", currency: "THB", external_account_id: "acct-" + id,
}));
it("uses shared review state and a confirmed campaign-day, and logs an edit without touching ads", async () => {
  vi.stubGlobal("crypto",webcrypto);
  const state = { canWrite:true,lead:true,version:"v",rules:{min:10,cpl:20,leads:20,linkCpc:15},checks:[],actions:[] };
  apiClient.ads.optimizeBoard = vi.fn(async (_,action,input) => {
    if (action==="review") state.checks = [{ ...input, canUndo:true,name:"สมาชิก",at:"2026-12-11T03:00:00Z" }];
    if (action==="undo") state.checks = [];
    if (action==="log") state.actions = [{ ...input,id:"id",account:input.connection,canUndo:true,name:"สมาชิก",at:"2026-12-11T03:00:00Z" }];
    return {...state};
  });
  apiClient.ads.campaignOutcomes = vi.fn(async () => [{day:"2026-12-10",valid:true,source:"crm",quality:true,split:true,spend:200,
    record:{ version:"a",reference:"CRM-1",orders:2,new_orders:1,gross:500,new_gross:300,refunds:20,costs:125,qualified:3 }}]);
  try {
    ads = { source:"meta_pilot",pilot:{status:"ready"},connections:[{...historyAccounts[0],status:"connected",last_success_at:"2026-12-11T02:00:00Z"}],
      cards:cards.filter(c=>c.campaign==="North").map(c=>({...c,connection_id:"A",account_id:"acct-A",
        result_verified:true,result_event:"messaging_conversation_started_7d"})) };
    fetchSettings.mockResolvedValue([]);
    view("yesterday&panel=optimize");
    fireEvent.click(await screen.findByRole("button",{name:"เจาะลึก"}));
    await screen.findByText("บันทึกร่วมกับทีม");
    await waitFor(()=>expect(btn("ตรวจแล้ว").disabled).toBe(false));
    click("ตรวจแล้ว");
    await screen.findByText(/ตรวจโดย สมาชิก/);
    expect(state.checks[0].key).toMatch(/^[a-f0-9]{64}$/);
    expect(state.checks[0]).toMatchObject({ connection:"A",campaign:"North" });
    click("เลิกทำ");
    await screen.findByText("บันทึกร่วมกับทีม");
    expect(state.checks).toHaveLength(0);
    click(/คุ้มทุน/);
    await screen.findByText("฿155");
    expect(apiClient.ads.campaignOutcomes).toHaveBeenCalledWith("A","North","2026-12-10","2026-12-10",null);
    click("แก้ผลรายวัน");
    expect(inDialog().getByDisplayValue("CRM-1")).toBeTruthy();
    fireEvent.click(inDialog().getByRole("button",{name:"ยกเลิก"}));
    expect(apiClient.ads.campaignOutcomes).toHaveBeenCalledTimes(1);
    click("บันทึกการปรับ");
    fireEvent.change(inDialog().getByLabelText("สิ่งที่เปลี่ยน"),{target:{value:"ภาพใหม่"}});
    fireEvent.click(inDialog().getByRole("button",{name:"บันทึกให้ทีม"}));
    await screen.findByText("ดูบันทึกในประวัติ");
    expect(state.actions[0]).toMatchObject({account:"A",campaign:"North",kind:"creative",detail:"ภาพใหม่"});
  } finally {
    delete apiClient.ads.optimizeBoard;
    delete apiClient.ads.campaignOutcomes;
    vi.unstubAllGlobals();
  }
});
const version = (connection_id, day, daily_budget) => ({
  connection_id, campaign_id: "11", object_id: "11", object_name: "Same", level: "campaign",
  observed_at: "2026-12-" + day + "T02:00:00Z", settings: { daily_budget },
});
const histories = [
  version("A", "02", 50), version("A", "06", 60), version("B", "02", 210), version("B", "10", 310),
];
const changeFacts = Array.from({ length: 15 }, (_, i) => ({
  ...make("Same", addDays("2026-12-06", i - 7), i === 7 ? 500 : i < 7 ? 10 : 20),
  connection_id: "A", campaign_id: "11", currency: "THB", result_event: "messaging_conversation_started_7d",
}));
async function openObservation(snapshots, rows = changeFacts, connection = {}) {
  vi.setSystemTime(new Date("2026-12-14T12:00:00+07:00"));
  const lastSuccessAt = "2026-12-14T01:00:00Z";
  ads = {
    source: "meta_pilot", cards: rows, pilot: { status: "ready", summary: { lastSuccessAt } },
    connections: historyAccounts.map((c) => ({ ...c, status: "connected", last_success_at: lastSuccessAt, ...connection })),
  };
  fetchSettings.mockResolvedValue(snapshots);
  const observation = { account: "A", campaign: "11", at: histories[1].observed_at };
  view("mtd&panel=history&context=" + encodeURIComponent(JSON.stringify({ observation, detail: true })));
  await screen.findByText(/ประวัติที่พบ/);
  return screen.getByRole("article");
}
it("shows a rename as a record only even if both names are numbers", async () => {
  const article = await openObservation([
    { ...version("A", "02", 50), object_name: "100" }, { ...version("A", "06", 50), object_name: "200" },
  ]);
  expect(article.textContent).toContain("เปลี่ยนชื่อเท่านั้น");
  expect(article.textContent).not.toMatch(/ผลงานก่อนและหลัง|%/);
  expect(article.querySelector(".cw-days, .cw-plot, .cw-pair")).toBeNull();
});
it("uses 7 full days either side, ignoring the change day, unrelated accounts and later renames", async () => {
  const article = await openObservation([...histories, { ...version("A", "09", 60), object_name: "Renamed" }]);
  expect(article.querySelector(".cw-plot")).toBeTruthy();
  const rows = [...article.querySelectorAll(".cw-pair tbody tr")].map((tr) => tr.textContent);
  expect(rows[1]).toBe("แชท70140+100%");
  expect(rows[2]).toContain("฿20.00฿10.00−50%");
});
const withHeadline = (day, headline) => ({
  ...version("A", day), level: "ad", ad_group_id: "gSame", object_id: "aSame", settings: { headline },
});
it("uses whole-campaign totals for a single ad change opened from Optimize", async () => {
  const sibling = changeFacts.map((c) => ({
    ...c, id: "sibling-" + c.id, ad_id: "other", creative: "Other", metrics: { ...c.metrics, leads: 10 },
  }));
  const article = await openObservation([withHeadline("02", "old"), withHeadline("06", "new")], [...changeFacts, ...sibling]);
  expect(article.textContent).toContain("วัดทั้งแคมเปญ Same");
  expect(article.querySelector(".cw-pair").textContent).toContain("แชท140210+50%");
});
it.each([
  ["same sync", [withHeadline("02", "old"), withHeadline("06", "new")]],
  ["day +7", [withHeadline("02", "old"), withHeadline("13", "new")]],
  ["prior day", [version("A", "05", 55)]],
])("blocks attribution across the whole campaign despite the observation filter (%s)", async (_, extra) => {
  const article = await openObservation([...histories, ...extra]);
  expect(article.textContent).toContain("แยกผลของการปรับแต่ละจุดไม่ได้");
  expect(article.querySelector(".cw-plot")).toBeNull();
  expect(article.querySelector(".cw-change").textContent).toContain("%");
  expect(article.querySelector(".cw-pair").textContent).toContain("แชท70140—");
  expect(article.querySelector(".cw-pair").textContent).not.toMatch(/[+−]\d+%/);
});
it("checks overlaps again for the chosen duration without including the change day", async () => {
  const article = await openObservation([...histories, version("A", "13", 80)]);
  expect(article.textContent).toContain("แยกผลของการปรับแต่ละจุดไม่ได้");
  click("วันก่อนและหลัง");
  fireEvent.click(screen.getByRole("option", { name: "ก่อนและหลัง 3 วัน" }));
  expect(article.textContent).not.toContain("แยกผลของการปรับแต่ละจุดไม่ได้");
  expect(article.querySelector(".cw-pair").textContent).toContain("แชท3060+100%");
});
it.each([
  ["missing date", histories, changeFacts.slice(1), /6\/7 วัน.*7\/7 วัน/],
  ["unknown result unit", histories, changeFacts.map((c) => ({ ...c, result_event: null })), /ข้อมูลไม่ครบหรือยังไม่ยืนยัน/],
  ["unverified ChatGPT results", histories, changeFacts.map((c) => ({
    ...c, source: "openai", ad_platform: "ChatGPT Ads", result_verified: false, result_event: "lead_created", result_label: "Lead (pixel)",
  })), /ยืนยันชนิดผลลัพธ์ไม่ได้/, { provider: "openai" }],
  ["one day without an event", histories, changeFacts.map((c, i) => i ? c : { ...c, result_event: null }), /ข้อมูลไม่ครบหรือยังไม่ยืนยัน/],
  ["stale account", histories, changeFacts, /ข้อมูลไม่ครบหรือยังไม่ยืนยัน/, { status: "error" }],
  ["changed currency", histories, changeFacts.map((c, i) => i > 7 ? { ...c, currency: "USD" } : c), /สกุลเงินเปลี่ยน/],
  ["changed daily event", histories, changeFacts.map((c, i) => i > 7 ? { ...c, result_event: "lead" } : c), /ตัววัด.*เทียบไม่ได้/],
  ["changed event setting", histories.slice(0, 2).map((s, i) => ({
    ...s, settings: { event: i ? "lead" : "chat" },
  })), changeFacts, /ตัววัด.*เทียบไม่ได้/],
])("keeps the daily evidence without claiming a measured effect for %s", async (_, snapshots, rows, reason, connection) => {
  const article = await openObservation(snapshots, rows, connection);
  expect(article.textContent).toMatch(reason);
  expect(article.querySelector(".cw-plot")).toBeNull();
  expect(article.querySelector(".cw-days")).toBeTruthy();
  const changes = [...article.querySelectorAll(".cw-pair tbody tr td:last-child")];
  expect(changes.length).toBeGreaterThan(2);
  expect(changes.every((td) => td.textContent === "—")).toBe(true);
});
it("matches budgets, status and results to the connection when the Meta name and ID are identical", async () => {
  const facts = historyAccounts.map(({ id }, i) => ({
    connection_id: id, level: "ad", campaign_id: "11", campaign_name: "Same", ad_id: "77",
    fact_date: "2026-12-10", spend: i ? 900 : 100, leads: 5,
  }));
  ads = {
    cards: factsToAdCards(facts, historyAccounts), source: "meta_pilot", pilot: { status: "ready" },
    connections: historyAccounts,
    metaBudgets: histories.map((r) => ({
      ...r, daily_budget: r.settings.daily_budget, effective_status: r.connection_id === "A" ? "ACTIVE" : "PAUSED",
    })),
  };
  fetchSettings.mockResolvedValue([]);
  view("mtd");
  const table = await screen.findByRole("table");
  expect(table.innerHTML).not.toMatch(/acct-A|acct-B/);
  const rows = Array.from(table.querySelectorAll("tbody tr"));
  expect(rows).toHaveLength(2);
  for (const [account, values] of [["acct-A", /ใช้งาน.*฿60.00.*฿100.00/], ["acct-B", /หยุดชั่วคราว.*฿310.00.*฿900.00/]]) {
    fireEvent.change(screen.getByLabelText("ค้นหาในตาราง"), { target: { value: account } });
    expect(table.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(table.textContent).toMatch(values);
  }
});
it("reopens a saved Optimize observation on the same account and date, even with identical campaign IDs", async () => {
  ads = { cards: [], source: "meta_pilot", pilot: { status: "ready" }, connections: historyAccounts };
  fetchSettings.mockResolvedValue(histories);
  const first = viewWithHistory("period=mtd&panel=optimize");
  fireEvent.click(await screen.findByRole("button",{name:"เจาะลึก"}));
  fireEvent.click(await screen.findByRole("button", { name: /บัญชี A.*ปรับ 6 ธ.ค./ }));
  expect(screen.getByRole("article").textContent).toContain("บัญชี A");
  click("ดูประวัติ");
  await screen.findByText("฿50.00");
  const target = { account: "A", campaign: "11", at: histories[1].observed_at };
  expect(JSON.parse(currentParams().get("context")).observation).toEqual(target);
  click("มุมมอง");
  click("บันทึกมุมมองปัจจุบัน");
  fireEvent.change(inDialog().getByLabelText("ชื่อมุมมอง"), { target: { value: "งบวันที่ 6" } });
  fireEvent.click(inDialog().getByRole("button", { name: "บันทึก" }));
  first.unmount();

  fetchSettings.mockResolvedValue([...histories, version("A", "09", 95)]);
  const reopened = viewWithHistory("period=mtd&panel=optimize");
  click("งบวันที่ 6");
  await screen.findByText("฿50.00");
  expect(JSON.parse(currentParams().get("context")).observation).toEqual(target);
  expect(screen.getByText(/ประวัติที่พบ · 1/)).toBeTruthy();
  expect(screen.getByRole("article").textContent).toContain("฿60.00");
  expect(screen.getByRole("article").textContent).toContain("บัญชี A");
  expect(screen.getByRole("article").textContent).not.toContain("฿310");
  reopened.unmount();

  fetchSettings.mockResolvedValue(histories.filter((r) => r.connection_id === "B"));
  viewWithHistory("period=7d");
  click("งบวันที่ 6");
  await screen.findByText("ไม่พบเหตุการณ์ที่เลือกในขอบเขตนี้");
  expect(screen.queryByRole("article")).toBeNull();
  click("ดูประวัติทั้งหมด");
  expect(screen.getByRole("article").textContent).toContain("฿310.00");
});
it.each([
  { observation: { account: "A", at: "invalid" } },
  { observation: { account: "A", campaign: "11", at: histories[3].observed_at } },
  { detail: true },
  { event: "unavailable-event" },
])("does not substitute the latest account for a missing history target %j", async (context) => {
  ads = { cards: [], source: "meta_pilot", pilot: { status: "ready" }, connections: historyAccounts };
  fetchSettings.mockResolvedValue(histories);
  view("mtd&panel=history&context=" + encodeURIComponent(JSON.stringify(context)));
  await screen.findByText("ไม่พบเหตุการณ์ที่เลือกในขอบเขตนี้");
  expect(screen.queryByRole("article")).toBeNull();
  click("ดูประวัติทั้งหมด");
  expect(screen.getByText(/ประวัติที่พบ · 2/)).toBeTruthy();
});
it.each([false, true])("แยกค่าใช้จ่าย Google ออกจากเจ็ดแคมเปญและซ่อนเลขบัญชี (มือถือ %s)", async (phone) => {
  vi.stubGlobal("matchMedia", (media) => ({
    media, matches: phone && media === "(max-width: 680px)", addEventListener() {}, removeEventListener() {},
  }));
  try {
    const connections = [{ ...historyAccounts[0], provider: "google" }];
    const facts = [
      { level: "account", fact_date: "2026-11-30", spend: 50000 },
      ...Array.from({ length: 7 }, (_, i) => ({
        level: "account", fact_date: "2026-12-0" + (i + 1), spend: i ? 1000 : 1050.40,
      })),
      // วันเดียวกันมีทั้งยอดไฟล์และข้อมูลรายแคมเปญ ให้นับจากแคมเปญครั้งเดียว
      { level: "account", fact_date: "2026-12-08", spend: 3490.25 },
      ...[1200.25, 525, 510, 505, 300, 250, 200].map((spend, i) => ({
        level: "ad", fact_date: "2026-12-08", campaign_id: "c" + i, campaign_name: "Search " + i,
        ad_group_id: "g" + i, ad_group_name: "Group " + i, ad_id: "ad" + i, spend, leads: 2,
      })),
    ].map((f) => ({ ...f, connection_id: "A" }));
    ads = { cards: factsToAdCards(facts, connections), source: "meta_pilot", pilot: { status: "ready" }, connections };
    fetchSettings.mockResolvedValue([]);
    view("mtd&channel=Google+Ads");
    await screen.findByRole("tab", { name: "แคมเปญ 7" });
    const panel = document.querySelector(".cg");
    expect(panel.innerHTML).not.toMatch(/acct-A|ยอดรวมบัญชี/);
    expect(within(panel).getAllByRole("checkbox", { name: /เพื่อเทียบ/ })).toHaveLength(7);
    const foot = () => panel.querySelector(".cg-foot").textContent;
    expect(foot()).toMatch(/7 รายการ.*฿3,490\.25.*1–7 ธ\.ค\..*฿7,050\.40.*฿10,540\.65/);
    if (!phone) {
      fireEvent.change(screen.getByLabelText("ค้นหาในตาราง"), { target: { value: "Search 0" } });
      expect(foot()).toBe("1 รายการ · ใช้ไปรวม ฿1,200.25");
      click("ล้างคำค้นในตาราง");
    }
    click("ดูกลุ่มโฆษณาใน Search 0");
    expect(foot()).toBe("1 รายการ · ใช้ไปรวม ฿1,200.25");
    expect(panel.innerHTML).not.toContain("acct-A");
    click("ดูโฆษณาใน Group 0");
    expect(foot()).toBe("1 รายการ · ใช้ไปรวม ฿1,200.25");
    expect(panel.innerHTML).not.toContain("acct-A");
  } finally {
    vi.unstubAllGlobals();
  }
});
it("สรุปค่าแอด ChatGPT จากไฟล์โดยไม่สร้างแคมเปญหรือรายการให้เทียบ", async () => {
  const connections = historyAccounts.map((link) => ({ ...link, provider: "openai", config: { source: "file" } }));
  const facts = connections.map(({ id }, i) => ({
    connection_id: id, level: "account", fact_date: "2026-12-10", spend: i ? 900 : 100,
    ...(i ? { campaign_id: "__account__", ad_id: "__account__" } : {}),
  }));
  ads = { cards: factsToAdCards(facts, connections), source: "meta_pilot", pilot: { status: "ready" }, connections };
  fetchSettings.mockResolvedValue([]);
  viewWithHistory("period=mtd");
  await screen.findByRole("tab", { name: "แคมเปญ 0" });
  expect(document.querySelector(".cg-foot").textContent).toContain("฿1,000.00");
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.queryByRole("checkbox", { name: /เพื่อเทียบ/ })).toBeNull();
  expect(document.querySelector(".cg").textContent).not.toMatch(/ยอดรวมบัญชี|acct-A|acct-B|ไม่พบรายการตามตัวกรอง/);
  click("Optimize แอด");
  expect(await screen.findByText(/บางวันมีเฉพาะยอดบัญชี/)).toBeTruthy();
  expect(document.querySelectorAll(".ox-item")).toHaveLength(0);
});

it("keeps the selected campaign, channel, search and drill level on the way back from Optimize", async () => {
  view("custom&from=2026-12-08&to=2026-12-10&brand=b_td");
  click("Meta Ads");
  click("ดูชุดโฆษณาใน North");
  fireEvent.change(screen.getByLabelText("ค้นหาในตาราง"), { target: { value: "Set North" } });
  click("Optimize แอด");
  click("เจาะลึก");
  expect(btn("ทั้งหมด 1")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("North");
  expect(document.querySelectorAll(".cd-signals section")).toHaveLength(2);
  click("แยกผลต่างทั้งแคมเปญ");
  click("กลับ Optimize แอด");
  await screen.findByRole("button", { name: "ทั้งหมด 1" });
  click("ตาราง");
  expect(btn("Meta Ads").getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByLabelText("ค้นหาในตาราง").value).toBe("Set North");
  expect(screen.getByRole("tab", { name: /ชุดโฆษณา 1/ }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("table").textContent).not.toContain("South");
});

it("keeps the brand when clearing an empty channel and never silently widens a missing brand", () => {
  const { unmount } = view("7d&brand=b_td&channel=ChatGPT+Ads");
  click("ดูทุกช่องทาง");
  expect(readSession().brand).toBe("b_td");
  expect(screen.getByRole("table").textContent).toContain("North");
  unmount();
  view("7d&brand=absent&panel=optimize");
  expect(screen.getByRole("heading").textContent).toContain("ไม่พบแบรนด์");
  expect(screen.queryByText("North")).toBeNull();
});

it("restores the table from the budget shortcut without losing the search or selections", () => {
  view("7d&q=North&channel=Meta+Ads");
  fireEvent.click(screen.getByRole("checkbox", { name: "เลือก North เพื่อเทียบ" }));
  click("มุมมอง");
  click("ดูการใช้งบวันนี้");
  expect(screen.getByLabelText("ค้นหาในตาราง").value).toBe("");
  click("กลับมุมมองเดิม");
  expect(screen.getByLabelText("ค้นหาในตาราง").value).toBe("North");
  expect(screen.getByRole("checkbox", { name: "เลือก North เพื่อเทียบ" }).checked).toBe(true);
});

it("restores the specific analysis on a shared link and never substitutes another item", () => {
  view("7d&panel=optimize&item=missing");
  expect(screen.getByText("แคมเปญนี้ไม่อยู่ในรายการที่เลือก")).toBeTruthy();
  expect(screen.queryByRole("article")).toBeNull();
  click("กลับรายการ");
  expect(screen.getByRole("article")).toBeTruthy();
});

it("opens page recommendations, sales evidence and a content brief in demo without leaving Optimize",async ()=>{
  viewWithHistory("panel=optimize&period=custom&from=2026-12-08&to=2026-12-10");
  click(/^โพสต์( |$)/);
  await screen.findByText("น่าลองยิง");
  expect(screen.getByText("ยังไม่แนะนำ")).toBeTruthy();
  expect(screen.getByText("รอข้อมูล")).toBeTruthy();
  click(/ชุดเหย้า 07/);
  expect(inDialog().getByText(/เทียบ 12 โพสต์/)).toBeTruthy();
  fireEvent.click(inDialog().getByRole("button",{name:"ปิด"}));
  click(/เคยขายดี/);
  expect(screen.getByText(/9 ออเดอร์/)).toBeTruthy();
  click(/^คอนเทนต์/);
  expect(btn("คัดลอกบรีฟ")).toBeTruthy();
  expect(currentParams().get("context")).toContain("briefs");
  click(/^งบ$/);
  expect(screen.getAllByText("รอดู").length).toBeGreaterThan(0);
  click(/^หลังปรับ/);
  expect(screen.getByText(/21 วันล่าสุด/)).toBeTruthy();
  fireEvent.click(within(screen.getByRole("navigation",{name:"คำแนะนำ Optimize"})).getByRole("button",{name:"เจาะลึก"}));
  expect(screen.getByRole("region",{name:"รายการแนะนำ"})).toBeTruthy();
  expect(fetchSettings).not.toHaveBeenCalled();
});

it("opens the whole queue first, expands only one campaign and reviews and undoes in place", async ()=>{
  viewWithHistory("period=custom&from=2026-12-08&to=2026-12-10");
  click("Optimize แอด");
  const inbox = () => within(screen.getByRole("region",{name:"คิวแคมเปญ"}));
  expect(inbox().getAllByRole("article")).toHaveLength(2);
  expect(btn("ควรตรวจ 2").getAttribute("aria-pressed")).toBe("true");
  click(/North.*เทียบชิ้นงาน/);
  expect(inbox().getByRole("table",{name:"ผลของ North"}).textContent).toMatch(/12.*6/);
  click(/South.*เทียบชิ้นงาน/);
  expect(inbox().getAllByRole("table")).toHaveLength(1);
  expect(inbox().getByRole("table",{name:"ผลของ South"})).toBeTruthy();
  click("ตรวจแล้ว");
  await screen.findByRole("button",{name:"ควรตรวจ 1"});
  expect(inbox().getAllByRole("article")).toHaveLength(1);
  click("เลิกทำ");
  await screen.findByRole("button",{name:"ควรตรวจ 2"});
  expect(inbox().getAllByRole("article")).toHaveLength(2);
  expect(currentParams().has("item")).toBe(false);
});
