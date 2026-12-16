// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { addDays, bangkok, windowOf } from "../src/modules/marketing/optimize/optimizeAnalysis.js";
import { CampaignsView } from "../src/modules/marketing/campaigns/CampaignsView.jsx";
import { readSession, saveSession } from "../src/modules/marketing/ui/useReportFilters.js";
vi.mock("../src/modules/marketing/ads/AdsSourceControl.jsx", () => ({ AdsSourceNotice: () => null }));
vi.mock("../src/modules/marketing/creatives/CreativeMedia.jsx", () => ({ CreativeMedia: () => null }));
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
    id: "m" + i,
    track: "project",
    status: "measured",
    ad_platform: "Meta Ads",
    brief: { channels: ["Meta Ads"] },
    fact_date: day(i),
    source: "meta",
    connection_id: "m",
    campaign_id: "a",
    campaign: "Summer",
    result_event: "messaging_conversation_started_7d",
    brand_id: "b_td",
    currency: "THB",
    metrics: { measured_at: day(i) + "T05:00Z", spend: 30, leads: 2, clicks: 8, impressions: 120 },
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
      ad_platform: "ChatGPT Ads",
      id: "o" + c.id,
      campaign: "GPT Pixel",
      result_event: "conversions",
    })),
    {
      ...cards[13],
      source: "google",
      ad_platform: "Google Ads",
      id: "g",
      connection_id: "g",
      campaign_id: "",
      metrics: { spend: 9999 },
    },
  ],
};
const defaultCards = ads.cards;
const app = {
  brandFilter: "all",
  currentUser: { id: "local" },
  data: { brands: [{ id: "b_td", name: "TEAMDEE" }, { id: "b_x", name: "Other" }] },
  inBrandScope: () => true,
};
vi.mock("../src/modules/marketing/useMkt.jsx", () => ({ useApp: () => app }));
vi.mock("../src/modules/marketing/ads/useAdsData.js", () => ({ useAdsData: () => ads }));
const view = (period = "7d") =>
  render(
    <MemoryRouter initialEntries={["/mkt/campaigns?panel=optimize&context=" + encodeURIComponent(JSON.stringify({mode:"analysis"})) + "&period=" + period]}>
      <CampaignsView />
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
  vi.unstubAllGlobals();
  ads.cards = defaultCards;
  sessionStorage.clear();
  localStorage.clear();
  vi.clearAllMocks();
});
const location = () => new URLSearchParams(screen.getByTestId("query").textContent);
function Controls() {
  const navigate = useNavigate();
  return <><output data-testid="query">{useLocation().search}</output><button onClick={() => navigate(-1)}>Back</button></>;
}
const presetButton = (name) => within(screen.getByRole("group", {name:"เลือกช่วงเทียบ"})).getByRole("button", { name });
const snap = (id, name, status = "ACTIVE") => ({
  connection_id:"m", campaign_id:id, level:"campaign", object_id:id, object_name:name,
  observed_at:w.today+"T02:00Z", settings:{ status },
});
const copy = (id, name, length) => cards.slice(-length).map(c =>
  ({ ...c, id:id + c.id, campaign_id:id, campaign:name }));

