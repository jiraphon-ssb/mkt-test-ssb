// @vitest-environment jsdom
/* หน้า Overview ระดับหน้าจอ — เขียนหลังรีวิวตัวเอง 21 ก.ย. 69 ที่พบว่าหน้านี้ไม่มีเทสคุมเลย
   3 บั๊กที่เจอตอนนั้น เทสชุดนี้ต้องจับได้ทุกข้อ */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AdsWorkspace } from "../src/modules/marketing/ads/AdsWorkspace.jsx";
import { monthClock, paceOf } from "../src/modules/marketing/ads/paceEngine.js";
import { brandAdvice } from "../src/modules/marketing/ads/overviewActions.js";
import { goalsFor } from "../src/modules/marketing/adsTargets.js";

afterEach(cleanup);
const clock = monthClock("2026-09-21");
const paceSet = (revenue, revTarget, spend, budget) => {
  const rev = paceOf({ actual: revenue, target: revTarget, clock });
  const budgetPace = paceOf({ actual: spend, target: budget, clock, direction: "spend" });
  return { rev, budget: budgetPace, advice: brandAdvice({ revPace: rev, budgetPace }) };
};
const brand = (id, name, revenue, revTarget, spend, budget) => ({
  id, name, revenue, revTarget, spend, budget, pctAds: spend / revenue, revChangePct: -8.6, channels: [],
  pace2: paceSet(revenue, revTarget, spend, budget),
});
const brands = [brand("b_td", "TEAMDEE", 1560880, 3500000, 150788.55, 210000), brand("b_ta", "t around", 264519, 600000, 57038.53, 45000)];
const model = (over = {}) => ({
  brands, revenueBasis: "total", clock, spendThrough: "2026-09-20",
  summary: { revenue: 1825399, revTarget: 4100000, spend: 207827.08, budget: 255000, revChangePct: -8.6, pctAds: 0.11 },
  overallPace: paceSet(1825399, 4100000, 207827.08, 255000),
  overallPipeline: { items: [{ key: "roas", value: 8.78, before: 8.0 }, { key: "pctAds", value: 0.1379, before: null, sense: "lower" }] }, pipelines: { b_td: { items: [] }, b_ta: { items: [] } },
  goals: { overall: {}, byBrand: {} }, actions: [], goalGaps: [], channelList: [], compareLabel: "วันเดียวกันเดือนก่อน", rangeLabel: "1 – 21 ก.ย.",
  range: { start: new Date("2026-09-01T00:00:00"), end: new Date("2026-09-22T00:00:00") },
  before: { start: new Date("2026-08-01T00:00:00"), end: new Date("2026-08-22T00:00:00") },
  scoped: [], scopedAll: [], monthView: true, ...over,
});
const ads = (status = "ready") => ({ source: "meta_pilot", pilot: { status, error: null, loadedAt: null, summary: {} },
  sales: [], salesGoals: [], cards: [], mockFallback: false, canSwitch: false, canPreview: false, setSource: () => {}, reload: () => {} });
const show = (v, adsProp = ads()) => render(<MemoryRouter><AdsWorkspace v={v} ads={adsProp} controls={null}
  ChannelCard={() => null} SalePipeline={() => null} settings={{}} updateAdsControl={() => {}} toast={() => {}} /></MemoryRouter>);

it.each([true, false])("แยกเกณฑ์ธุรกิจออกจาก %Ads ลูกค้าเก่า · โหมดเดือน %s", monthView => {
  const business = { basis: "mixed", roas: 8, pctAds: 0.12 };
  const v = model({ monthView, revenueBasis: "old",
    summary: { ...model().summary, pctAds: 0.25, adsBase: 100000, businessRates: { pctAds: 0.1, roas: 10 } },
    goals: { overall: { business: { ...business, progress: goalsFor({ roas: 10, pctAds: 0.1 }, business) } } },
    overallPipeline: { items: [{ key: "roas", value: 4, before: 5 }, { key: "pctAds", value: 0.25, before: 0.2 }] },
  });
  const { container } = show(v);
  const primary = container.querySelector(".aw-efficiency");
  expect(primary.textContent).toContain("ต่อยอดลูกค้าเก่า");
  expect(primary.textContent).toContain("25.00%");
  // ตัวเลขใหญ่เป็นยอดลูกค้าเก่า — ห้ามติด "/ ≤ เป้า" ของฐานอื่น
  for (const num of primary.querySelectorAll(".aw-metric-num")) expect(num.textContent).not.toMatch(/≤|≥/);
  expect(primary.textContent).not.toMatch(/ต้องแก้|ยังไม่ตั้งเป้า/);
  /* pace คืนมาในโหมดเดือน (อาร์ตขอ 22 ธ.ค.) แต่คิดจากอัตราฐานธุรกิจ และบอกฐานบนจอทุกครั้ง
     ROAS ฐานธุรกิจ 10× เทียบเป้า 8× = 125% · %Ads 10% เทียบเพดาน 12% */
  expect(primary.querySelectorAll(".pg").length).toBe(monthView ? 2 : 0);
  const paceLines = [...primary.querySelectorAll(".aw-business-pace")].map(el => el.textContent);
  expect(paceLines.length).toBe(monthView ? 2 : 0);
  if (monthView) {
    expect(paceLines[0]).toMatch(/เกณฑ์ยอดลูกค้าใหม่.*10\.00×.*125\.00%.*ของเป้า/);
    expect(paceLines[1]).toMatch(/เกณฑ์ยอดลูกค้าใหม่.*10\.00%.*ของเพดาน/);
  }
  const benchmark = screen.getByLabelText("เกณฑ์ธุรกิจ").textContent;
  expect(benchmark).toContain("10.00%");
  expect(benchmark).toContain("JUNTAKARN ใช้ยอดรวม");
  expect(benchmark.includes("เพดาน ≤ 12.00%")).toBe(monthView);
  expect(benchmark.includes("เป้า ≥ 8.00×")).toBe(monthView);
});

it("เป้าครบบางแบรนด์แสดงทั้งยอดจริงทุกแบรนด์และอัตราของกลุ่มเดียวกัน", () => {
  const partialTarget = { count: 3, total: 4, revenue: 1678250, target: 3356500 };
  const { container } = show(model({ revenueBasis: "new",
    summary: { ...model().summary, partialTarget, revenue: 4000000, revTarget: null, targetExcluded: ["JUNTAKARN"] },
    overallPace: paceSet(4000000, null, 200000, 255000),
    partialPace: paceOf({ actual: partialTarget.revenue, target: partialTarget.target, clock }),
  }));
  expect(container.querySelector(".aw-revenue").textContent).toContain("4,000,000");
  const text = container.querySelector(".aw-partial-target").textContent;
  for (const word of ["เป้าลูกค้าใหม่", "3/4 แบรนด์", "3,356,500", "1,678,250", "50.00%"]) expect(text).toContain(word);
  expect(container.querySelector(".aw-target-subset").textContent).toContain("เป้า 3/4 แบรนด์");
  const paceCell = container.querySelector('.aw-brandtable tbody tr [data-label="จังหวะยอด"]');
  expect(paceCell.textContent).toContain("เฉพาะ 3/4 แบรนด์");
  expect(paceCell.querySelector(".aw-track").getAttribute("aria-label")).toContain("50.00%");
  expect(screen.getByText(/จังหวะยอดไม่รวม JUNTAKARN/)).toBeTruthy();
  expect(container.querySelector(".aw-hero").textContent).not.toContain("ยังไม่ตั้งเป้า");
});

