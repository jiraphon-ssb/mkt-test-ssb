// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { RevenueTrace } from "../src/modules/marketing/ads/RevenueTrace.jsx";
import { revenueTrace } from "../src/modules/marketing/ads/revenueTrace.js";
import { GoalMatrix } from "../src/modules/marketing/ads/SalesSyncPanels.jsx";
import { RevenueBasisToggle } from "../src/modules/marketing/ui/RevenueBasisToggle.jsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const brands = [{ id: "b_td", name: "TEAMDEE", revTarget: 3100 }, { id: "b_jt", name: "JUNTAKARN", revTarget: null }];
const comparison = { target: 3100, revenue: 90, count: 1 };
const v = { asOf: "2026-12-03", revenueBasis: "old", brands };
const facts = [0, 60, 30, 750].flatMap((amount, i) => brands.map(({ id }) => ({
  brand_id: id, fact_date: "2026-12-0" + (i+1), gross_revenue: (id === "b_td" ? amount : 1000) + 10, revenue_new: 10,
})));

it("เส้นยอดสะสมตัดวันเปิดและแบรนด์นอกฐานเทียบออก คงศูนย์จริง และงดวาดหากขาดวัน ซ้ำ หรือยอดไม่ตรง", () => {
  const read = (sales) => revenueTrace({ v, sales, comparison });
  expect(read(facts).map(p => [p.actual, p.plan])).toEqual([[0, 100], [60, 200], [90, 300]]);
  expect(read(facts.slice(1))).toEqual([]);
  expect(read([...facts, facts[0]])).toEqual([]);
  expect(read([...facts, { ...facts[0], source: "tmk" }])).toEqual(read(facts));
  expect(read([{ ...facts[0], gross_revenue: 999 }, ...facts.slice(1)])).toEqual([]);
  expect(revenueTrace({ v, sales: facts, comparison: { ...comparison, target: 0 } })).toEqual([]);
});

it("ตัวอย่างเทียบยอดครบทั้งช่วง แต่เส้นจบในวันเดียวกับหน้าปัด", () => {
  const range = { start: "2026-12-01T00:00:00+07:00", end: "2026-12-05T00:00:00+07:00" };
  const cards = [0, 60, 30, 750].map((revenue, i) => ({
    id: "ad_" + i, brand_id: "b_td", track: "project", ad_platform: "Meta Ads",
    brief: { publish_at: "2026-12-0" + (i + 1) + "T10:00:00+07:00" }, metrics: { revenue },
  }));
  const read = scopedAll => revenueTrace({
    v: { ...v, range, scopedAll, revenueBasis: "total" }, comparison: { ...comparison, revenue: 840 },
  });
  expect(read(cards).map(p => p.actual)).toEqual([0, 60, 90]);
  expect(read(cards.slice(1))).toEqual([]);
  expect(read(cards.slice(0, 3))).toEqual([]);
});

it("อ่านกราฟด้วยแป้นพิมพ์และสลับฐานยอดด้วยปุ่มลูกศร", () => {
  const change = vi.fn();
  render(<><RevenueTrace v={v} ads={{ source: "meta_pilot", sales: facts }} head={{ partialTarget: { ...comparison, total: 2 } }}/>
    <RevenueBasisToggle value="total" onChange={change}/></>);
  expect(screen.getByText("ยอดสะสม 1/2 แบรนด์")).toBeTruthy();
  const slider = screen.getByRole("slider", { name: /เฉพาะแบรนด์ที่มีเป้า/ });
  expect(slider.getAttribute("aria-valuetext")).toContain("฿90.00");
  fireEvent.change(slider, { target: { value: 1 } });
  expect(slider.getAttribute("aria-valuetext")).toContain("฿60.00");
  fireEvent.keyDown(screen.getByRole("radio", { name: "รวม" }), { key: "ArrowLeft" });
  expect(change).toHaveBeenCalledWith("old");
  expect(document.activeElement.textContent).toBe("ลูกค้าเก่า");
});

it("เป้าบนมือถือจัดตามแบรนด์และเปลี่ยนกลุ่มได้โดยไม่ปนค่าศูนย์กับช่องที่แหล่งไม่ส่ง", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  render(<GoalMatrix brands={brands} goals={[
    { brand_id: "b_td", goal_source: "sale_goal", version: 3, sales_target: 3100, sales_new_target: 3100, sales_old_target: 0, leads_new_target: 12, leads_old_target: 0, ad_budget: 410 },
    { brand_id: "b_jt", goal_source: "tmk_month", sales_target: 800, ad_budget: 200 },
  ]}/>);
  const td = within(screen.getByRole("article", { name: "TEAMDEE" }));
  const jt = within(screen.getByRole("article", { name: "JUNTAKARN" }));
  expect(td.getByText("฿0")).toBeTruthy();
  expect(td.getByText("ใหม่ 12")).toBeTruthy();
  expect(td.getByText("เก่า 0")).toBeTruthy();
  expect(jt.getAllByText("TMK ยังไม่ส่งช่องนี้").length).toBeGreaterThan(0);
  expect(jt.getByText("TMK ยังไม่ส่งเป้าแยกลูกค้าใหม่และเก่า")).toBeTruthy();
  expect(jt.queryByText("฿0")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "งบและค่าแอด" }));
  expect(jt.queryByText("TMK ยังไม่ส่งเป้าแยกลูกค้าใหม่และเก่า")).toBeNull();
  expect(td.queryByText("ใหม่ 12")).toBeNull();
  expect(jt.getByText("฿200")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "ทุกช่อง" }));
  expect(td.getByText("฿410")).toBeTruthy();
  expect(td.getByText("ใหม่ 12")).toBeTruthy();
});