it("shows all nine gaps from the 44 active campaigns and keeps forecasts scoped to the selected pair", async () => {
  vi.stubGlobal("scrollTo", vi.fn());
  const daily = Array.from({length:35}, (_, i) => ["f"+i, "Full "+i, i < 23 ? 14 : 10]);
  const short = [["one","One more",7], ...Array.from({length:3}, (_, i) => ["r"+i,"Again "+i,5])];
  const newOnes = Array.from({length:5}, (_, i) => ({
    ...snap("t"+i,"New "+i),
    settings:{ status:"ACTIVE",start_time:w.today,end_time:addDays(w.today,6)+"T21:00:00+0700" },
  }));
  ads.cards = [...daily,...short].flatMap(([id,name,n]) => copy(id,name,n));
  settingSnapshots.mockResolvedValue([
    ...[...daily,...short].map(([id,name]) => snap(id,name)),...newOnes, snap("off","Paused","PAUSED"),
  ]);
  render(<MemoryRouter initialEntries={["/mkt/campaigns?panel=optimize&channel=Meta%20Ads"]}>
    <CampaignsView /><Controls />
  </MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"เจาะลึก"}));
  await screen.findByText("เทียบเต็มช่วง 35/44 แคมเปญที่เปิดอยู่");
  expect(document.querySelectorAll(".ox-item")).toHaveLength(39);
  const focus = screen.getByRole("region", {name:"รายการแนะนำ"});
  expect(focus.textContent).toMatch(/ตรวจวันจบก่อน.*New 0.*ขาด 1 วัน/);
  expect(focus.textContent).not.toMatch(/฿|0 ผล|ตรวจแล้ว/);
  fireEvent.click(within(focus).getByRole("button", {name:"ดูวันจบแคมเปญนี้"}));
  expect(screen.getByRole("dialog", {name:/New 0/})).toBeTruthy();
  click(/ปิดรายละเอียด กลับ Optimize/);
  await screen.findByRole("button", {name:"ดู 9 ที่ยังเทียบไม่ได้"});
  click("ดู 9 ที่ยังเทียบไม่ได้");
  const board = () => within(screen.getByRole("region",{ name:"แคมเปญที่ยังเทียบไม่ได้" }));
  expect(board().getAllByRole("listitem")).toHaveLength(9);
  expect(screen.queryByRole("region",{name:"รายการแนะนำ"})).toBeNull();
  expect(board().getAllByText(/จบ .*ขาด 1 วัน/)).toHaveLength(5);
  expect(board().getAllByText("อีก 1 วัน")).toHaveLength(1);
  expect(board().getAllByText("อีก 3 วัน")).toHaveLength(3);
  expect(board().queryByText("Paused")).toBeNull();
  click(/New 1.*ดูการตั้งค่า/);
  expect(screen.getByRole("dialog",{name:/New 1/})).toBeTruthy();
  click(/ปิดรายละเอียด กลับ Optimize/);
  await screen.findByRole("region",{ name:"แคมเปญที่ยังเทียบไม่ได้" });
  click(/One more.*ดูผล/);
  expect(screen.getByRole("article").textContent).toContain("อีก 1 วัน");
  click("กลับรายการ");
  await new Promise(resolve => requestAnimationFrame(resolve));
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  expect(board().getAllByRole("listitem")).toHaveLength(9);
  fireEvent.click(presetButton(/ครอบคลุมที่สุด/));
  expect(board().getAllByRole("listitem")).toHaveLength(5);
  expect(board().getAllByText("อีก 4 วัน")).toHaveLength(5);
  expect(board().queryByText(/จบก่อนข้อมูลครบ/)).toBeNull();
  fireEvent.click(presetButton(/ครบสัปดาห์/));
  expect(board().getAllByRole("listitem")).toHaveLength(21);
  expect(board().getAllByText(/จบ .*ขาด 7 วัน/)).toHaveLength(5);
  click("กลับไปดูทั้งหมด");
  click("จบก่อนข้อมูลครบ 5");
  expect(board().getAllByRole("listitem")).toHaveLength(21);
}, 12000);

it("keeps a settings-only search result inspectable with no job, spend or review control", async () => {
  ads.cards = cards;
  settingSnapshots.mockResolvedValue([snap("a","Summer"), {
    ...snap("z","Fresh"), settings:{status:"ACTIVE",start_time:w.today},
  }]);
  render(<MemoryRouter initialEntries={["/mkt/campaigns?panel=optimize&channel=Meta%20Ads&q=Fresh"]}>
    <CampaignsView /><Controls />
  </MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"เจาะลึก"}));
  await screen.findByText("เทียบเต็มช่วง 0/1 แคมเปญที่เปิดอยู่");
  click("ดู 1 ที่ยังเทียบไม่ได้");
  const region = screen.getByRole("region",{ name:"แคมเปญที่ยังเทียบไม่ได้" });
  expect(region.textContent).toContain("อีก 8 วัน");
  expect(region.textContent).not.toMatch(/Summer|฿|ตรวจแล้ว/);
  expect(screen.queryByText("ไม่มีรายการในกลุ่มนี้")).toBeNull();
  expect(screen.queryByRole("article")).toBeNull();
});

