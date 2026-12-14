// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { addDays, bangkok, windowOf } from "../src/modules/marketing/optimize/optimizeAnalysis.js";
import { OptimizeView } from "../src/modules/marketing/optimize/OptimizeView.jsx";
const { googleReports, syncCoverage, settingSnapshots } = vi.hoisted(() => ({
  settingSnapshots: vi.fn(),
  googleReports: vi.fn(),
  syncCoverage: vi.fn(),
}));
vi.mock(
  "../src/foundation/data/apiClient.js",
  () => ({ apiClient: { ads: { googleReports, syncCoverage, settingSnapshots } } }),
);
const w = windowOf(bangkok(), 7);
const connection = {
  id: "g",
  external_account_id: "test",
  currency: "THB",
  brand_id: "b_td",
  status: "connected",
  last_success_at: w.today + "T01:00Z",
  provider: "google",
};
const day = (i) => addDays(w.before, i);
const cards = Array.from(
  { length: 14 },
  (_, i) => ({
    fact_date: day(i),
    source: "meta",
    connection_id: "m",
    campaign_id: "a",
    campaign: "Summer",
    result_event: "messaging_conversation_started_7d",
    brand_id: "b_td",
    currency: "THB",
    metrics: { spend: 30, leads: 2, clicks: 8, impressions: 120 },
  }),
);
const ads = {
  source: "meta_pilot",
  pilot: { status: "ready" },
  connections: [connection, { ...connection, id: "m", provider: "meta" }, { ...connection, provider: "openai", id: "o" }],
  cards: [
    ...cards,
    ...cards.map((c) => ({
      ...c,
      connection_id: "o",
      source: "openai",
      campaign: "GPT Pixel",
      result_event: "conversions",
    })),
    { ...cards[13], source: "google", connection_id: "g", campaign_id: "", metrics: { spend: 9999 } },
  ],
};
const app = {
  currentUser: { id: "local" },
  data: { brands: [{ id: "b_td", name: "TEAMDEE" }, { id: "b_x", name: "Other" }] },
  inBrandScope: () => true,
};
vi.mock("../src/modules/marketing/useMkt.jsx", () => ({ useApp: () => app }));
vi.mock("../src/modules/marketing/ads/useAdsData.js", () => ({ useAdsData: () => ads }));
const view = (period = "7d") =>
  render(
    <MemoryRouter initialEntries={["/mkt/optimize?period=" + period]}>
      <OptimizeView />
    </MemoryRouter>,
  );
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
beforeEach(() => {
  settingSnapshots.mockResolvedValue([]);
  syncCoverage.mockResolvedValue([{
    connection_id: "o",
    range_from: w.before,
    range_to: w.end,
    lead_event: "conversions",
  }]);
  googleReports.mockResolvedValue({
    connected: true,
    connection,
    range: { startDate: w.start, endDate: w.end },
    result: {
      daily: {
        rows: cards.map((c) => ({
          name: "Paid",
          id: "123",
          day: c.fact_date,
          spend: 50,
          conversions: 2,
          clicks: 4,
          impressions: 65,
        })),
      },
      keywords: {
        rows: [{ id: "123", name: "Keyword", spend: 15, clicks: 10, conversions: 0 }, {
          id: "444",
          name: "Wrong",
          spend: 12,
        }],
      },
      byCampaign: { rows: [{ name: "123", sessions: 134, keyEvents: 6 }] },
    },
  });
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.clearAllMocks();
});
it("replaces account-only rows, filters by platform, matches web evidence by campaign ID and calculates assumptions", async () => {
  view();
  await screen.findByText("Paid", { selector: ".ox-item b" });
  expect(googleReports).toHaveBeenCalledWith(7, true, w.end);
  expect(screen.getByRole("button", { name: /^Google Ads 1 แคมเปญ/ }).textContent).toContain("฿350");
  click(/^Google Ads 1 แคมเปญ/);
  expect(screen.queryByText("Summer")).toBeNull();
  click(/^2.*ตรวจเส้นทาง/);
  expect(screen.getByText("Keyword")).toBeTruthy();
  expect(screen.queryByText("Wrong")).toBeNull();
  expect(screen.getByText(/134 เซสชัน/)).toBeTruthy();
  click(/ดูจุดคุ้มทุน/);
  fireEvent.change(screen.getByLabelText(/กำไรต่อออเดอร์/), { target: { value: "1250" } });
  fireEvent.change(screen.getByLabelText(/ปิดได้กี่งาน/), { target: { value: "10" } });
  expect(screen.getByText("฿125")).toBeTruthy();
  click(/^ChatGPT Ads 1 แคมเปญ/);
  expect(screen.getByText(/รวม Lead/)).toBeTruthy();
  expect(screen.queryByText("Keyword")).toBeNull();
});
it("shows a real diff without manual input or ad writes and filters observations by day", async () => {
  const row = { connection_id: "m", campaign_id: "a", level: "campaign", object_id: "a", object_name: "Summer" };
  settingSnapshots.mockResolvedValue([
    { ...row, observed_at: w.end + "T01:00Z", settings: { daily_budget: 100 } },
    { ...row, observed_at: w.today + "T01:00Z", settings: { daily_budget: 200 } },
  ]);
  view("today");
  expect(await screen.findByText(/ตรวจพบ .*งบรายวัน/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "ดูประวัติ" }).getAttribute("href")).toContain("/mkt/campaigns?");
  expect(screen.queryByRole("button", { name: /การทดลอง/ })).toBeNull();
  expect(screen.getByText(/รอวัดผลถึง/)).toBeTruthy();
  expect(screen.queryByLabelText("สิ่งที่เปลี่ยน")).toBeNull();
  expect(screen.queryByText(/เครื่องมืองบ Meta/)).toBeNull();
  expect(googleReports).not.toHaveBeenCalled();
  click(/^วันนี้/);
  fireEvent.click(screen.getByRole("radio", { name: "เมื่อวาน" }));
  click("ใช้ช่วงนี้");
  await screen.findByText(/Google API ไม่พร้อม/);
  expect(googleReports).toHaveBeenCalledWith(1, true, w.end);
  expect(screen.queryByText(/รอวัดผลถึง/)).toBeNull();
  expect(screen.queryByText("งบรายวัน")).toBeNull();
  expect(localStorage.length).toBe(0);
});
it("passes an exact historical selection to Google and keeps the campaign shortcut scoped", async () => {
  view("custom&from=" + w.start + "&to=" + day(9));
  await screen.findByText(/Google API ไม่พร้อม/);
  expect(googleReports).toHaveBeenCalledWith(3, true, day(9));
  click(/^Meta Ads 1/);
  expect(screen.queryByText(/ดูประวัติ/)).toBeNull();
  expect(screen.queryByText("เริ่มทดลอง")).toBeNull();
});
it("preserves local data and never merges a report for another account", async () => {
  googleReports.mockResolvedValueOnce({
    connected: true,
    connection: { id: "wrong" },
    range: { startDate: w.start, endDate: w.end },
    result: { daily: { rows: [{ id: "1", name: "Wrong", day: w.end, spend: 15 }] } },
  });
  view();
  await screen.findByText(/Google API ไม่พร้อม/);
  expect(within(screen.getByRole("button", { name: /^Google Ads 0 แคมเปญ/ })).getByText("฿9,999")).toBeTruthy();
  expect(screen.queryByText("Wrong")).toBeNull();
});

