// @vitest-environment jsdom
/* หัวหน้าแคมเปญแบบเดียวกับหน้าค่าแอด (อาร์ต 9 ธ.ค. 69 "ไปทำหน้าแคมเปญต่อ")
   ชื่อซ้าย ตัวกรองขวา วันที่ท้ายสุด · ไม่พูดช่วงซ้ำใต้ชื่อ · ค้นหาอยู่ที่หัวรายการ · สถานะเป็นตัวเลือกเดียว ไม่ซ่อนในเมนู "ตัวกรอง" */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-09-15T12:00:00"));
const day = new Date("2026-09-14T12:00:00");
const cards = [{ id: "a", track: "project", status: "measured", archived: true, brand_id: "b_td", campaign: "Always-on", creative: "ชิ้น A", source: "meta", ad_platform: "Meta Ads",
  brief: { channels: ["Meta Ads"] }, metrics: { spend: 1000, leads: 4, impressions: 10000, clicks: 100, reach: 8000, revenue: null, measured_at: day.toISOString() } }];
vi.mock("../src/modules/marketing/useMkt.jsx", () => ({ useApp: () => ({ data: { brands: [{ id: "b_td", name: "TEAMDEE" }], settings: {} }, inBrandScope: () => true, brandFilter: "all", toast: () => {} }) }));
vi.mock("../src/modules/marketing/ads/useAdsData.js", () => ({ useAdsData: () => ({ cards, source: "meta_pilot", canPreview: false, reload: () => {} }) }));
vi.mock("../src/modules/marketing/ads/AdsSourceControl.jsx", () => ({ AdsSourceNotice: () => null }));
vi.mock("../src/modules/marketing/creatives/CreativeMedia.jsx", () => ({ CreativeMedia: () => null }));
const { CampaignsView } = await import("../src/modules/marketing/campaigns/CampaignsView.jsx");

afterEach(() => { cleanup(); sessionStorage.clear(); });
const view = () => render(<MemoryRouter initialEntries={["/mkt/campaigns?period=7d"]}><CampaignsView /></MemoryRouter>);

describe("หัวหน้าแคมเปญ", () => {
  it("หัวแบบหน้าค่าแอด: ชื่อซ้าย ตัวกรองขวา · ไม่มีบรรทัดช่วงใต้ชื่อ", () => {
    const { container } = view();
    const head = container.querySelector(".aw-toolbar.aw-toolbar--bare .aw-header");
    expect(head.querySelector(".aw-title h1").textContent).toBe("แคมเปญ");
    expect(head.querySelector("p")).toBeNull();
    expect(container.querySelector(".cp-command, .cp-page-head")).toBeNull();
  });
  it("วันที่อยู่ท้ายสุดของแถวตัวกรอง · สถานะเป็นตัวเลือกในแถว ไม่ซ่อนในเมนูตัวกรอง", () => {
    const { container } = view();
    const controls = container.querySelector(".aw-header .aw-controls");
    expect(controls.lastElementChild.classList.contains("drp")).toBe(true);
    expect(container.querySelector(".cp-more-filters")).toBeNull();
    expect(controls.textContent).toContain("สถานะ");
  });
  it("ช่องค้นหาอยู่ที่หัวรายการ ไม่อยู่บนหัวหน้า", () => {
    const { container } = view();
    expect(container.querySelector(".aw-header input[type=search]")).toBeNull();
    expect(container.querySelector(".cp-list-head input[type=search]")).toBeTruthy();
  });
});