it("puts a verified zero ahead of an upcoming end date and opens its own evidence on a phone", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches:true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("scrollTo", vi.fn());
  ads.cards = [
    ...cards,
    ...copy("zero", "Zero lead", 4).map(c => ({
      ...c, result_event:"lead", metrics:{ ...c.metrics, leads:0, spend:90 },
    })),
  ];
  settingSnapshots.mockResolvedValue([snap("a","Summer"), snap("zero","Zero lead"), {
    ...snap("z","Fresh"), settings:{status:"ACTIVE", start_time:w.today, end_time:addDays(w.today,6)},
  }]);
  render(<MemoryRouter initialEntries={["/mkt/campaigns?panel=optimize&channel=Meta%20Ads"]}>
    <CampaignsView /><Controls />
  </MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"เจาะลึก"}));
  const guide = await screen.findByRole("region",{ name:"รายการแนะนำ" });
  expect(guide.textContent).toMatch(/เริ่มตรวจที่นี่.*Zero lead.*฿360.*Lead 0.*เทียบ Lead/);
  expect(guide.textContent).not.toMatch(/แชท|Fresh|Summer/);
  expect(screen.queryByRole("article")).toBeNull();
  fireEvent.click(within(guide).getByRole("button"));
  expect(screen.getByRole("article").querySelector("h2").textContent).toBe("Zero lead");
  click("กลับรายการ");
  expect(screen.getByRole("region",{ name:"รายการแนะนำ" }).textContent).toContain("Zero lead");
  await new Promise(resolve => requestAnimationFrame(resolve));
});

it("opens a fresh Optimize on 4+4 days, updates counts on search and restores the explicit window on reload", async () => {
  ads.cards = [...cards, ...copy("b","Short",5), ...copy("d","Summer II",9), ...copy("c","Off",14)];
  settingSnapshots.mockResolvedValue([
    snap("a","Summer"),snap("b","Short"),snap("c","Off","PAUSED"),snap("d","Summer II"),snap("e","Today"),
  ]);
  saveSession({ period:"30d", compare:"lastMonth", channel:"Meta Ads", brand:"b_td" });
  const open = search => render(<MemoryRouter initialEntries={["/mkt/campaigns?"+search]}>
    <CampaignsView /><Controls />
  </MemoryRouter>);
  const page = open("panel=optimize");
  fireEvent.click(await screen.findByRole("button",{name:"เจาะลึก"}));
  await screen.findByText("เทียบเต็มช่วง 2/4 แคมเปญที่เปิดอยู่");
  expect(Object.fromEntries(location())).toMatchObject({
    period:"custom", from:day(10), to:w.end, optRange:"balanced",status:"active",channel:"Meta Ads",brand:"b_td",
  });
  expect(location().has("compare")).toBe(false);
  expect(readSession()).toMatchObject({period:"30d",compare:"lastMonth"});
  expect(document.querySelector(".drp-trigger").textContent).toContain("ช่วงละ 4 วัน");
  expect(presetButton(/สมดุลที่สุด.*4 วัน.*2 แคมเปญ/).getAttribute("aria-pressed")).toBe("true");
  expect(presetButton(/ครอบคลุมที่สุด.*2 วัน.*3 แคมเปญ/)).toBeTruthy();
  fireEvent.click(presetButton(/ครบสัปดาห์.*7 วัน.*1 แคมเปญ/));
  await screen.findByText("เทียบเต็มช่วง 1/4 แคมเปญที่เปิดอยู่");
  expect(location().get("from")).toBe(w.start);
  expect(presetButton(/ครบสัปดาห์/).getAttribute("aria-pressed")).toBe("true");
  const weekLink = location().toString();
  fireEvent.change(screen.getByLabelText("ค้นหาในตาราง"), {target:{value:"Summer"}});
  expect(presetButton(/สมดุลที่สุด.*2 แคมเปญ/)).toBeTruthy();
  expect(presetButton(/ครอบคลุมที่สุด.*4 วัน.*2 แคมเปญ/)).toBeTruthy();
  expect(screen.getByText("เทียบเต็มช่วง 1/2 แคมเปญที่เปิดอยู่")).toBeTruthy();
  fireEvent.click(presetButton(/สมดุลที่สุด/));
  expect(location().get("q")).toBe("Summer");
  expect(location().get("from")).toBe(day(10));
  expect(screen.getByText("เทียบเต็มช่วง 2/2 แคมเปญที่เปิดอยู่")).toBeTruthy();
  page.unmount();
  open(weekLink);
  await screen.findByText("เทียบเต็มช่วง 1/4 แคมเปญที่เปิดอยู่");
  expect(presetButton(/ครบสัปดาห์/).getAttribute("aria-pressed")).toBe("true");
});