it("เข้าดูได้ครบทั้ง 4 แบรนด์ที่ควรตรวจและไม่วาดแถบศูนย์แทนเป้าที่ขาด", () => {
  const rows = [...brands, brand("b_3", "Third", 10, 100, 1, 10),
    { ...brand("b_4", "Fourth", 50, null, 10, null), incompleteAds: true }];
  const { container } = show(model({ brands: rows }));
  const list = within(screen.getByRole("region", { name: "แบรนด์ที่ควรตรวจ" }));
  expect(list.getByText("ควรตรวจ 4 แบรนด์")).toBeTruthy();
  for (const row of rows) expect(list.getByText(row.name).closest("button")).toBeTruthy();
  const fourth = within(container.querySelector(".aw-brandtable")).getByText("Fourth").closest("tr");
  expect(fourth.querySelector(".aw-track")).toBeNull();
});

it("ชี้แบรนด์ที่มีข้อมูลขาดก่อนกราฟและเปิดแบรนด์นั้นได้", () => {
  const v = model({ brands: [brands[0], { ...brands[1], incompleteAds: true }] });
  const { container } = show(v);
  const review = screen.getByRole("region", { name: "แบรนด์ที่ควรตรวจ" });
  expect(review.compareDocumentPosition(container.querySelector(".aw-hero")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(within(review).getByText("ดูตารางทุกแบรนด์"));
  expect(document.activeElement.id).toBe("aw-brands-title");
  fireEvent.click(within(review).getByRole("button", { name: /t around.*ข้อมูลค่าแอดไม่ครบ/ }));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("t around");
  expect(screen.queryByRole("region", { name: "แบรนด์ที่ควรตรวจ" })).toBeNull();
});

describe("การ์ดยอดขาย", () => {
  /* อาร์ต 10 ธ.ค. 69 "ลบ pace แบบแท่งออก" — แถบยอด + ป้ายขีดน้ำเงินซ้ำกับหน้าปัดขวา · หน้าปัดอยู่ต่อ */
  it("ฝั่งยอดไม่มีแถบจังหวะ · หน้าปัดขวายังอยู่", () => {
    const { container } = show(model());
    expect(container.querySelector(".aw-hero-main .aw-track")).toBeNull();
    expect(container.querySelector(".aw-hero-main .aw-month")).toBeNull();
    expect(container.querySelector(".aw-hero-main").textContent).not.toContain("ขีดน้ำเงิน");
    expect(container.querySelector(".aw-hero-side .pg")).toBeTruthy();
  });
  it("โชว์ยอด เป้า หน้าปัดจังหวะ และประโยคตัดสินใจที่บอกว่าต้องเร่งวันละเท่าไร", () => {
    const { container } = show(model());
    const hero = within(container.querySelector(".aw-hero"));
    // ค่าจริง / เป้า ในตัวเลขใหญ่ (อาร์ตขอ 21 ก.ย. ค่ำ — แบบเดียวกับการ์ดงบ/tile/แพลตฟอร์ม)
    expect(container.querySelector(".aw-revenue").textContent).toBe("฿1,825,399.00 / ฿4,100,000.00");
    expect(hero.getByText("44.52%")).toBeTruthy();                         // ทำได้ x ของเป้าเดือน (1,825,399 ÷ 4,100,000)
    expect(hero.getByText("63.60%")).toBeTruthy();                         // 1,825,399 ÷ (4,100,000 × 21/30)
    // ประโยคตัดสินใจย้ายไปอยู่ใต้หน้าปัดในคอลัมน์ pace (อาร์ตเคาะ 21 ก.ย. ค่ำ) — อยู่คู่กับสิ่งที่มันอธิบาย
    const side = container.querySelector(".aw-hero .aw-hero-side");
    expect(side.querySelector(".pg")).toBeTruthy();
    expect(within(side).getByText(/ช้ากว่าแผน ฿1,044,601.00/)).toBeTruthy();
    expect(within(side).getByText(/ต้องทำเฉลี่ย ฿252,733.44\/วัน อีก 9 วัน/)).toBeTruthy();
  });
  /* อาร์ต 9 ธ.ค. 69 "ภาพสองมีที่โล่ง": คอลัมน์หน้าปัดยาวกว่าซ้ายเพราะซ้ำตัวเลข → ฝั่งหน้าปัดเหลือ หน้าปัด + ประโยคตัดสินใจ + คำอธิบาย
     "ถึงวันนี้ควรได้" กับ "ที่เหลือถึงเป้า" ย้ายไปอยู่ในตัวเลขฝั่งซ้าย (ไม่หาย) */
  it("ฝั่งหน้าปัด: หัวข้อ + หน้าปัด + ประโยคตัดสินใจ · ควรได้ถึงวันนี้/ที่เหลือถึงเป้า อยู่ในตัวเลขฝั่งซ้าย · h1 คือชื่อสิ่งที่ดู", () => {
    const { container } = show(model());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("ภาพรวมทุกแบรนด์");
    const sideEl = container.querySelector(".aw-hero-side"), side = within(sideEl);
    expect(side.getByRole("heading", { name: /จังหวะทำยอด/ })).toBeTruthy();
    expect(sideEl.querySelector("dl")).toBeNull();
    const facts = within(container.querySelector(".aw-hero-main .aw-facts"));
    expect(facts.getByText(/ถึงวันนี้ควรได้/)).toBeTruthy();
    expect(facts.getByText(/ที่เหลือถึงเป้า/)).toBeTruthy();
    expect(container.querySelectorAll(".aw-hero-main .aw-facts > div")).toHaveLength(6);
  });
  /* ตรวจ UI 9 ธ.ค. 69: หัวส่วนเป็น div — มี h1 แล้วกระโดดไป h3 คนใช้โปรแกรมอ่านจอไล่หัวข้อไม่ได้ */
  it("หัวข้อของแต่ละส่วนเป็น h2 ใต้ h1 · ไม่ข้ามระดับ", () => {
    show(model());
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(h2.some((t) => t.startsWith("จังหวะทำยอด"))).toBe(true);
    expect(h2.some((t) => t.startsWith("ประสิทธิภาพ"))).toBe(true);
    expect(h2.some((t) => t.startsWith("จากความสนใจ สู่ยอดขาย"))).toBe(true);
    expect(h2.some((t) => t.startsWith("แบรนด์"))).toBe(true);
    expect(screen.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
  });
  it("ป้ายมุมการ์ด: ยอดช้า = ต้องเร่ง · งบใช้เร็ว = เฝ้าระวัง (ระบบป้ายเดียวทั้งหน้า — อาร์ตขอ 21 ก.ย. ค่ำ)", () => {
    const { container } = show(model());
    expect(container.querySelector(".aw-hero .aw-flag").textContent).toBe("ต้องเร่ง");        // ยอดรวม 63.60% = bad
    const budget = [...container.querySelectorAll(".aw-middle .aw-panel")].find((p) => p.textContent.includes("งบโฆษณา"));
    expect(budget.querySelector(".aw-flag").textContent).toBe("เฝ้าระวัง");                    // งบ 116.43% = warn ยังไม่เกินงบ
  });
});

describe("หน้าปัดจังหวะ (อาร์ตเคาะ 21 ก.ย. 69)", () => {
  /* รื้อ UI 9 ธ.ค. 69 (mockup ที่อาร์ตอนุมัติ): หน้าปัดใหญ่เหลืออันเดียว = จังหวะทำยอด
     งบย้ายเข้าแถบเดียวกับ ROAS/%Ads เป็นหน้าปัดเล็ก — คำของงบต้องยังเป็นของงบ */
  it("หน้าปัดใหญ่อันเดียว (จังหวะยอด) · งบเป็นหน้าปัดเล็กในแถบประสิทธิภาพและใช้คำของงบ", () => {
    const { container } = show(model());
    const big = [...container.querySelectorAll(".pg:not(.pg--mini)")];
    expect(big).toHaveLength(1);
    expect(big[0].closest(".aw-hero-side")).toBeTruthy();
    expect(big[0].textContent).toContain("ช้ากว่าแผน");
    const budget = [...container.querySelectorAll(".aw-middle .aw-panel")].find((p) => p.textContent.includes("งบโฆษณา"));
    expect(budget.querySelectorAll(".pg.pg--mini")).toHaveLength(1);
    expect(budget.textContent).toContain("ใช้เร็วกว่าแผน");
  });
  /* รื้อ 21 ก.ย. ค่ำ (อาร์ตให้สิทธิ์เต็ม): ฝั่งซ้ายคือ "ตัวเลือกแบรนด์" ไม่ใช่แดชบอร์ดย่อ —
     หน้าปัด 10 อันในราง 250px ทำให้การ์ดสูงจนต้องเลื่อนหาแบรนด์ · เปลี่ยนเป็นการ์ดเตี้ย:
     แถบเป้า + สถานะยอดหนึ่งบรรทัด · ค่าแอดพูดเฉพาะเมื่อมีเรื่อง (แบรนด์ปกติ = เงียบ) */
  it("ไม่มีรางแบรนด์ซ้ายแล้ว (เลือกแบรนด์จาก sidebar) — จังหวะรายแบรนด์อยู่ในตาราง · ค่าแอดเกินงบเห็นในตาราง", () => {
    const { container } = show(model());
    expect(container.querySelector(".aw-brands")).toBeNull();
    expect(container.querySelectorAll(".aw-brand")).toHaveLength(0);
    const rows = [...container.querySelectorAll(".aw-brandtable tbody tr")];
    const td = rows.find((r) => r.textContent.includes("TEAMDEE"));
    expect(td.textContent).toContain("63.70%");
    expect(td.textContent).toContain("ช้ากว่าแผน");
    const ta = rows.find((r) => r.textContent.includes("t around"));
    expect(ta.textContent).toContain("181.07%");
    expect(ta.textContent).toContain("เกินงบ");
  });
});

describe("การ์ดประสิทธิภาพ — กฎ: หนึ่งกล่องมีตัวเลขเด่นตัวเดียว", () => {
  const goals = { overall: {
    roas: { state: "set", tone: "emerald", text: "ถึงเป้า", paceState: "ontrack", kind: "rate_higher", target: 7.94, pct: 1.2021, gap: 1.6 },
    pctAds: { state: "set", tone: "amber", text: "เกินเพดานเล็กน้อย", paceState: "warn", kind: "rate_lower", target: 0.126, pct: 1.0946, gap: 0.0119 },
  }, byBrand: {} };
  it("ค่าจริง/เป้าอยู่ในตัวเลขใหญ่แบบเดียวกับ funnel (คงเครื่องหมาย ≥/≤ กัน %Ads อ่านกลับทาง) · ส่วนโค้งเปล่า", () => {
    const { container } = show(model({ goals }));
    const tiles = [...container.querySelectorAll(".aw-efficiency .aw-metric")];
    expect(tiles).toHaveLength(2);
    const roas = within(tiles[0]);
    expect(roas.getByText("ROAS")).toBeTruthy();
    expect(tiles[0].querySelector(".aw-metric-num").textContent).toBe("8.78× / ≥ 7.94×");
    expect(roas.getByText("120.21%")).toBeTruthy();
    expect(roas.getByText("ถึงเป้า")).toBeTruthy();
    // เป้าย้ายขึ้นตัวเลขใหญ่แล้ว — บรรทัดล่างห้ามพูดซ้ำ
    expect(tiles[0].textContent.match(/7\.94×/g)).toHaveLength(1);
    // หน้าปัดในกล่องต้องเป็นภาพเปล่า — ตัวเลขเด่นมีได้ตัวเดียวคือค่า ROAS
    expect(tiles[0].querySelectorAll(".pg .pg-value")).toHaveLength(0);
    expect(tiles[1].querySelector(".aw-metric-num").textContent).toBe("11.00% / ≤ 12.60%");   // ค่าจริงจาก summary.pctAds
    expect(within(tiles[1]).getByText("เกินเพดานเล็กน้อย")).toBeTruthy();
    // ป้ายหัวกล่องแบบเดียวกับ "หล่นแรงสุด" ของ funnel (อาร์ตขอ 21 ก.ย. ค่ำ) — โผล่เฉพาะกล่องที่มีเรื่อง
    expect(tiles[0].querySelector(".aw-flag")).toBeNull();                                    // ROAS ontrack = เงียบ
    expect(tiles[1].querySelector(".aw-flag").textContent).toBe("เฝ้าระวัง");                  // %Ads warn
    const badGoals = { overall: { ...goals.overall, pctAds: { ...goals.overall.pctAds, paceState: "bad", tone: "rose" } }, byBrand: {} };
    cleanup();
    const bad = show(model({ goals: badGoals }));
    const tile2 = [...bad.container.querySelectorAll(".aw-efficiency .aw-metric")][1];
    expect(tile2.querySelector(".aw-flag").textContent).toBe("ต้องแก้");
    // เทียบเดือนก่อน (อาร์ตขอ 21 ก.ย. ค่ำ): ROAS มีฐานเทียบ = บอกทิศ · %Ads ไม่มี = บอกตรงๆ
    /* อาร์ต 9 ธ.ค. 69 "ภาพสามแปลกๆ": %Ads ขึ้น "▼ 8.28% ดีขึ้น" ลูกศรลงคู่คำว่าดีขึ้น อ่านขัดกัน → บอกเป็นคำ สูงกว่า/ต่ำกว่า แล้วค่อยตัดสิน */
    expect(tiles[0].textContent).toContain("สูงกว่าเดือนก่อน 9.75% · ดีขึ้น");   // 8.78 จาก 8.00
    expect(within(tiles[0]).getByText("ดีขึ้น").className).toContain("ads-good");
    expect(tiles[0].textContent).not.toMatch(/[▲▼]/);
    expect(within(tiles[1]).getByText("เทียบเดือนก่อนไม่ได้")).toBeTruthy();
  });
  /* อาร์ต 10 ธ.ค. 69 "สะเปะสะปะ": กล่องงบใช้โครงเดียวกับกล่อง ROAS/%Ads (หัว → ตัวเลข+หน้าปัด → เส้นคั่น → สถานะ) ทุกแถวจึงตรงกัน */
  it("%Ads ลดลงจากเดือนก่อน = 'ต่ำกว่าเดือนก่อน · ดีขึ้น' · กล่องงบโครงเดียวกับกล่อง ROAS/%Ads", () => {
    const { container } = show(model({ overallPipeline: { items: [{ key: "roas", value: 8.78, before: 8.0 }, { key: "pctAds", value: 0.1379, before: 0.15, sense: "lower" }] } }));
    const tile = [...container.querySelectorAll(".aw-efficiency .aw-metric")][1];
    expect(tile.textContent).toMatch(/ต่ำกว่าเดือนก่อน 8\.0\d% · ดีขึ้น/);
    const budget = container.querySelector(".aw-budget .aw-metric");
    expect(budget.querySelector(".aw-metric-head").textContent).toContain("ค่าแอด");
    expect(budget.querySelector(".aw-metric-body .aw-metric-num")).toBeTruthy();
    expect(budget.querySelector(".aw-metric-foot .aw-budget-state")).toBeTruthy();   // สถานะอยู่ใต้เส้นคั่น ระดับเดียวกับ "ทำได้ …% ของเป้า"
    expect(budget.querySelectorAll(".aw-metric-foot .aw-facts > div")).toHaveLength(3);
    expect(container.querySelector(".aw-budget > .aw-facts")).toBeNull();
    for (const metric of container.querySelectorAll(".aw-middle--strip .aw-metric")) {
      expect([...metric.children].map(child => child.classList[0])).toEqual(["aw-metric-head", "aw-metric-body", "aw-metric-foot"]);
    }
  });
});

describe("มุมมองรายแบรนด์ (อาร์ตเคาะ 21 ก.ย. ค่ำ)", () => {
  /* การ์ด "สิ่งที่ต้องทำวันนี้" ถูกลบทั้งหมด (อาร์ตเคาะ 21 ก.ย. ค่ำ) — คำแนะนำอยู่ในคอลัมน์ "ควรทำ" ของตาราง */
  it("ไม่มีการ์ดสิ่งที่ต้องทำวันนี้อีกต่อไป · ตารางแบรนด์อยู่เฉพาะภาพรวม", () => {
    const { container } = show(model());
    expect(screen.queryByText("สิ่งที่ต้องทำวันนี้")).toBeNull();
    expect(container.querySelector(".aw-brandtable")).toBeTruthy();
  });
  it("เข้าแบรนด์แล้วตารางแบรนด์หาย — ใช้ฝั่งซ้ายสลับแบรนด์แทน", () => {
    const { container } = render(<MemoryRouter><AdsWorkspace v={model()} ads={ads()} controls={null} selected="b_ta" onSelect={() => {}}
      ChannelCard={() => null} SalePipeline={() => null} settings={{}} updateAdsControl={() => {}} toast={() => {}} /></MemoryRouter>);
    expect(container.querySelector(".aw-brandtable")).toBeNull();
    expect(screen.queryByText("สิ่งที่ต้องทำวันนี้")).toBeNull();
  });
  it("แนวโน้มแสดงเสมอ ไม่ซ่อนใน details อีกต่อไป", () => {
    const { container } = show(model());
    expect(container.querySelector("details.aw-trends-fold")).toBeNull();
    expect(screen.getByText("ตัวชี้วัดและแนวโน้ม")).toBeTruthy();
  });
});

describe("ตัวกรองช่วงวันที่บน Overview", () => {
  const rangeModel = () => model({
    monthView: false, rangeLabel: "15 – 21 ก.ย.", compareLabel: "ช่วงก่อนหน้า", overallPace: null,
    summary: { ...model().summary, prevRevenue: 1600000, prevSpend: 190000, spendChangePct: 9.38 },
    brands: brands.map((b) => ({ ...b, prevRevenue: b.revenue * .9, prevSpend: b.spend * .9, spendChangePct: 11.11, pace2: null })),
  });

  it("ใช้ภาษาของช่วงที่เลือกและไม่แสดง pace/คาดการณ์รายเดือน", () => {
    const { container } = show(rangeModel());
    // ช่วงอยู่บนตัวเลือกช่วง + หัวการ์ดยอด — ใต้ชื่อหน้าไม่พูดซ้ำแล้ว (รื้อหัวหน้า 9 ธ.ค. 69)
    expect(container.querySelector(".aw-header p")).toBeNull();
    expect(container.querySelector(".aw-hero .aw-eyebrow").textContent).toContain("15 – 21 ก.ย.");
    expect(screen.getAllByText("ช่วงที่เลือก").length).toBeGreaterThan(0);
    expect(screen.queryByText("ควรถึงวันนี้")).toBeNull();
    expect(screen.queryByText("คาดปิดเดือน")).toBeNull();
    expect(container.querySelectorAll(".pg")).toHaveLength(0);
  });

  /* อาร์ต 9 ธ.ค. 69 "ลบสูตรที่ใช้ · ทำไมไม่เอาแบบหน้าแรก" — ช่วงที่เลือกใช้กล่องประสิทธิภาพ + funnel แบบเดียวกับเดือนนี้ */
  it("ประสิทธิภาพเป็นกล่อง ROAS/%Ads แบบหน้าเดือน · ไม่มีสูตรที่ใช้ · เทียบช่วงก่อนหน้า ไม่พูดเรื่องเป้า", () => {
    const { container } = show(rangeModel());
    expect(container.querySelector(".aw-formula")).toBeNull();
    expect(container.textContent).not.toContain("สูตรที่ใช้");
    const boxes = container.querySelectorAll(".aw-efficiency .aw-metric");
    expect(boxes).toHaveLength(2);
    expect(boxes[0].querySelector(".aw-metric-num").textContent).toBe("8.78×");
    expect(boxes[0].querySelector(".aw-metric-head small").textContent).toBe("ยอดรวม");
    expect(boxes[1].querySelector(".aw-metric-head small").textContent).toBe("ต่อยอดรวม");
    const foot = boxes[0].querySelector(".aw-metric-foot").textContent;
    expect(foot).toContain("สูงกว่าช่วงก่อนหน้า 9.75%");
    expect(foot).not.toContain("ยังไม่ตั้งเป้า");
    expect(foot).not.toContain("เดือนก่อน");
  });
  it("funnel แสดงช่วงอ้างอิงที่ใช้เทียบอัตราระหว่างขั้น", () => {
    const seen = [];
    const { container } = render(<MemoryRouter><AdsWorkspace v={rangeModel()} ads={ads()} controls={null}
      ChannelCard={() => null} SalePipeline={(p) => { seen.push(p); return null; }} settings={{}} updateAdsControl={() => {}} toast={() => {}} /></MemoryRouter>);
    expect(seen.at(-1)).toMatchObject({ row: true, gauge: true, vsLabel: "ช่วงก่อนหน้า", goals: null });
    const journey = container.querySelector(".aw-journey");
    expect(journey.querySelector(".aw-section-label").textContent).toContain("เทียบ ช่วงก่อนหน้า");
    expect(seen.at(-1).previousLabel).toBe("ช่วงก่อนหน้า");
  });

  it("ตารางแบรนด์เทียบช่วงก่อนหน้าและยังเปิดรายละเอียดแบรนด์ได้", () => {
    const onSelect = vi.fn();
    render(<MemoryRouter><AdsWorkspace v={rangeModel()} ads={ads()} controls={null} selected={null} onSelect={onSelect}
      ChannelCard={() => null} SalePipeline={() => null} settings={{}} updateAdsControl={() => {}} toast={() => {}} /></MemoryRouter>);
    const table = document.querySelector(".aw-brandtable");
    expect(within(table).getByRole("columnheader", { name: "เทียบช่วงก่อนหน้า" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("row", { name: /TEAMDEE/ })).getByText("฿1,560,880.00"));
    expect(onSelect).toHaveBeenCalledWith("b_td");
  });
});

describe("ตารางแบรนด์", () => {
  it("กดที่ไหนก็ได้ในแถวเพื่อเลือกแบรนด์ (คำอธิบายใต้ตารางบอกแบบนั้น)", () => {
    const onSelect = vi.fn();
    render(<MemoryRouter><AdsWorkspace v={model()} ads={ads()} controls={null} selected={null} onSelect={onSelect}
      ChannelCard={() => null} SalePipeline={() => null} settings={{}} updateAdsControl={() => {}} toast={() => {}} /></MemoryRouter>);
    const row = screen.getByRole("row", { name: /t around/ });
    // ช่องจังหวะพูดเป็นประโยคเหมือนทุกที่ (เลข + คำสถานะ) ไม่ใช่ตัวเลขเปล่าที่ต้องเดาว่าคือ % ของอะไร
    expect(within(row).getByText(/62\.98% ช้ากว่าแผน/)).toBeTruthy();
    expect(within(row).getByText(/181\.07% เกินงบ/)).toBeTruthy();
    fireEvent.click(within(row).getByText("฿264,519.00"));      // กดที่ช่องยอด ไม่ใช่ชื่อแบรนด์
    expect(onSelect).toHaveBeenCalledWith("b_ta");
  });
});

/* 25 ก.ย. (รีวิว UX ข้อ 2–4): เปอร์เซ็นต์สองตัวต้องบอกว่าเทียบกับอะไร · งบใช้ช้าห้ามเรียก "ตามแผน" · "ควรทำ" ห้ามเหมือนกันทุกแถว */
describe("ป้ายเปอร์เซ็นต์และคำแนะนำ", () => {
  const slowSpender = brand("b_jd", "JK Design", 20789, 100000, 3000, 20000);   // งบ 21.42% ของที่ควรใช้ (ตัดไม่ปัด)
  const v = () => model({ brands: [...brands, slowSpender], pipelines: { b_td: { items: [] }, b_ta: { items: [] }, b_jd: { items: [] } } });

  it("ตารางแบรนด์: แถบยอดบอก % ของเป้าเดือนของแบรนด์นั้น (ไม่ใช่เป้ารวม)", () => {
    const { container } = show(v());
    const row = [...container.querySelectorAll(".aw-brandtable tbody tr")].find((r) => r.textContent.includes("TEAMDEE"));
    expect(row.querySelector(".aw-track").getAttribute("aria-label")).toContain("44.59%");   // 1,560,880 ÷ 3,500,000
    expect(row.textContent).not.toContain("ของเป้ารวม");
  });
  it("หัวการ์ด: 'ของเป้าทั้งเดือน' กับ 'ของที่ควรได้ถึงวันนี้' — คนละตัวหาร อ่านแล้วไม่สับสน", () => {
    const { container } = show(v());
    const hero = container.querySelector(".aw-hero");
    expect(hero.textContent).toContain("ของเป้าทั้งเดือน");
    expect(hero.textContent).toContain("ของที่ควรได้ถึงวันนี้");
  });
  it("งบที่ใช้ช้ากว่าแผนชัดเจน = 'ใช้ช้ากว่าแผน' ไม่ใช่ 'ตามแผน' · คำแนะนำไม่ซ้ำกันทุกแถว", () => {
    const { container } = show(v());
    const row = [...container.querySelectorAll("tr")].find((r) => r.textContent.includes("JK Design"));
    expect(row.textContent).toContain("21.42% ใช้ช้ากว่าแผน");
    expect(row.textContent).not.toContain("ตามแผน ");
    const advice = [...container.querySelectorAll("tbody tr")].map((r) => r.lastElementChild?.textContent);
    expect(new Set(advice).size).toBeGreaterThan(1);
  });
});

describe("รีวิว UX 25 ก.ย. ข้อ 10 และ 16", () => {
  it("ROAS/%Ads ที่ยังไม่ตั้งเป้า = 'ยังไม่ตั้งเป้า' ไม่ใช่ 'ทำได้ — ยังตัดสินใจไม่ได้'", () => {
    const { container } = show(model());
    const eff = container.querySelector(".aw-efficiency");
    expect(eff.textContent).not.toContain("ยังตัดสินใจไม่ได้");
    expect(eff.textContent).toContain("ยังไม่ตั้งเป้า");
  });
  it("ตารางแบรนด์: ทุกช่องมี data-label ให้จอมือถือแสดงเป็นการ์ดได้ (ชื่อหัวคอลัมน์ตรงกับ thead)", () => {
    const { container } = show(model());
    const heads = [...container.querySelectorAll(".aw-brandtable thead th")].slice(1).map((th) => th.textContent);
    for (const row of container.querySelectorAll(".aw-brandtable tbody tr")) {
      expect([...row.querySelectorAll("td")].map((td) => td.dataset.label)).toEqual(heads);
    }
  });
});

/* อาร์ตสั่งลบกล่องเงินจริงออกจากหน้า (10 ธ.ค. 69) — เงินเข้ายังเห็นได้ในคอลัมน์ "เงินเข้า" ของตารางแบรนด์ */
describe("เงินเข้า (ไม่มีกล่องเงินจริงแล้ว)", () => {
  const row = (p) => ({ tracked: true, spend: 100000, revenue: 1131214, cash: 848244, deposits: 130, depositValue: 1140104, gap: -282970, cashPerSpend: 8.48244, cancelled: 0, cancelledValue: 0, refunds: 0, ...p });
  const cash = { overall: { ...row({ cash: 3309446.88, gap: 159156, cashPerSpend: 10.339 }), excluded: ["JUNTAKARN"] },
    byBrand: { b_td: row({ cash: 2461202.88, gap: 442126, revenue: 2019076.88 }), b_ta: row({ tracked: false, cash: null, deposits: null, depositValue: null, gap: null, cashPerSpend: null, cancelled: 2, cancelledValue: 588 }) } };

  it("มีข้อมูลเงินเข้าก็ไม่ขึ้นกล่องเงินจริง", () => {
    const { container } = show(model({ cash }));
    expect(screen.queryByRole("group", { name: "เงินจริง" })).toBeNull();
    expect(container.textContent).not.toContain("เงินเข้าต่อค่าแอด");
  });
  it("ตารางแบรนด์มีคอลัมน์เงินเข้า (ไม่รู้ = —) · data-label ตรงหัวคอลัมน์", () => {
    const { container } = show(model({ cash }));
    const heads = [...container.querySelectorAll(".aw-brandtable thead th")].map((th) => th.textContent);
    expect(heads).toContain("เงินเข้า");
    const cells = [...container.querySelectorAll('.aw-brandtable td[data-label="เงินเข้า"]')].map((td) => td.textContent);
    expect(cells).toEqual(["฿3,309,446.88", "—", "฿2,461,202.88"]);   // แถวแบรนด์เรียงตามความด่วน (27 ก.ย.) — t around (ไม่มีเงินเข้า) มาก่อน TEAMDEE
  });
  it("ข้อมูลตัวอย่าง (ไม่มี cash) = ไม่มีคอลัมน์เงินเข้า", () => {
    const { container } = show(model());
    expect(container.querySelector('.aw-brandtable td[data-label="เงินเข้า"]')).toBeNull();
  });
});

/* 26 ก.ย. (สเปก overview-cash): เชิงอรรถรวมที่ "สูตรและที่มา" · คงเฉพาะข้อความเตือนสถานะข้อมูล · ระหว่างโหลดไม่โชว์ค่าหลอก */
describe("เชิงอรรถที่เดียว + สถานะโหลด", () => {
  const withExcluded = () => model({ summary: { ...model().summary, excludedWaiting: ["JUNTAKARN"], targetExcluded: ["t around"] },
    overallPipeline: { ...model().overallPipeline, excluded: ["JUNTAKARN"] } });
  it("เนื้อหาหลักไม่มีเชิงอรรถ (.aw-key) นอก 'สูตรและที่มา' · ป้ายสั้น 'ไม่รวม' ยังอยู่ข้างตัวเลขรวม", () => {
    const { container } = show(withExcluded());
    const stray = [...container.querySelectorAll(".aw-layout .aw-key")].filter((n) => !n.closest(".aw-trend, .aw-trends, [class*=trend]"));
    expect(stray.map((n) => n.textContent)).toEqual([]);
    expect(container.querySelector(".aw-hero").textContent).toContain("ไม่รวม JUNTAKARN");
    expect(container.querySelector(".aw-efficiency details")).toBeNull();                        // "สูตรที่ใช้" ย้ายไปรวม
  });
  /* อาร์ต 9 ธ.ค. 69: "ลบทิ้งไป" — สูตรและที่มา / อ่านกราฟนี้อย่างไร / ดูข้อมูลเป็นตาราง ไม่อยู่บนหน้านี้แล้ว */
  it("ไม่มีส่วนพับ 'สูตรและที่มา' · 'อ่านกราฟนี้อย่างไร' · 'ดูข้อมูลเป็นตาราง' บนหน้า", () => {
    const { container } = show(withExcluded());
    expect(screen.queryByText("สูตรและที่มา")).toBeNull();
    expect(screen.queryByText("อ่านกราฟนี้อย่างไร")).toBeNull();
    expect(screen.queryByText("ดูข้อมูลเป็นตาราง")).toBeNull();
    expect(container.querySelector(".aw-notes")).toBeNull();
  });
  it("ข้อความเตือนสถานะข้อมูลยังอยู่ในกล่อง (ค่าแอดค้าง)", () => {
    const stale = model({ overallPace: { ...model().overallPace, budget: { ...model().overallPace.budget, reason: "stale" } } });
    show(stale);
    expect(screen.getByText(/ยังตัดสินจังหวะงบไม่ได้/)).toBeTruthy();
  });
  it("กำลังโหลด = ไม่โชว์ hero/หน้าปัด/ตาราง (เดิมขึ้น 'ยังไม่ตั้งเป้า' · 'ตามแผน' · 0)", () => {
    const { container } = show(model(), ads("loading"));
    expect(container.querySelector(".aw-hero")).toBeNull();
    expect(container.querySelector(".aw-brandtable")).toBeNull();
    expect(screen.getByText(/กำลังโหลดตัวเลขจริง/)).toBeTruthy();
  });
});


describe("ภาพรวม — โหลดไม่สำเร็จ / มุมช่วงวัน (ชุด A ข้อ 5)", () => {
  it("มุมเดือนโหลดพัง = ไม่โชว์ hero/ตาราง (เดิม ฿0.00 · ยังไม่ตั้งเป้า)", () => {
    const { container } = show(model(), ads("error"));
    expect(container.querySelector(".aw-hero")).toBeNull();
    expect(container.querySelector(".aw-brandtable")).toBeNull();
  });
  it("มุมช่วงวัน: กำลังโหลด / โหลดพัง = ไม่โชว์ตัวเลข", () => {
    for (const st of ["loading", "error"]) {
      const { container, unmount } = show(model({ monthView: false }), ads(st));
      expect(container.querySelector(".aw-hero")).toBeNull();
      unmount();
    }
  });
});

/* ชุด C ข้อ 13: งบติดลบเคยขึ้น "งบคงเหลือ ฿-7,780.32" → ต้องเป็น "ใช้เกินงบ ฿7,780.32" */
describe("ใช้เกินงบ", () => {
  it("ยอดจ่ายที่มีเศษสตางค์บวกงบคงเหลือแล้วตรงกับงบที่แสดง", () => {
    const spend = 184535.401175, budget = 438000;
    const { container } = show(model({ overallPace: paceSet(1825399,4100000,spend,budget), summary: { ...model().summary, spend, budget } }));
    const text = container.querySelector(".aw-budget").textContent;
    expect(text).toContain("฿184,535.40");
    expect(text).toContain("งบคงเหลือ฿253,464.60");
  });
  it("ค่าแอดเกินงบ = ป้าย 'ใช้เกินงบ' กับยอดบวก ไม่ใช่งบคงเหลือติดลบ", () => {
    const over = paceSet(1825399, 4100000, 262780.32, 255000);
    const { container } = show(model({ overallPace: over, summary: { ...model().summary, spend: 262780.32 } }));
    const facts = [...container.querySelectorAll(".aw-facts > div")].map((d) => d.textContent);
    expect(facts.some((t) => t.startsWith("ใช้เกินงบ") && t.includes("฿7,780.32"))).toBe(true);
    expect(container.textContent).not.toContain("฿-");
  });
});


/* ทดสอบละเอียดรอบ 2: ยอดขาย/เป้าโหลดพัง = บอกตรงๆ + ลองใหม่ ห้ามขึ้น "ยังไม่ตั้งเป้า" (อ่านเป็นว่าทีมขายยังไม่ตั้ง) */
it("ยอดขายหรือเป้าโหลดไม่สำเร็จ = กล่องแจ้ง + ลองใหม่ · ไม่ขึ้น 'ยังไม่ตั้งเป้า'", () => {
  const broken = { ...ads(), pilot: { ...ads().pilot, salesFailed: true } };
  const { container } = show(model(), broken);
  expect(screen.getByRole("alert").textContent).toContain("โหลดยอดขายและเป้าไม่สำเร็จ");
  expect(within(screen.getByRole("alert")).getByRole("button", { name: "ลองใหม่" })).toBeTruthy();
  // ข้อความที่อ่านเป็น "ทีมขายยังไม่ตั้ง / ไม่มีข้อมูล" ห้ามขึ้น (ประโยคในกล่องแจ้งที่บอกว่า "ไม่ได้แปลว่ายังไม่ตั้งเป้า" ขึ้นได้)
  expect(container.textContent).not.toMatch(/ยังไม่ตั้งเป้าเดือนนี้|เป้าเดือนนี้ยังไม่ตั้งเป้า|ยังไม่มีข้อมูล/);
});

/* ทดสอบละเอียดรอบ 2 (หน้าจริง): ช่วง 1–30 มิ.ย. แต่ค่าแอดในระบบเริ่ม 18 มิ.ย. → ROAS 32.35× (ยอดขายทั้งเดือน ÷ ค่าแอดครึ่งเดือน) ไม่มีคำเตือน */
it("ช่วงที่เลือกเริ่มก่อนวันแรกที่มีค่าแอด = แจ้งชัด + ROAS/%Ads ไม่แสดง", () => {
  const early = { ...ads(), pilot: { ...ads().pilot, summary: { from: "2026-09-10" } } };
  const { container } = show(model({ monthView: false, rangeLabel: "1 – 21 ก.ย.", compareLabel: "ช่วงก่อนหน้า", overallPace: null,
    brands: brands.map((b) => ({ ...b, prevRevenue: b.revenue, prevSpend: b.spend, spendChangePct: 0, pace2: null })) }), early);
  expect(screen.getByRole("alert").textContent).toContain("ระบบมีข้อมูลค่าแอดตั้งแต่ 10 ก.ย.");
  expect(container.querySelector(".aw-efficiency .aw-metric-num").textContent).toBe("—");
});
it("มุมมองเดือน: เดือนที่เริ่มก่อนวันแรกที่มีค่าแอด = แจ้ง + ROAS ไม่แสดง", () => {
  const early = { ...ads(), pilot: { ...ads().pilot, summary: { from: "2026-09-10" } } };
  show(model(), early);
  expect(screen.getByRole("alert").textContent).toContain("ระบบมีข้อมูลค่าแอดตั้งแต่ 10 ก.ย.");
  expect(document.body.textContent).not.toContain("8.78×");
});

/* ทดสอบแบบผู้ใช้จริง: %Ads (ยิ่งน้อยยิ่งดี) เคยขึ้น "ทำได้ 146.52% เกินเป้า" อ่านเป็นข่าวดี */
it("%Ads บอกเป็น % ของเพดาน ไม่ใช่ 'ทำได้' · ROAS บอกเป็น % ของเป้า", () => {
  const goals = { overall: { roas: { target: 8, pct: 1.0975, paceState: "ontrack", kind: "rate_higher" }, pctAds: { target: 0.1, pct: 1.379, paceState: "bad", kind: "rate_lower" } }, byBrand: {} };
  const { container } = show(model({ goals }));
  const foot = [...container.querySelectorAll(".aw-metric-foot")].map((f) => f.textContent);
  expect(foot.some((t) => /ทำได้ 109\.75% ของเป้า/.test(t))).toBe(true);
  expect(foot.some((t) => /137\.90% ของเพดาน · เกินเพดาน/.test(t))).toBe(true);
  expect(foot.some((t) => /ทำได้ 137/.test(t))).toBe(false);
});

/* ทดสอบแบบผู้ใช้จริง: หัวหน้าบอก "1 – 27 ก.ย." แต่ค่าแอดดึงวันละครั้งตอนเช้า มีถึงเมื่อวาน — ไม่มีที่ไหนบอก */
it("กล่องงบบอกว่าค่าแอดมีถึงวันไหน เมื่อยังไม่ถึงวันนี้ · วันที่แสดงแบบไทย", () => {
  const { container } = show(model({ spendThrough: "2026-09-20" }));
  expect(container.textContent).toContain("ค่าแอดถึง 20 ก.ย.");
  expect(container.textContent).not.toContain("2026-09-20");
});

/* อาร์ตเคาะ 27 ก.ย.: จังหวะคิดถึงวันที่ข้อมูลครบ → ทุกคำว่า "ถึงวันนี้" ต้องบอกวันนั้นแทน ไม่งั้นตัวเลขกับคำขัดกัน */
it("มี asOf: ป้ายจังหวะบอกวันที่ใช้คิด ไม่ใช่ 'วันนี้'", () => {
  const { container } = show(model({ asOf: "2026-09-20" }));
  const t = container.textContent;
  expect(t).toContain("ถึง 20 ก.ย. ควรได้");
  expect(t).not.toContain("ขีดน้ำเงิน =");
  expect(t).toContain("ควรใช้ถึง 20 ก.ย.");
  expect(t).toContain("ของที่ควรได้ถึง 20 ก.ย.");
  expect(t).not.toMatch(/ถึงวันนี้|ใช้วันนี้/);
});

/* ทดสอบแบบใช้งานจริง 27 ก.ย. (อาร์ต "แก้เลยตามนี้"): บรรทัดสรุปบนสุด + ตารางแบรนด์เรียงตามความด่วน */
describe("บรรทัดสรุปผู้บริหาร · ตารางเรียงตามความด่วน", () => {
  /* อาร์ต 9 ธ.ค. 69 "ไม่เอาแบรนด์ขึ้นมาตรงนี้": หัวหน้าไม่มีบรรทัด "ดูก่อน <แบรนด์>" แล้ว — ตารางแบรนด์ข้างล่างเรียงตามความด่วนอยู่แล้ว */
  it("หัวหน้าไม่มีบรรทัดสรุปชื่อแบรนด์", () => {
    const { container } = show(model());
    expect(container.querySelector(".aw-digest")).toBeNull();
    expect(container.querySelector(".aw-toolbar").textContent).not.toMatch(/ดูก่อน|t around|TEAMDEE/);
  });
  it("หัวหน้า: ไม่มีบรรทัดวันที่ซ้ำกับตัวเลือกช่วง · เดือนนี้ไม่มีชิปเทียบที่กดไม่ได้ · ตัวกรองอยู่แถวเดียวกับชื่อ", () => {
    const { container } = render(<MemoryRouter><AdsWorkspace v={model()} ads={ads()} controls={<button type="button">ช่วง</button>} onSelect={() => {}}
      ChannelCard={() => null} SalePipeline={() => null} settings={{}} updateAdsControl={() => {}} toast={() => {}} /></MemoryRouter>);
    const header = container.querySelector(".aw-header");
    expect(header.querySelector("h1").textContent).toBe("ภาพรวมทุกแบรนด์");
    expect(header.querySelector("p")).toBeNull();
    expect(header.querySelector(".aw-controls")).toBeTruthy();
  });
  /* อาร์ต 9 ธ.ค. 69: "ลบออก ตั้งค่ามีในปุ่มละหนิ · ตัวกรองย้ายไปริมๆ" — หัวหน้าเหลือ ชื่อ (ซ้าย) · ตัวกรอง (ชิดขวา) */
  it("หัวหน้าไม่มีป้ายข้อมูลตัวอย่าง/ปุ่มตั้งค่า (อยู่ในปุ่มเมนูแล้ว) · ตัวกรองเป็นตัวสุดท้ายของแถว", () => {
    const demo = { ...ads(), source: "mock" };
    for (const v of [model(), model({ monthView: false, rangeLabel: "15 – 21 ก.ย.", overallPace: null, brands: brands.map((b) => ({ ...b, pace2: null })) })]) {
      const { container } = render(<MemoryRouter><AdsWorkspace v={v} ads={demo} controls={<button type="button">ช่วง</button>} onSelect={() => {}}
        ChannelCard={() => null} SalePipeline={() => null} settings={{}} updateAdsControl={() => {}} toast={() => {}} /></MemoryRouter>);
      const header = container.querySelector(".aw-header");
      expect(within(header).queryByRole("link", { name: /ตั้งค่า/ })).toBeNull();
      expect(header.querySelector(".aw-demo, .aw-header-actions")).toBeNull();
      expect(header.lastElementChild.classList.contains("aw-controls")).toBe(true);
      cleanup();
    }
  });
  it("ตารางแบรนด์: แถวภาพรวมบนสุด แล้วเรียงแบรนด์ที่ด่วนกว่าก่อน (t around เกินงบ มาก่อน TEAMDEE)", () => {
    const { container } = show(model());
    const names = [...container.querySelectorAll(".aw-brandtable tbody th")].map((th) => th.textContent);
    expect(names[0]).toBe("ภาพรวมทุกแบรนด์");
    expect(names.slice(1).map((n) => ["t around", "TEAMDEE"].find((x) => n.endsWith(x)))).toEqual(["t around", "TEAMDEE"]);
  });
  /* ตรวจรอบ 28 ก.ย.: แถบเลือกแบรนด์เรียงตามลำดับเดิม แต่ตารางเรียงตามความด่วน — สองที่ต้องเรียงเหมือนกัน */

  /* รีวิวท้าย branch: กฎผัง hero 2 คอลัมน์ของเดือนนี้ไปโดน hero มุมช่วงวัน (ซึ่งมีลูกคนละแบบ) จนเนื้อหาเบียดคอลัมน์ขวา
     → ผัง split ต้องผูกกับคลาสของเดือนนี้เท่านั้น */
  it("ผัง hero แบบแบ่งซ้าย-ขวาใช้เฉพาะเดือนนี้ · มุมช่วงวันไม่ใช้", () => {
    const { container, unmount } = show(model());
    expect(container.querySelector(".aw-hero").classList.contains("aw-hero--split")).toBe(true);
    expect(container.querySelector(".aw-middle").classList.contains("aw-middle--strip")).toBe(true);
    unmount();
    const r = show(model({ monthView: false, overallPace: null, brands: brands.map((b) => ({ ...b, prevRevenue: b.revenue, prevSpend: b.spend, spendChangePct: 0, pace2: null })) }));
    expect(r.container.querySelector(".aw-hero").classList.contains("aw-hero--split")).toBe(false);
    expect(r.container.querySelector(".aw-middle--strip")).toBeNull();
  });
  /* รีวิวท้าย branch: เอารางแบรนด์ออกแล้ว พอเลือกแบรนด์ ตารางแบรนด์หาย — ไม่มีทางกลับภาพรวมในหน้า (มือถือต้องเปิดลิ้นชักก่อน) */
  it("ดูแบรนด์เดียวอยู่: หัวหน้ามีปุ่มกลับภาพรวมทุกแบรนด์", () => {
    const onSelect = vi.fn();
    render(<MemoryRouter><AdsWorkspace v={model()} ads={ads()} controls={null} ChannelCard={() => null} SalePipeline={() => null}
      settings={{}} updateAdsControl={() => {}} toast={() => {}} selected="b_td" onSelect={onSelect} /></MemoryRouter>);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("TEAMDEE");
    fireEvent.click(screen.getByRole("button", { name: /ภาพรวมทุกแบรนด์/ }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });
  it("ช่วงวัน: ไม่มีรางแบรนด์ — กดแถวตารางเพื่อเลือกแบรนด์", () => {
    const onSelect = vi.fn();
    const { container } = render(<MemoryRouter><AdsWorkspace v={model({ monthView: false, overallPace: null, brands: brands.map((b) => ({ ...b, prevRevenue: b.revenue, prevSpend: b.spend, spendChangePct: 0, pace2: null })) })}
      ads={ads()} controls={null} ChannelCard={() => null} SalePipeline={() => null} settings={{}} updateAdsControl={() => {}} toast={() => {}} selected={null} onSelect={onSelect} /></MemoryRouter>);
    expect(container.querySelector(".aw-brands")).toBeNull();
    fireEvent.click([...container.querySelectorAll(".aw-brandtable tbody tr")].find((r) => r.textContent.includes("t around")));
    expect(onSelect).toHaveBeenCalledWith("b_ta");
  });
});

/* ตรวจรอบ 27 ก.ย. ดึก: ช่วง "วันนี้" ขึ้น ฿0.00 · ▼ 100.00% แดงทั้งหน้า ทั้งที่ข้อมูลดึงวันละครั้งตอนเช้า (ของวันนี้ยังไม่มา)
   → ยังไม่มีตัวเลขของวันนี้ = บอกว่าจะเข้าเมื่อไร + ปุ่มดูเมื่อวาน ไม่โชว์การเทียบที่หลอกตา */
describe("ช่วงวันนี้ที่ข้อมูลยังไม่เข้า", () => {
  const zero = (b) => ({ ...b, revenue: 0, spend: 0, prevRevenue: b.revenue, prevSpend: b.spend, revChangePct: -100, spendChangePct: -100, pace2: null });
  const todayModel = (over = {}) => model({ monthView: false, rangeLabel: "27 ก.ย. 2569", compareLabel: "ช่วงก่อนหน้า", overallPace: null, dataThrough: "2026-09-26",
    range: { start: new Date("2026-09-27T00:00:00"), end: new Date("2026-09-28T00:00:00") },
    summary: { ...model().summary, revenue: 0, spend: 0, revChangePct: -100, spendChangePct: -100 }, brands: brands.map(zero), ...over });
  const showToday = (v) => render(<MemoryRouter initialEntries={["/mkt/ads?period=today&compare=prev"]}><AdsWorkspace v={v} ads={{ ...ads(), pilot: { ...ads().pilot, summary: { provisionalToday: true } } }} controls={null} todayOnly
    ChannelCard={() => null} SalePipeline={() => null} settings={{}} updateAdsControl={() => {}} toast={() => {}} /></MemoryRouter>);
  it("ค่าแอดและยอดขายเป็น 0 = กล่องบอกว่าข้อมูลเข้าพรุ่งนี้ + ลิงก์ดูเมื่อวาน · ไม่มี ▼ 100.00%", () => {
    const { container } = showToday(todayModel());
    const box = container.querySelector(".aw-today-pending");
    expect(box.textContent).toContain("ข้อมูลของ 27 ก.ย. 2569 ยังไม่เข้า");
    expect(box.textContent).toContain("ตอนนี้มีข้อมูลถึง 26 ก.ย.");
    // ลิงก์ไปวันล่าสุดที่มีข้อมูลจริง ไม่ใช่ "เมื่อวาน" (หลังเที่ยงคืนก่อนตี 5 เมื่อวานก็ยังไม่มีข้อมูล) · คงตัวกรองอื่นไว้
    const link = within(box).getByRole("link", { name: "ดูข้อมูลล่าสุด (26 ก.ย.)" });
    expect(link.getAttribute("href")).toBe("/mkt/ads?period=custom&compare=prev&from=2026-09-26&to=2026-09-26");
    expect(container.textContent).not.toContain("100.00%");
    expect(container.querySelector(".ads-source-flag")).toBeNull();   // ไม่พูดซ้ำบนแถบที่มา
  });
  it("มีตัวเลขของวันนี้แล้ว (เช่นกดดึงเอง) = แสดงหน้าปกติ", () => {
    const { container } = showToday(todayModel({ summary: { ...model().summary, revenue: 0, spend: 120.5 } }));
    expect(container.querySelector(".aw-today-pending")).toBeNull();
  });
  it("เมื่อวานตอนดึก (ก่อนรอบตี 5) ก็ขึ้นกล่องเดียวกัน — ช่วงอยู่หลังวันที่มีข้อมูล", () => {
    const { container } = show(todayModel({ rangeLabel: "27 ก.ย. 2569" }));
    expect(container.querySelector(".aw-today-pending")).toBeTruthy();
  });
  it("ช่วงที่มีข้อมูลแล้วแต่ยอดเป็น 0 จริง = หน้าปกติ (ไม่ใช่ข้อมูลยังไม่เข้า)", () => {
    const { container } = show(todayModel({ dataThrough: "2026-09-27" }));
    expect(container.querySelector(".aw-today-pending")).toBeNull();
  });
});

/* รีวิวโค้ด 28 ก.ย.: วันที่ 1 ของเดือน (ค่าเริ่มต้น "เดือนนี้") ช่วงว่างเพราะข้อมูลถึงสิ้นเดือนก่อน — เดิมขึ้น ฿0.00 · ทำได้ 0.00% */
it("เดือนนี้วันที่ 1 (ยังไม่มีข้อมูลของเดือนนี้) = กล่องข้อมูลยังไม่เข้า ไม่ใช่ ฿0.00", () => {
  const empty = model({ rangeLabel: "1 ต.ค. 2569", dataThrough: "2026-09-30",
    range: { start: new Date("2026-10-01T00:00:00"), end: new Date("2026-10-01T00:00:00") },
    summary: { ...model().summary, revenue: 0, spend: 0 } });
  const { container } = show(empty);
  expect(container.querySelector(".aw-today-pending").textContent).toContain("ข้อมูลของ 1 ต.ค. 2569 ยังไม่เข้า");
  expect(container.querySelector(".aw-hero")).toBeNull();
});

/* ตรวจ 10 พ.ย.: ไฟล์ Google / ChatGPT มีถึงวันที่ 5 — การ์ดงบรวมของแบรนด์ยังนับจังหวะถึงเมื่อวาน ต้องบอกว่าช่องทางไหนข้อมูลยังไม่ครบ */
it("กล่องงบของแบรนด์บอกช่องทางที่ข้อมูลไฟล์ค้าง", () => {
  const td = { ...brands[0], channels: [{ key: "Meta Ads", dataThrough: null }, { key: "Google Ads", dataThrough: "2026-11-05" }, { key: "ChatGPT Ads", dataThrough: "2026-11-05" }] };
  const { container } = render(<MemoryRouter><AdsWorkspace v={model({ brands: [td, brands[1]] })} ads={ads()} controls={null} selected="b_td" onSelect={() => {}}
    ChannelCard={() => null} SalePipeline={() => null} settings={{}} updateAdsControl={() => {}} toast={() => {}} /></MemoryRouter>);
  expect(container.querySelector(".aw-file-stale").textContent).toBe("Google Ads · ChatGPT Ads ข้อมูลจากไฟล์มีถึง 5 พ.ย. · จังหวะงบรวมอาจต่ำกว่าจริงจนกว่าจะอัปโหลดครบ");
});
it("ไม่มีช่องทางที่ไฟล์ค้าง = ไม่มีป้าย", () => {
  const { container } = render(<MemoryRouter><AdsWorkspace v={model()} ads={ads()} controls={null} selected="b_td" onSelect={() => {}}
    ChannelCard={() => null} SalePipeline={() => null} settings={{}} updateAdsControl={() => {}} toast={() => {}} /></MemoryRouter>);
  expect(container.querySelector(".aw-file-stale")).toBeNull();
});

/* อาร์ต 9 ธ.ค. 69 "ลบอันนี้ออก": หน้าแบรนด์เลิกแท็บ "รายละเอียดแผน" (ตัวเลขซ้ำกับการ์ดยอด/งบด้านบน)
   เหลือส่วนแพลตฟอร์มอย่างเดียว ไม่ต้องมีแถบแท็บ */
it("หน้าแบรนด์: ไม่มีแท็บรายละเอียดแผน · การ์ดแพลตฟอร์มแสดงเลย ไม่ต้องกดแท็บ", () => {
  const ch = { key: "Meta Ads" };
  const td = { ...brands[0], channels: [ch] };
  const Card = ({ c }) => <div data-testid="chan">{c.key}</div>;
  render(<MemoryRouter><AdsWorkspace v={model({ brands: [td, brands[1]] })} ads={ads()} controls={null} selected="b_td" onSelect={() => {}}
    ChannelCard={Card} SalePipeline={() => null} settings={{}} updateAdsControl={() => {}} toast={() => {}} /></MemoryRouter>);
  expect(screen.queryByRole("tab", { name: "รายละเอียดแผน" })).toBeNull();
  expect(screen.queryByText("รายละเอียดแผน")).toBeNull();
  expect(document.querySelector(".aw-plan")).toBeNull();
  expect(screen.getAllByTestId("chan").map((e) => e.textContent)).toEqual(["Meta Ads"]);
});
