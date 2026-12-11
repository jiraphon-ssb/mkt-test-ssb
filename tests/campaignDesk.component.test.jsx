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
  click(/คอลัมน์ 8/);
  const dialog = inDialog();
  fireEvent.click(dialog.getByRole("checkbox", { name: "รหัส" }));
  fireEvent.click(dialog.getByRole("checkbox", { name: /แสดง %/ }));
  click("เลื่อนค่าแอดขึ้น");
  click("ใช้คอลัมน์");
  expect(screen.getAllByRole("columnheader")[1].textContent).toContain("ค่าแอด");
  expect(btn("คอลัมน์ 9")).toBeTruthy();
  tab(/กลุ่มโฆษณา 2/);
  await screen.findByRole("button", { name: "คอลัมน์ 8" });
  click("บันทึกมุมมอง");
  fireEvent.change(inDialog().getByLabelText("ชื่อมุมมอง"), { target: { value: "กลุ่มที่ติดตาม" } });
  fireEvent.click(inDialog().getByRole("button", { name: "บันทึก" }));
  unmount();
  view();
  expect(btn("คอลัมน์ 9")).toBeTruthy();
  expect(screen.getAllByRole("columnheader")[1].textContent).toContain("ค่าแอด");
  click("กลุ่มที่ติดตาม");
  await screen.findByRole("button", { name: "คอลัมน์ 8" });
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
  await screen.findByText("$50.00");
  click("ประวัติการเปลี่ยนแปลง");
  await screen.findByText("$40.00");
  expect(screen.getByText("$50.00")).toBeTruthy();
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