it("switches the monthly table to the balanced preset without changing the table or an explicit monthly link", async () => {
  ads.cards = cards;
  settingSnapshots.mockResolvedValue([snap("a","Summer")]);
  const entry = render(<MemoryRouter initialEntries={["/mkt/campaigns?period=mtd&channel=Meta%20Ads"]}>
    <CampaignsView /><Controls />
  </MemoryRouter>);
  await screen.findByRole("tab", { name: "แคมเปญ 1" });
  click("Optimize แอด");
  fireEvent.click(await screen.findByRole("button",{name:"เจาะลึก"}));
  await screen.findByText("เทียบเต็มช่วง 1/1 แคมเปญที่เปิดอยู่");
  expect(location().get("from")).toBe(day(10));
  fireEvent.click(presetButton(/ครบสัปดาห์/));
  click("ตาราง");
  expect(location().get("period")).toBe("mtd");
  expect(location().has("status")).toBe(false);
  click("Optimize แอด");
  expect(location().get("from")).toBe(w.start);
  entry.unmount();
  render(<MemoryRouter initialEntries={["/mkt/campaigns?panel=optimize&period=mtd&channel=Meta%20Ads"]}>
    <CampaignsView /><Controls />
  </MemoryRouter>);
  await screen.findByRole("button", {name:"Optimize แอด"});
  expect(location().get("period")).toBe("mtd");
});

it("distinguishes the chosen shortcut on a tie and clears it on a manual change", async () => {
  ads.cards = cards;
  settingSnapshots.mockResolvedValue([snap("a","Summer")]);
  render(<MemoryRouter initialEntries={["/mkt/campaigns?panel=optimize&channel=Meta%20Ads"]}>
    <CampaignsView /><Controls />
  </MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"เจาะลึก"}));
  await screen.findByText("เทียบเต็มช่วง 1/1 แคมเปญที่เปิดอยู่");
  fireEvent.click(presetButton(/ครอบคลุมที่สุด/));
  expect(location().get("from")).toBe(w.start);
  expect(presetButton(/ครอบคลุมที่สุด/).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(presetButton(/ครบสัปดาห์/));
  expect(presetButton(/ครบสัปดาห์/).getAttribute("aria-pressed")).toBe("true");
  expect(presetButton(/ครอบคลุมที่สุด/).getAttribute("aria-pressed")).toBe("false");
  click("Back");
  expect(presetButton(/ครอบคลุมที่สุด/).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(document.querySelector(".drp-trigger"));
  fireEvent.click(screen.getByRole("radio",{name:"เมื่อวาน"}));
  fireEvent.click(screen.getByRole("button",{name:"ใช้ช่วงนี้"}));
  expect(location().get("period")).toBe("yesterday");
  expect(location().has("optRange")).toBe(false);
  expect(screen.getByRole("group",{name:"เลือกช่วงเทียบ"}).querySelector('[aria-pressed="true"]')).toBeNull();
});