it("steps through the filtered queue and keeps the selection in sync with the keyboard", async () => {
  view();
  await screen.findByText("Paid", { selector: ".ox-item b" });
  click("เรียงแคมเปญ");
  fireEvent.click(screen.getByRole("option", { name: "ชื่อแคมเปญ" }));
  const items = within(screen.getByRole("complementary", { name: "รายการแคมเปญ" })).getAllByRole("button");
  expect(items).toHaveLength(3);
  expect(items[0].getAttribute("aria-pressed")).toBe("true");
  fireEvent.keyDown(items[0], { key: "ArrowDown" });
  expect(document.activeElement).toBe(items[1]);
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Paid");
  click("แคมเปญถัดไป");
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Summer");
  expect(screen.getByRole("button", { name: "แคมเปญถัดไป" }).disabled).toBe(true);
  click("แคมเปญก่อนหน้า");
  expect(items[1].getAttribute("aria-pressed")).toBe("true");
  fireEvent.change(screen.getByLabelText("ค้นหาแคมเปญ"), { target: { value: "GPT" } });
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("GPT Pixel");
  expect(screen.getByRole("button", { name: "แคมเปญก่อนหน้า" }).disabled).toBe(true);
});
it("changes daily measures and retains the raw breakdown", async () => {
  view();
  click(/^Meta Ads 1/);
  const cost = screen.getByRole("slider", { name: "ต้นทุนต่อผลรายวัน" });
  expect(cost.getAttribute("aria-valuetext")).toContain("฿15");
  click(/^ค่าแอด.*฿210/);
  const spend = screen.getByRole("slider", { name: "ค่าแอดรายวัน" });
  fireEvent.change(spend, { target: { value: 1 } });
  expect(spend.getAttribute("aria-valuetext")).toContain("฿30");
  fireEvent.click(screen.getByText(/เทียบตัวเลขทั้ง/));
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(10);
});
