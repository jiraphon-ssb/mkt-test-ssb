// @vitest-environment jsdom
/* กราฟแนวโน้มใน Overview — ข้อมูลจริง: แท็บยอดขาย/ROAS/คนทัก/CPL ต้องเป็นตัวเลขชุดเดียวกับด้านบน (ระบบขาย) ไม่ใช่ยอดที่ Meta เห็น */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// เก็บ props ล่าสุดของกราฟไว้ตรวจชนิดกราฟและค่าในแต่ละชุด
const chart = { last: null };
vi.mock("../src/modules/marketing/dash/charts/ChartBox.jsx", () => ({ ChartBox: (props) => { chart.last = props; return <div data-testid="chart" aria-label={props.ariaLabel} />; } }));
const { WorkspaceTrends } = await import("../src/modules/marketing/ads/WorkspaceTrends.jsx");

afterEach(cleanup);
// ช่วง 1–2 ก.ย. ตามเวลาเครื่อง (dates() ในกราฟเดินวันแบบ local)
const local = (y, m, d) => new Date(y, m - 1, d).toISOString();
const card = (brand_id, day, metrics) => ({ id: `${brand_id}-${day}`, track: "project", status: "measured", brand_id, archived: true, campaign: "c", brief: { channels: ["Facebook"] },
  metrics: { impressions: 1000, clicks: 10, reach: 800, leads: 0, ...metrics, measured_at: new Date(2026, 8, day, 12).toISOString() } });
const v = {
  range: { start: local(2026, 9, 1), end: local(2026, 9, 3) }, before: { start: local(2026, 8, 30), end: local(2026, 9, 1) },
  compareLabel: "ช่วงก่อนหน้า", revenueBasis: "total",
  brands: [{ id: "b_td", name: "TEAMDEE" }, { id: "b_other", name: "Other" }],
  scoped: [card("b_td", 1, { spend: 1000, revenue: 500 }), card("b_other", 1, { spend: 4000, revenue: 900 })],
};
v.scopedAll = v.scoped;
const sales = [
  { brand_id: "b_td", fact_date: "2026-09-01", gross_revenue: 20000, revenue_new: 5000, inquiries: 12, inquiry_filled: true, qualified_leads: 4, deposits: 0, orders: 2, orders_new: 1 },
  { brand_id: "b_td", fact_date: "2026-09-02", gross_revenue: 10000, revenue_new: 0, inquiries: 0, inquiry_filled: false, qualified_leads: 1, deposits: 3, orders: 1, orders_new: 1 },
];
const total = () => document.querySelector(".aw-trend-total b").textContent;
const series = (label) => chart.last.data.datasets.find((d) => d.label === label).data;
const mode = (name) => fireEvent.click(screen.getByRole("button", { name }));