it("applies one shared range across queue buckets and preserves brand, channel, search and the original view on Back", async () => {
  ads.cards = [
    ...cards, ...copy("b","Summer II",5), ...copy("c","Summer paused",2),
    ...copy("d","Summer unknown",3), ...copy("other","Winter",2),
  ];
  settingSnapshots.mockResolvedValue([
    snap("a","Summer"), snap("b","Summer II"), snap("c","Summer paused","PAUSED"),
    snap("new","Summer new"), snap("other","Winter"),
  ]);
  render(<MemoryRouter initialEntries={["/mkt/campaigns?panel=optimize&period=7d&brand=b_td&channel=Meta%20Ads&q=Summer"]}>
    <CampaignsView /><Controls />
  </MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"เจาะลึก"}));
  await screen.findByRole("button", { name:/ครอบคลุมที่สุด.*2 แคมเปญ/ });
  const region = screen.getByRole("region", { name:"ช่วงเปรียบเทียบแคมเปญที่เปิดอยู่" });
  expect(region.textContent).toMatch(/เปิดอยู่ 3 แคมเปญ.*ช่วงละ 2 วัน.*รอข้อมูล 1.*ไม่ทราบสถานะ 1/);
  fireEvent.click(within(region).getByText("รอข้อมูล 1"));
  expect(region.textContent).toContain("Summer new");
  expect(location().get("period")).toBe("7d");
  click(/ดู .*ที่ยังเทียบไม่ได้/);
  const original = location().get("context");
  expect(original).toContain("gaps");
  click(/ครอบคลุมที่สุด.*2 แคมเปญ/);
  expect(Object.fromEntries(location())).toMatchObject({
    period:"custom",from:day(12),to:day(13),brand:"b_td",channel:"Meta Ads",q:"Summer",panel:"optimize",status:"active",
  });
  expect(JSON.parse(location().get("context"))).toEqual({mode:"analysis"});
  await screen.findByText("เทียบเต็มช่วง 2/3 แคมเปญที่เปิดอยู่");
  expect([...document.querySelectorAll(".ox-item b")].map(el => el.textContent).sort()).toEqual(["Summer", "Summer II"]);
  expect(presetButton(/ครอบคลุมที่สุด.*2 แคมเปญ/).getAttribute("aria-pressed")).toBe("true");
  expect(presetButton(/สมดุลที่สุด.*1 แคมเปญ/)).toBeTruthy();
  expect(presetButton(/ครบสัปดาห์.*1 แคมเปญ/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "ดู 1 ที่ยังเทียบไม่ได้" })).toBeTruthy();
  expect(screen.queryByText("รอข้อมูล 1")).toBeNull();
  click("Back");
  expect(location().get("period")).toBe("7d");
  expect(location().has("status")).toBe(false);
  expect(location().get("context")).toBe(original);
  await screen.findByRole("button", { name:/ครอบคลุมที่สุด.*2 แคมเปญ/ });
});
it("cannot drop an enabled Google campaign available only in the live report", async () => {
  ads.cards = cards;
  settingSnapshots.mockResolvedValue([{
    connection_id:"m", campaign_id:"a", level:"campaign", object_id:"a", object_name:"Summer",
    observed_at:w.today + "T00:00Z", settings:{status:"ACTIVE"},
  }]);
  googleReports.mockResolvedValue({
    connected:true, connection, range:{ startDate:w.start, endDate:w.end },
    result:{daily:{rows:[{ id:"live", name:"Search", status:"ENABLED", day:w.end, spend:90, conversions:2 }]}},
  });
  view();
  await screen.findByText(/รอซิงก์แคมเปญ Google ที่เปิดอยู่/);
  expect(screen.queryByRole("group", {name:"เลือกช่วงเทียบ"})).toBeNull();
  click("Meta Ads");
  await screen.findByRole("button", { name:/ครอบคลุมที่สุด.*1 แคมเปญ/ });
});
it("filters incomplete campaigns and only applies the chosen complete pair on click, keeping focus and Back", async () => {
  ads.cards = [
    ...cards,
    ...cards.slice(5).map(c => ({ ...c, id:"short-" + c.id, campaign_id:"short", campaign:"Short" })),
  ];
  render(<MemoryRouter initialEntries={["/mkt/campaigns?panel=optimize&period=7d&brand=b_td&channel=Meta%20Ads"]}>
    <CampaignsView /><Controls />
  </MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"เจาะลึก"}));
  await screen.findByText("เทียบเต็มช่วง 1/2 แคมเปญ");
  click("ดู 1 ที่ยังเทียบไม่ได้");
  expect(document.querySelectorAll(".ox-item")).toHaveLength(1);
  expect(document.querySelector(".ox-item").textContent).toMatch(/Short.*ล่าสุด 7\/7 วัน.*ก่อน 2\/7 วัน/);
  click(/Short.*ล่าสุด/);
  const original = location().get("item");
  expect(original).toBeTruthy();
  expect(screen.getByRole("region", { name:"ความครบของข้อมูลเปรียบเทียบ" }).textContent).toContain("ขาด");
  expect(screen.getByLabelText("จำนวนวันต่อช่วง").textContent).toContain("ช่วงละ 4 วัน");
  click("จำนวนวันต่อช่วง");
  expect(screen.getAllByRole("option")).toHaveLength(4);
  fireEvent.click(screen.getByRole("option", { name:"ช่วงละ 3 วัน" }));
  expect(location().get("period")).toBe("7d");
  click("เทียบช่วงนี้");
  expect(Object.fromEntries(location())).toMatchObject({
    period:"custom", from:day(11), to:w.end, channel:"Meta Ads", brand:"b_td", panel:"optimize", item:original,
  });
  expect(screen.getByText("เทียบเต็มช่วง 2/2 แคมเปญ")).toBeTruthy();
  expect(screen.getByRole("article").querySelector("h2").textContent).toBe("Short");
  expect(screen.queryByText("เทียบช่วงนี้")).toBeNull();
  click("Back");
  expect(location().get("period")).toBe("7d");
  expect(location().get("item")).toBe(original);
  expect(document.querySelectorAll(".ox-item")).toHaveLength(1);
  expect(screen.getByText("เทียบช่วงนี้")).toBeTruthy();
});
it("keeps live-only campaigns separate, filters by platform, matches web evidence by campaign ID and calculates assumptions", async () => {
  view();
  await screen.findByText("Paid", { selector: ".ox-item b" });
  expect(googleReports).toHaveBeenCalledWith(7, true, w.end);
  expect(screen.getByRole("button", { name: /Paid.*฿350/ }).textContent).toContain("฿350");
  expect(screen.getByRole("button", { name: /Paid.*฿350/ }).textContent).toContain("ข้อมูลจำกัด");
  click("Google Ads");
  expect(screen.queryByText("Summer", { selector: ".ox-item b" })).toBeNull();
  click(/^2.*ตรวจเส้นทาง/);
  expect(screen.getByText("Keyword")).toBeTruthy();
  expect(screen.getByText(/เฉพาะรายงาน Google · ยังไม่มีข้อมูลซิงก์สำหรับตรวจเทียบ/)).toBeTruthy();
  expect(screen.queryByText("Wrong")).toBeNull();
  expect(screen.getByText(/134 เซสชัน/)).toBeTruthy();
  click(/ดูจุดคุ้มทุน/);
  fireEvent.change(screen.getByLabelText(/กำไรต่อออเดอร์/), { target: { value: "1250" } });
  fireEvent.change(screen.getByLabelText(/ปิดได้กี่งาน/), { target: { value: "10" } });
  expect(screen.getByText("฿125")).toBeTruthy();
  click("ChatGPT Ads");
  expect(screen.getByText(/รวม Lead/)).toBeTruthy();
  expect(screen.queryByText("Keyword")).toBeNull();
});
const savedGoogle = (id, name, now) => cards.map((c, i) => ({
  ...c, source: "google", connection_id: "g", account_id: "test", campaign_id: id, campaign: name, ad_platform: "Google Ads",
  id: id + "-" + i, ad_id: id + "-ad", creative: name + " ad", result_event: null,
  metrics: { ...c.metrics, leads: i < 7 ? 10 : now, spend: 100 },
}));
const googleReport = (now) => ({
  connected: true, connection, range: { startDate: w.start, endDate: w.end },
  result: { daily: { rows: cards.map((c, i) => ({
    name: "Paid", id: "123", day: c.fact_date, spend: 100, conversions: i < 7 ? 10 : now, clicks: 8, impressions: 120,
  })) } },
});
it("holds recommendations and keeps the synchronized 70 to 35 in every panel when Google reports 70 to 140", async () => {
  ads.cards = savedGoogle("123", "Paid", 5);
  googleReports.mockResolvedValue(googleReport(20));
  view();
  await screen.findByText(/ยอด Google ไม่ตรงกัน/, { selector: ".cw-callout strong" });
  const focus = screen.getByRole("region", {name:"รายการแนะนำ"});
  expect(focus.textContent).toMatch(/ตรวจข้อมูล.*ซิงก์ 35.*รายงาน Google 140/);
  expect(focus.textContent).not.toMatch(/น่าทดลอง|เริ่มตรวจที่นี่/);
  const article = screen.getByRole("article");
  expect(article.textContent).toMatch(/ซิงก์ 35.*รายงาน Google 140/);
  expect(screen.getByRole("button", { name: /Paid.*฿700/ }).textContent).toContain("ข้อมูลจำกัด");
  expect(screen.queryByRole("button", { name: /^เข้าเกณฑ์ทีม|^น่าทดลอง/ })).toBeNull();
  expect(article.querySelector(".cd-signals")).toBeNull();
  expect(article.querySelector(".ox-measures").textContent).not.toMatch(/[+−-]\d+%/);
  click("แยกผลต่างทั้งแคมเปญ");
  expect(document.querySelector(".cw-tree tbody tr").textContent).toMatch(/70.*35.*—/);
  expect(screen.getByRole("article").textContent).toContain("ยอด Google ไม่ตรงกัน");
  expect(document.querySelector(".cw-equation")).toBeNull();
  click("ดูการตั้งค่า");
  fireEvent.click(screen.getByRole("tab", { name: "ผลลัพธ์" }));
  expect(screen.getByRole("tabpanel").textContent).toContain("ยอด Google ไม่ตรงกัน");
  expect(document.querySelector(".cx-metrics").textContent).not.toMatch(/[▲▼]/);
});
it("keeps a paid campaign missing from a partial response, and still diagnoses a separate matching campaign", async () => {
  ads.cards = [...savedGoogle("123", "Paid", 20), ...savedGoogle("456", "Zero", 0)];
  googleReports.mockResolvedValue(googleReport(20));
  view();
  await screen.findByRole("button", { name: "น่าทดลอง 1" });
  expect(screen.getByRole("button", { name: /Paid.*฿700/ }).textContent).toContain("น่าทดลอง");
  const zero = screen.getByRole("button", { name: /Zero.*฿700/ });
  fireEvent.click(zero);
  expect(screen.getByRole("article").textContent).toMatch(/รายงาน Google.*ไม่พบ|ไม่พบ.*รายงาน Google/);
  expect(screen.getByRole("article").textContent).toContain("0 ผล");
  expect(document.querySelectorAll(".ox-item")).toHaveLength(2);
});
it("shows spend and labels the daily results when Meta switches from chats to leads mid-period", async () => {
  ads.cards = cards.map((c, i) => ({
    ...c, result_verified: true, result_event: i < 10 ? c.result_event : "lead", result_label: i < 10 ? "เริ่มแชท" : "Lead",
  }));
  view();
  // The independent Google report may arrive before or after Meta settings.
  click("Meta Ads");
  await screen.findByText(/มีผลลัพธ์หลายประเภทในช่วงนี้/);
  expect(screen.getByRole("region", {name:"รายการแนะนำ"}).textContent).toContain("ช่วงนี้นับผลต่างชนิดกัน");
  expect(screen.getByRole("article").textContent).toContain("ค่าแอดช่วงล่าสุด ฿210");
  expect(document.querySelectorAll(".ox-item")).toHaveLength(1);
  click("แยกผลต่างทั้งแคมเปญ");
  expect(document.querySelector(".cw-equation")).toBeNull();
  fireEvent.click(screen.getByText("ดูตัวเลขรายวัน"));
  const daily = await within(document.querySelector(".cw-days")).findByRole("table");
  const labels = [...daily.querySelectorAll("tbody tr")].map((tr) => tr.cells[2].textContent);
  expect(labels[0]).toContain("เริ่มแชท");
  expect(labels.at(-1)).toContain("Lead");
});
it("carries missing ChatGPT event evidence through the queue, results, breakdown and daily table", async () => {
  ads.cards = cards.map((c, i) => ({
    ...c, source: "openai", connection_id: "o", ad_platform: "ChatGPT Ads", result_event: "lead_created",
    result_label: "Lead (pixel)", campaign: "Pixel", metrics: { ...c.metrics, leads: i < 7 ? 10 : 5 },
  }));
  syncCoverage.mockResolvedValue([]);
  view();
  await screen.findByText(/ยืนยันชนิดผลของ ChatGPT Ads ไม่ครบ/);
  click("แยกผลต่างทั้งแคมเปญ");
  expect(document.querySelector(".cw-tree tbody tr").textContent).toMatch(/ทั้งแคมเปญ———/);
  expect(screen.getByRole("article").textContent).toContain("ยืนยันชนิดผลลัพธ์ไม่ได้");
  expect(document.querySelector(".cw-pair tbody tr").textContent).toContain("฿210.00");
  expect(document.querySelector(".cw-pair tbody tr:nth-child(2)").textContent).not.toMatch(/70|35/);
  fireEvent.click(screen.getByText("ดูตัวเลขรายวัน"));
  const daily = await within(document.querySelector(".cw-days")).findByRole("table");
  expect([...daily.querySelectorAll("tbody tr")].every((tr) => tr.cells[2].textContent === "—")).toBe(true);
  click("ดูการตั้งค่า");
  fireEvent.click(screen.getByRole("tab", { name: "ผลลัพธ์" }));
  expect(screen.getByRole("tabpanel").textContent).toContain("ยืนยันชนิดผลลัพธ์ไม่ได้");
  expect(document.querySelector(".cx-metrics").textContent).not.toMatch(/70|35|[▲▼].*50%/);
});
it("shows a real diff without manual input or ad writes and filters observations by day", async () => {
  const row = { connection_id: "m", campaign_id: "a", level: "campaign", object_id: "a", object_name: "Summer" };
  settingSnapshots.mockResolvedValue([
    { ...row, observed_at: w.end + "T01:00Z", settings: { daily_budget: 100 } },
    { ...row, observed_at: w.today + "T01:00Z", settings: { daily_budget: 200 } },
  ]);
  view("today");
  expect(await screen.findByText(/ตรวจพบ .*งบรายวัน/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "ดูประวัติ" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /การทดลอง/ })).toBeNull();
  expect(within(screen.getByRole("article")).getByText(/รอวัดผลถึง/)).toBeTruthy();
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
  click("Meta Ads");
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
  expect(screen.getByText(/฿9,999.*ยอดบัญชี/)).toBeTruthy();
  expect(screen.queryByText("Wrong")).toBeNull();
});