describe("WorkspaceTrends — ข้อมูลจริง", () => {
  it("CPC กับ CTR ปิดยอดที่คลิกไม่ครบทั้งหัวกราฟและสะสม แต่ยังเห็นวันที่มีข้อมูล", () => {
    const scoped = [card("b_td",1,{ spend:100, clicks:20 }), card("b_td",2,{ spend:300, clicks:null, link_clicks:5 })];
    render(<WorkspaceTrends v={{ ...v, scoped }} sales={sales}/>);
    try {
      mode("CPC");
      mode("สะสม");
      expect(total()).toBe("—");
      expect(series("ช่วงนี้")).toEqual([5, null]);
      expect(screen.getByText("ข้อมูลคลิกทั้งหมดไม่ครบช่วงที่เลือก")).toBeTruthy();
      mode("CTR ทั้งหมด");
      expect(total()).toBe("—");
      expect(series("ช่วงนี้")).toEqual([0.02, null]);
      mode("CPM");
      expect(total()).toBe("฿200.00");
      expect(series("ช่วงนี้")).toEqual([100, 200]);
    } finally { mode("เส้น"); }
  });
  it("ข้อมูลขาดช่วง สกุลเงินต่างกัน และยอดคลิกศูนย์ มีเหตุผลแยกกัน", () => {
    const scoped = [card("b_td",1,{spend:100, clicks:0})];
    const graph = patch => <WorkspaceTrends v={{...v,scoped,...patch}} sales={sales}/>;
    const page=render(graph({}));
    mode("CTR ทั้งหมด");
    expect(total()).toBe("0.00%");
    mode("CPC");
    expect(screen.getByText("ไม่มีคลิกในช่วงนี้")).toBeTruthy();
    mode("ค่าแอด");
    page.rerender(graph({scoped:[{...scoped[0],currency:"USD"}]}));
    expect(total()).toBe("—");
    expect(screen.getByText(/สกุลเงินอื่น/)).toBeTruthy();
    page.rerender(graph({spendCoverage:{accountHealth:[{brandId:"b_td",blocked:true}]}}));
    expect(total()).toBe("—");
    expect(screen.getByText(/โฆษณายังไม่ครบ/)).toBeTruthy();
  });
  it("สลับกลุ่มแล้ว %Ads เปลี่ยนทั้งหัวกราฟ รายวัน และสะสมจากผลรวม", () => {
    const cards = [...v.scoped, card("b_td", 2, { spend: 500 })];
    const graph = revenueBasis => <WorkspaceTrends v={{ ...v, scopedAll: cards, revenueBasis }} sales={sales}/>;
    const page = render(graph("total"));
    try {
      mode("%Ads");
      mode("เส้น");
      expect(total()).toBe("5.00%");
      page.rerender(graph("new"));
      expect(total()).toBe("30.00%");
      expect(screen.getByText("ลูกค้าใหม่")).toBeTruthy();
      expect(series("ช่วงนี้")).toEqual([0.2, null]);
      mode("สะสม");
      expect(series("ช่วงนี้")).toEqual([0.2, 0.3]);
      page.rerender(graph("old"));
      expect(total()).toBe("6.00%");
      expect(screen.getByText("ลูกค้าเก่า")).toBeTruthy();
      expect(series("ช่วงนี้")).toEqual([1000 / 15000, 0.06]);
    } finally {
      mode("เส้น");
    }
  });

  it("scrolls narrow metric tabs without changing the selection", () => {
    vi.stubGlobal("matchMedia", media => ({ matches: media.includes("max-width") }));
    try {
      render(<WorkspaceTrends v={v} sales={sales} />);
      const first = screen.getByRole("button", { name: "ค่าแอด" });
      const tabs = first.parentElement;
      Object.defineProperties(tabs, { clientWidth: { value: 280 }, scrollWidth: { value: 980 } });
      tabs.scrollBy = vi.fn();
      fireEvent.scroll(tabs);
      mode("เลื่อนดูตัวชี้วัดถัดไป");
      expect(tabs.scrollBy).toHaveBeenCalledWith({ left: 208 });
      expect(first.getAttribute("aria-pressed")).toBe("true");
      tabs.scrollLeft = 700;
      fireEvent.scroll(tabs);
      expect(screen.getByRole("button", { name: "เลื่อนดูตัวชี้วัดถัดไป" }).disabled).toBe(true);
      mode("เลื่อนดูตัวชี้วัดก่อนหน้า");
      expect(tabs.scrollBy).toHaveBeenLastCalledWith({ left: -208 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("แกน ป้ายข้อมูล และคำอธิบายกราฟอ่านฟอนต์จากธีมเดียวกับหน้าเว็บ", () => {
    const style = document.documentElement.style;
    vi.stubGlobal("matchMedia", query => ({ matches: query.includes("min-width") }));
    try {
      style.setProperty("--font-sans", '"Test Thai", sans-serif');
      style.setProperty("--text-chart", "16px");
      const view = render(<WorkspaceTrends v={v} sales={sales} />);
      const labels = () => {
        const { scales, plugins } = chart.last.options;
        return [scales.x.ticks.font, scales.y.ticks.font, plugins.legend.labels.font, plugins.tooltip.bodyFont];
      };
      for (const font of labels()) expect(font).toMatchObject({ size: 16, family: '"Test Thai", sans-serif' });
      style.setProperty("--text-chart", "14px");
      view.rerender(<WorkspaceTrends v={v} sales={sales} />);
      expect(labels().map(font => font.size)).toEqual([14, 14, 14, 14]);
    } finally {
      style.removeProperty("--font-sans");
      style.removeProperty("--text-chart");
      vi.unstubAllGlobals();
    }
  });

  it("ขยายฟอนต์แกนและคำอธิบายกราฟบนคอม และคืนขนาดเดิมเมื่อย่อเป็นมือถือ", () => {
    let desktop = true;
    vi.stubGlobal("matchMedia", query => ({ matches: query.includes("max-width") ? !desktop : desktop }));
    try {
      const view = render(<WorkspaceTrends v={v} sales={sales} />);
      const textSizes = () => {
        const { scales, plugins } = chart.last.options;
        return [scales.x.ticks, scales.y.ticks, plugins.legend.labels].map(item => item.font?.size);
      };
      expect(textSizes()).toEqual([15, 15, 15]);
      expect(chart.last.options.scales.x.ticks.maxTicksLimit).toBe(12);
      desktop = false;
      view.rerender(<WorkspaceTrends v={v} sales={sales} />);
      expect(textSizes()).toEqual([undefined, undefined, undefined]);
      expect(chart.last.options.scales.x.ticks.maxTicksLimit).toBe(5);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("ยอดขาย = ระบบขาย (ไม่ใช่ ฿1,400.00 ที่ Meta เห็น) พร้อมป้ายที่มา", () => {
    render(<WorkspaceTrends v={v} sales={sales} />);
    fireEvent.click(screen.getByRole("button", { name: "ยอดขาย" }));
    expect(total()).toBe("฿30,000.00");
    expect(document.querySelector("details")).toBeNull();   // อาร์ต 9 ธ.ค. 69 ลบส่วนพับใต้กราฟทิ้ง
  });

  it("ROAS หารด้วยค่าแอดของแบรนด์ที่มียอดเท่านั้น (30,000 ÷ 1,000) · CPL = ค่าแอด ÷ Lead ระบบขาย", () => {
    render(<WorkspaceTrends v={v} sales={sales} />);
    fireEvent.click(screen.getByRole("button", { name: "ROAS" }));
    expect(total()).toBe("30.00×");
    fireEvent.click(screen.getByRole("button", { name: "ค่าแอดต่อ Lead" }));
    expect(total()).toBe("฿200.00");
  });

  /* b_jt (JUNTAKARN) เป็นแหล่งจริงแล้วตั้งแต่ 18 ก.ย. 69 — เคสนี้ใช้แบรนด์ที่ยังไม่มีแหล่งเลย */
  it("หน้าแบรนด์ที่ยังไม่มีแหล่ง: บอกว่ารอเชื่อม · แยกแพลตฟอร์มกดไม่ได้ในแท็บของระบบขาย", () => {
    const vNo = { ...v, brands: [...v.brands, { id: "b_new", name: "แบรนด์ใหม่" }], scoped: [...v.scoped, card("b_new", 1, { spend: 700, revenue: 100 })] };
    vNo.scopedAll = vNo.scoped;
    render(<WorkspaceTrends v={vNo} brandId="b_new" sales={sales} />);
    fireEvent.click(screen.getByRole("button", { name: "ยอดขาย" }));
    expect(total()).toBe("—");
    expect(screen.getByText("รอเชื่อมแหล่งข้อมูลยอดขาย")).toBeTruthy();
    expect(screen.getByRole("checkbox").disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "ค่าแอด" }));
    expect(screen.getByRole("checkbox").disabled).toBe(false);
  });

  it("ข้อมูลจำลอง (ไม่ส่ง sales) = ของ Meta ตามเดิม ไม่มีป้ายที่มา", () => {
    render(<WorkspaceTrends v={v} />);
    fireEvent.click(screen.getByRole("button", { name: "ยอดขาย" }));
    expect(total()).toBe("฿1,400.00");
    expect(screen.queryByText("จาก Meta")).toBeNull();
  });
});

describe("WorkspaceTrends — Lead · มัดจำ · ยืนยันออเดอร์ จากระบบขาย", () => {
  it("Lead และยืนยันออเดอร์เป็นจำนวนนับ · เส้นรายวันตรงกับระบบขาย", () => {
    render(<WorkspaceTrends v={v} sales={sales} />);
    fireEvent.click(screen.getByRole("button", { name: "Lead" }));
    expect(total()).toBe("5");
    expect(series("ช่วงนี้")).toEqual([4, 1]);
    fireEvent.click(screen.getByRole("button", { name: "ยืนยันออเดอร์" }));
    expect(total()).toBe("3");
  });

  it("มัดจำ: วันก่อนระบบขายมีข้อมูลสเตจ = ช่องว่าง ไม่ใช่ 0 · บอกวันที่เริ่มมีข้อมูล", () => {
    render(<WorkspaceTrends v={v} sales={sales} />);
    fireEvent.click(screen.getByRole("button", { name: "มัดจำ" }));
    expect(series("ช่วงนี้")).toEqual([null, 3]);
    expect(total()).toBe("3");
  });

  /* อาร์ต 9 ธ.ค. 69 "พวกนี้ให้แสดงหมดเลยทีเดียว ไม่ต้องลงล่างละ" — ทุกตัวชี้วัดเป็นแท็บ ไม่มีเมนูพับ "ตัวชี้วัดอื่น" */
  it("ตัวชี้วัดทุกตัวเป็นแท็บแถวเดียวกัน (รวม CAC · %Ads · CTR · CPC · CPM · การแสดงผล · ความถี่) ไม่มีเมนูตัวชี้วัดอื่น", () => {
    render(<WorkspaceTrends v={v} sales={sales} />);
    const tabs = [...document.querySelectorAll(".aw-tabs > button")].map((b) => b.textContent);
    for (const name of ["ค่าแอด", "ค่าแอดต่อ Lead", "CAC", "%Ads", "CPC", "CPM", "การแสดงผล", "ความถี่"]) expect(tabs).toContain(name);
    expect(tabs.some((t) => t.startsWith("CTR"))).toBe(true);
    expect(screen.queryByRole("button", { name: "ตัวชี้วัดอื่น" })).toBeNull();
    expect(document.querySelector(".aw-tabs .dd")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "CAC" }));
    expect(screen.getByRole("button", { name: "CAC" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("WorkspaceTrends — รูปแบบกราฟ เส้น / แท่ง / สะสม", () => {
  it("ค่าเริ่มต้นเป็นเส้น · กดแท่งแล้วกราฟเป็นแท่ง ค่ายังเป็นรายวัน", () => {
    render(<WorkspaceTrends v={v} sales={sales} />);
    expect(chart.last.type).toBe("line");
    expect(screen.getByRole("button", { name: "เส้น" }).getAttribute("aria-pressed")).toBe("true");
    mode("แท่ง");
    expect(chart.last.type).toBe("bar");
    fireEvent.click(screen.getByRole("button", { name: "ยอดขาย" }));
    expect(series("ช่วงนี้")).toEqual([20000, 10000]);
  });

  it("สะสม: ยอดขายบวกต่อกันทุกวัน · ตัวเลขหัวกราฟยังเป็นยอดทั้งช่วง", () => {
    render(<WorkspaceTrends v={v} sales={sales} />);
    mode("สะสม");
    fireEvent.click(screen.getByRole("button", { name: "ยอดขาย" }));
    expect(chart.last.type).toBe("line");
    expect(series("ช่วงนี้")).toEqual([20000, 30000]);
    expect(total()).toBe("฿30,000.00");
  });

  /* อาร์ต 9 ธ.ค. 69 "บางอันมีไม่เหมือนกัน ถ้าไม่เอาคือไม่เอาเลย": หัวกราฟต้องหน้าตาเดียวกันทุกแบบ (เส้น · แท่ง · สะสม)
     เดิมเฉพาะสะสมมี "/ เป้า" + หน้าปัด mini + ประโยคจังหวะ — ซ้ำกับการ์ดยอด/งบด้านบนอยู่แล้ว → เอาออกทุกแบบ
     เป้ายังเห็นได้จากเส้นเป้าตามจังหวะในกราฟสะสม (มีชื่อใน legend) */
  it("หัวกราฟเหมือนกันทุกแบบ: ตัวเลข + เทียบช่วงก่อน · ไม่มีเป้า/หน้าปัด/ประโยคจังหวะ แม้มีเป้า", () => {
    render(<WorkspaceTrends v={{ ...v, monthView: true, summary: { revTarget: 60000, budget: 6000 } }} sales={sales} />);
    fireEvent.click(screen.getByRole("button", { name: "ยอดขาย" }));
    const shapes = [];
    for (const name of ["เส้น", "แท่ง", "สะสม"]) {
      mode(name);
      const box = document.querySelector(".aw-trend-total");
      expect(total()).toBe("฿30,000.00");
      expect(box.querySelector(".pg")).toBeNull();
      expect(box.textContent).not.toMatch(/ควรถึง|ควรใช้ถึง|ทำได้|เป้าเดือน|งบเดือน/);
      shapes.push([...box.querySelectorAll("*")].map((e) => e.tagName + "." + e.className).join("|"));
    }
    expect(new Set(shapes).size).toBe(1);
  });

  /* legend ของแท่งเคยไม่มีสี (สีแท่งเป็นฟังก์ชัน Chart.js เลยวาดกล่องว่าง) — ทุกแบบต้องมีสัญลักษณ์สีตามชุดจริง */
  it("legend ทุกแบบมีสีของชุดนั้น · แท่ง = กล่องสี · เส้น = เส้น (ประตามรูปจริง)", () => {
    render(<WorkspaceTrends v={{ ...v, monthView: true, summary: { revTarget: 300000 } }} sales={sales} />);
    fireEvent.click(screen.getByRole("button", { name: "ยอดขาย" }));
    const items = () => chart.last.options.plugins.legend.labels.generateLabels({ data: chart.last.data });
    /* ตัวหนังสือ legend ต้องเป็นหมึกอ่อนของธีม — legend สร้างเองไม่ใส่ fontColor แล้ว Chart.js วาดเป็นสีดำบนพื้นมืด (อาร์ต 9 ธ.ค. 69) */
    for (const name of ["แท่ง", "เส้น", "สะสม"]) { mode(name); for (const it of items()) expect(it.fontColor).toBeTruthy(); }
    mode("แท่ง");
    for (const it of items()) { expect(it.fillStyle).toMatch(/^#/); expect(it.pointStyle).toBe("rectRounded"); }
    mode("เส้น");
    const line = items();
    expect(line.every((x) => x.pointStyle === "line" && /^#/.test(x.strokeStyle))).toBe(true);
    expect(line.find((x) => x.text === "ช่วงเทียบ").lineDash.length).toBeGreaterThan(0);
    mode("สะสม");
    expect(items().map((x) => x.text)).toContain("เป้าตามจังหวะ");
  });

  it("สะสมไม่มีพื้นใต้เส้น (เส้นกับแท่งไม่มี สะสมก็ไม่มี)", () => {
    render(<WorkspaceTrends v={v} sales={sales} />);
    mode("สะสม");
    expect(chart.last.data.datasets.every((d) => !d.fill)).toBe(true);
  });

  it("สะสม ROAS: คิดใหม่จากยอดรวมถึงวันนั้น (30,000 ÷ 1,000) ไม่ใช่เอา ROAS รายวันมาบวก", () => {
    render(<WorkspaceTrends v={v} sales={sales} />);
    mode("สะสม");
    fireEvent.click(screen.getByRole("button", { name: "ROAS" }));
    expect(series("ช่วงนี้")).toEqual([20, 30]);
  });

  it("ความถี่สะสมไม่ได้: ปุ่มสะสมกดไม่ได้และกราฟกลับเป็นรายวัน", () => {
    render(<WorkspaceTrends v={v} sales={sales} />);
    mode("สะสม");
    fireEvent.click(screen.getByRole("button", { name: "ความถี่" }));
    expect(screen.getByRole("button", { name: "สะสม" }).disabled).toBe(true);
    expect(chart.last.type).toBe("line");
    expect(screen.getByText(/ความถี่ นับคนซ้ำข้ามวันได้ จึงแสดงรายวัน/)).toBeTruthy();
  });

  it("สะสม + เดือนนี้ + มีเป้า: มีเส้นเป้าตามจังหวะ (เป้าเดือน × วันที่ ÷ วันในเดือน)", () => {
    const month = { ...v, monthView: true, brands: [{ id: "b_td", name: "TEAMDEE", revTarget: 300000, budget: 30000 }], summary: { revTarget: 300000, budget: 30000 } };
    render(<WorkspaceTrends v={month} sales={sales} />);
    mode("สะสม");
    fireEvent.click(screen.getByRole("button", { name: "ยอดขาย" }));
    expect(series("เป้าตามจังหวะ")).toEqual([10000, 20000]);
    mode("เส้น");
    expect(chart.last.data.datasets.some((d) => d.label === "เป้าตามจังหวะ")).toBe(false);
  });
  it("Lead ช่วงที่มีวันก่อน 1 ก.ย.: บอกเหตุผลจริง (กรอกใน sheet) ไม่ใช่ 'ยังไม่มีข้อมูล'", () => {
    const aug = { ...v, range: { start: local(2026, 8, 31), end: local(2026, 9, 2) }, before: { start: local(2026, 8, 29), end: local(2026, 8, 31) } };
    render(<WorkspaceTrends v={aug} sales={[{ brand_id: "b_td", fact_date: "2026-08-31", qualified_leads: 180 }, ...sales]} />);
    fireEvent.click(screen.getByRole("button", { name: "Lead" }));
    expect(total()).toBe("—");
    expect(screen.getByText("Lead มีข้อมูลตั้งแต่ 1 ก.ย. (ก่อนหน้านั้นกรอกใน sheet) · เลือกช่วงตั้งแต่ 1 ก.ย. เพื่อดูยอดรวม")).toBeTruthy();
  });
});

/* ตรวจรอบ 28 ก.ย.: กล่อง funnel ขึ้นคนทัก 3,894 (ไม่รวม JUNTAKARN) แต่กราฟขึ้น 6,544 หารเป้าชุดเดียวกัน → 176.99% แทน 105.32%
   → แท็บขั้น funnel ในภาพรวมนับเฉพาะแบรนด์ชุดเดียวกับกล่อง funnel (v.funnelBrandIds) และบอกว่าไม่รวมแบรนด์ไหน */
describe("WorkspaceTrends — ขั้น funnel ใช้ชุดแบรนด์เดียวกับกล่อง funnel", () => {
  const jt = [{ brand_id: "b_jt", fact_date: "2026-09-01", gross_revenue: 9000, revenue_new: 9000, inquiries: 30, inquiry_filled: true, qualified_leads: null, deposits: null, orders: 5, orders_new: 5 }, { brand_id: "b_jt", fact_date: "2026-09-02", source: "tmk", gross_revenue: 0, revenue_new: 0, inquiries: 0, inquiry_filled: false, orders: 0, orders_new: 0 }];
  const vF = { ...v, brands: [v.brands[0], { id: "b_jt", name: "JUNTAKARN" }], funnelBrandIds: ["b_td"], funnelExcluded: ["JUNTAKARN"] };
  it("การแยกแบรนด์ในกราฟใช้ชุดเดียวกับตัวหาร และบอกฐาน CPL กับ CAC เมื่อดูลูกค้าเก่า", () => {
    render(<WorkspaceTrends v={{...vF, revenueBasis:"old"}} sales={[...sales, ...jt]}/>);
    mode("ค่าแอดต่อ Lead");
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByText("ทุกกลุ่มลูกค้า")).toBeTruthy();
    expect(chart.last.data.datasets.map(d=>d.label)).toEqual(["TEAMDEE"]);
    mode("CAC");
    expect(screen.getByText("ต่อออเดอร์ลูกค้าใหม่")).toBeTruthy();
    expect(chart.last.data.datasets.map(d=>d.label)).toEqual(["TEAMDEE","JUNTAKARN"]);
  });
  it("คนทัก / ยืนยันออเดอร์ / ค่าแอดต่อ Lead ไม่รวม JUNTAKARN · ยอดขายยังรวม", () => {
    render(<WorkspaceTrends v={vF} sales={[...sales, ...jt]} />);
    fireEvent.click(screen.getByRole("button", { name: "คนทัก" }));
    expect(total()).toBe("12");
    expect(screen.getByText("ไม่รวม JUNTAKARN")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ยืนยันออเดอร์" }));
    expect(total()).toBe("3");
    fireEvent.click(screen.getByRole("button", { name: "ค่าแอดต่อ Lead" }));
    expect(total()).toBe("฿200.00");            // ค่าแอด TEAMDEE 1,000 ÷ Lead 5 — ไม่เอาค่าแอด JUNTAKARN มาหาร
    fireEvent.click(screen.getByRole("button", { name: "ยอดขาย" }));
    expect(total()).toBe("฿39,000.00");
    expect(screen.queryByText("ไม่รวม JUNTAKARN")).toBeNull();
  });
});

/* ตรวจรอบ 28 ก.ย. เช้า: หน้า JUNTAKARN แท็บ Lead ขึ้น "0" และมัดจำขึ้นข้อความซ้อนสองข้อ ("ยังไม่มีข้อมูลในช่วงนี้" + "ยังไม่ตั้งเป้า")
   ระบบ TMK ไม่เก็บขั้น Lead/มัดจำเลย → "—" + บอกว่าระบบนี้ไม่เก็บขั้นนี้ ไม่มีข้อความเป้า (กติกาเดียวกับกล่อง funnel) */
it("แบรนด์ที่ระบบต้นทางไม่เก็บขั้นนั้น (JUNTAKARN: Lead · มัดจำ) = — + เหตุผลเดียว ไม่ใช่ 0", () => {
  const jt = [{ brand_id: "b_jt", fact_date: "2026-09-01", source: "tmk", gross_revenue: 9000, revenue_new: 9000, inquiries: 30, inquiry_filled: true, qualified_leads: 0, deposits: 0, orders: 5, orders_new: 5 }, { brand_id: "b_jt", fact_date: "2026-09-02", source: "tmk", gross_revenue: 0, revenue_new: 0, inquiries: 0, inquiry_filled: false, orders: 0, orders_new: 0 }];
  render(<WorkspaceTrends v={{ ...v, brands: [{ id: "b_jt", name: "JUNTAKARN" }], monthView: true, summary: {}, goals: { byBrand: { b_jt: {} } } }} brandId="b_jt" sales={jt} />);
  mode("สะสม");
  for (const tab of ["Lead", "มัดจำ", "ค่าแอดต่อ Lead"]) {
    fireEvent.click(screen.getByRole("button", { name: tab }));
    expect(total()).toBe("—");
    const notes = [...document.querySelectorAll(".aw-key")].map((el) => el.textContent);
    expect(notes).toContain("JUNTAKARN ใช้ระบบ TMK ซึ่งไม่เก็บขั้นนี้");
    expect(notes.some((t) => t.includes("ยังไม่ตั้งเป้า"))).toBe(false);
  }
  fireEvent.click(screen.getByRole("button", { name: "คนทัก" }));
  expect(total()).toBe("30");
});

/* รีวิวโค้ด 28 ก.ย.: ช่วงที่เริ่มก่อนวันแรกที่มีค่าแอด — กล่องเตือนบอกว่าไม่แสดง ROAS/%Ads แต่กราฟยังคิดจากค่าแอดไม่ครบ */
it("spendFrom (ค่าแอดเริ่มกลางช่วง) = แท็บที่หารด้วยค่าแอด ขึ้น — พร้อมเหตุผล · ยอดขายยังแสดง", () => {
  render(<WorkspaceTrends v={v} sales={sales} spendFrom="2026-09-02" />);
  for (const tab of ["ROAS", "ค่าแอดต่อ Lead"]) {
    fireEvent.click(screen.getByRole("button", { name: tab }));
    expect(total()).toBe("—");
    expect(screen.getByText("ค่าแอดมีตั้งแต่ 2 ก.ย. — ช่วงนี้หารด้วยค่าแอดไม่ครบ จึงไม่แสดง")).toBeTruthy();
  }
  fireEvent.click(screen.getByRole("button", { name: "ยอดขาย" }));
  expect(total()).toBe("฿30,000.00");
});

/* รื้อ UI 9 ธ.ค. 69: สีตามกติกาจังหวะ — น้ำเงิน = แผน/เป้า · เขียว/เหลือง/แดง = สถานะ → ห้ามใช้เป็นสีแบรนด์
   และสีต้องติดตัวแบรนด์ ไม่ใช่ลำดับ (เรียงแบรนด์ใหม่แล้ว TEAMDEE ต้องสีเดิม) */
describe("WorkspaceTrends — สีเส้น", () => {
  const RESERVED = ["#5B93F5", "#1FB59A", "#5FD9BE", "#E8B65A", "#C98D1F", "#E8596B", "#FF8E9A", "#298362", "#477bc0"].map((c) => c.toLowerCase());
  const colorOf = (label) => chart.last.data.datasets.find((d) => d.label === label).borderColor.toLowerCase();
  it("แยกแบรนด์: สีติดตัวแบรนด์ (สลับลำดับแล้วไม่เปลี่ยน) และไม่ใช้สีที่จองไว้ให้แผน/สถานะ", () => {
    const brands = [v.brands[0], { id: "b_jt", name: "JUNTAKARN" }];
    render(<WorkspaceTrends v={{ ...v, brands }} sales={sales} />);
    fireEvent.click(screen.getByRole("checkbox"));
    const td = colorOf("TEAMDEE"), jt = colorOf("JUNTAKARN");
    expect(td).not.toBe(jt);
    for (const c of [td, jt]) expect(RESERVED).not.toContain(c);
    cleanup();
    render(<WorkspaceTrends v={{ ...v, brands: [...brands].reverse() }} sales={sales} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(colorOf("TEAMDEE")).toBe(td);
  });
  it("ไม่แยก: ค่าจริงสีหมึกอ่อน · ช่วงเทียบเทา", () => {
    render(<WorkspaceTrends v={v} sales={sales} />);
    expect(colorOf("ช่วงนี้")).toBe("#dce1ea");
    expect(colorOf("ช่วงเทียบ")).toBe("#6f788b");
  });
});

/* อาร์ต 9 ธ.ค. 69 "เลื่อนแถวเดียว": มือถือแท็บตัวชี้วัดเป็นแถวเดียวปัดได้ — เลือกแท็บแล้วต้องเลื่อนแท็บนั้นมาให้เห็น ไม่ค้างอยู่นอกขอบ */
it("เลือกแท็บแล้วเลื่อนแท็บนั้นเข้ามาในแถว (แนวนอนเท่านั้น ไม่เลื่อนหน้า)", () => {
  const calls = [];
  const orig = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (opts) { calls.push([this.textContent, opts]); };
  try {
    render(<WorkspaceTrends v={v} sales={sales} />);
    calls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "ความถี่" }));
    expect(calls.at(-1)).toEqual(["ความถี่", { block: "nearest", inline: "nearest" }]);
  } finally { Element.prototype.scrollIntoView = orig; }
});