it("steps through the filtered queue and keeps the selection in sync with the keyboard", async () => {
  view();
  await screen.findByText("Paid", { selector: ".ox-item b" });
  click("เรียงแคมเปญ");
  fireEvent.click(screen.getByRole("option", { name: "ตามชื่อ" }));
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
  fireEvent.change(screen.getByLabelText("ค้นหาในตาราง"), { target: { value: "GPT" } });
  expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("GPT Pixel");
  expect(screen.getByRole("button", { name: "แคมเปญก่อนหน้า" }).disabled).toBe(true);
});
it("changes daily measures and retains the raw breakdown", async () => {
  view();
  click("Meta Ads");
  const cost = await screen.findByRole("slider", { name: "ต้นทุนต่อผลรายวัน" });
  expect(cost.getAttribute("aria-valuetext")).toContain("฿15");
  click(/^ค่าแอด.*฿210/);
  const spend = screen.getByRole("slider", { name: "ค่าแอดรายวัน" });
  fireEvent.change(spend, { target: { value: 1 } });
  expect(spend.getAttribute("aria-valuetext")).toContain("฿30");
  fireEvent.click(screen.getByText(/เทียบตัวเลขทั้ง/));
  expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(10);
});

it("reconciles the inbox with active inventory, including a deadline without delivery and a short report", async ()=>{
  ads.cards = [...cards, ...copy("b","Short",5), ...copy("zero","Zero",4).map(c=>({
    ...c,metrics:{...c.metrics,leads:0,spend:90},
  }))];
  settingSnapshots.mockResolvedValue([snap("a","Summer"),snap("b","Short"),snap("zero","Zero"), {
    ...snap("z","Fresh"),settings:{status:"ACTIVE",start_time:w.today,end_time:addDays(w.today,6)},
  }]);
  render(<MemoryRouter initialEntries={["/mkt/campaigns?panel=optimize&channel=Meta%20Ads"]}>
    <CampaignsView/><Controls/>
  </MemoryRouter>);
  const queue = within(await screen.findByRole("region",{name:"คิวแคมเปญ"}));
  await queue.findByRole("button",{name:/Fresh.*จบก่อนข้อมูลครบ.*1 วัน/});
  expect(queue.getAllByRole("article")).toHaveLength(2);
  expect(queue.getAllByRole("article")[0].textContent).toMatch(/Zero.*฿360.*0 แชท/);
  click(/Fresh.*ดูวันจบ/);
  const deadline = queue.getAllByRole("article")[1];
  expect(deadline.textContent).toMatch(/0 \/ 8 วัน.*กำหนดจบ/);
  expect(deadline.textContent).not.toMatch(/฿|ตรวจแล้ว/);
  click("รอข้อมูล 1");
  expect(queue.getAllByRole("article")).toHaveLength(1);
  click(/Short.*รออีก 3 วัน/);
  expect(queue.getByText("5 / 8 วัน")).toBeTruthy();
  click(/^2 วัน · เทียบได้ 3\/4/);
  expect(location().get("optRange")).toBe("short");
  await screen.findByRole("button",{name:"รอข้อมูล 1"});
  click("รอข้อมูล 1");
  expect(screen.getByRole("article").textContent).toMatch(/Fresh.*รออีก 4 วัน/);
});
