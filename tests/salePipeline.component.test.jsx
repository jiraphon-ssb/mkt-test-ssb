// @vitest-environment jsdom
/* funnel โหมดหน้า Overview (gauge) — เขียนหลังรีวิว 21 ก.ย. เย็นพบว่าสองรอบหลังไม่มีเทสหน้าจอคุมเลย
   กติกา: บนจอเหลือ ค่า + จังหวะ + ส่วนโค้งเปล่า · บริบทย้ายเข้าไอคอน i · "หล่นแรงสุด" ยังอยู่บนจอ */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { salesFactsByBrand, salesPipeline } from "../src/modules/marketing/ads/salesOverview.js";
import { buildOverviewModel } from "../src/modules/marketing/ads/overviewModel.js";
import { targetProgress } from "../src/modules/marketing/adsTargets.js";
import { stageRate } from "../src/modules/marketing/ads/stageRates.js";
import { SalePipeline } from "../src/modules/marketing/ads/AdsView.jsx";

afterEach(cleanup);
const items = [
  { key: "inquiries", label: "คนทัก (ทีมกรอก)", value: 1293, before: null, fmt: "int", conv: null, sub: "จากแอด Meta 1,466 · ทีมกรอก 19/20 วัน" },
  { key: "qualified", label: "Lead", value: 109, before: 89, fmt: "int", conv: 0.0843 },
];
const goals = {
  inquiries: { state: "set", tone: "emerald", text: "เหนือแผน", pace: 1.2413, paceState: "ontrack", kind: "higher", target: 1488, monthTarget: 1488, pct: 0.8689, expected: 1041.6 },
  qualified: { state: "set", tone: "amber", text: "ใกล้เป้า", pace: 0.8508, paceState: "warn", kind: "higher", target: 183, monthTarget: 183, pct: 0.5956, expected: 128.1 },
};
const show = () => render(<SalePipeline row gauge items={items} goals={goals} worstKey="qualified" />);

describe("SalePipeline โหมด gauge", () => {
  it("คนทักที่กรอกบางวันแสดงจังหวะเบื้องต้น แต่ไม่ตัดสินสถานะหรือเทียบเดือนก่อน", () => {
    render(<SalePipeline row gauge items={[{ ...items[0], partial:true, before:1000 }, { ...items[1], previousPartial:true }]} goals={goals} />);
    const first=screen.getByText("1,293").closest(".aw-metric");
    expect(first.textContent).toContain("เฉพาะวันที่มีข้อมูล");
    expect(first.textContent).toContain("จังหวะเบื้องต้น 124.13%");
    expect(first.textContent).not.toMatch(/เหนือแผน|เดือนก่อน/);
    expect(within(first).getByRole("img").getAttribute("aria-label")).not.toMatch(/เหนือแผน/);
    expect(screen.getByText("เทียบเดือนก่อนไม่ได้")).toBeTruthy();
    expect(screen.getByText("ข้อมูลไม่ครบช่วง")).toBeTruthy();
  });
  it("ใช้ยอดที่กรอกเทียบแผนถึงวันตัดยอด ทั้งภาพรวมและรายแบรนด์ โดยไม่เปลี่ยนฐานคนทัก → Lead", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T10:00:00+07:00"));
    const rows = [
      ["b_td", 1635, 702, 198, [5]],
      ["b_jk", 1900, 619, 89, [5]],
      ["b_ta", 747, 337, 65, [5, 6, 7, 12, 13]],
      ["b_jt", 2000, 1175, 0, []],
    ];
    const sales = rows.flatMap(([id, , count, leads, missing]) =>
      Array.from({ length: 14 }, (_, index) => {
        const day = index + 1;
        const extra = id === "b_ta" ? 5 : 0;
        return {
          brand_id:id, fact_date:`2026-12-${String(day).padStart(2, "0")}`, source:id === "b_jt" ? "tmk" : "crm",
          inquiry_filled:!missing.includes(day), inquiries:day === 1 ? count : 0,
          qualified_leads:day === 1 ? leads - extra : day === 12 ? extra : 0,
          gross_revenue:1000, revenue_new:800, deposits:10, orders:8,
        };
      }));
    const salesGoals = rows.map(([brand_id, inquiry_target]) => ({brand_id, inquiry_target, month:"2026-12-01"}));
    let view;
    try {
      view = buildOverviewModel({
        data:{brands:rows.map(([id]) => ({id, name:id}))},
        ads:{source:"meta_pilot", sales, cards:[], salesGoals, pilot:{summary:{lastSuccessAt:"2026-12-15T01:00:00Z"}}},
        filters:{period:"mtd", channel:"all"}, inBrandScope:()=>true, brandFilter:"all",
      });
    } finally {
      vi.useRealTimers();
    }
    const display = (pipe, targets) => <SalePipeline row gauge items={pipe.items.slice(0,4)} goals={targets}/>;
    const {rerender} = render(display(view.overallPipeline, view.goals.overall));
    const card = screen.getByText("1,658").closest(".ads-stage");
    expect(card.textContent).toContain("/ 4,282");
    expect(card.textContent).toContain("จังหวะเบื้องต้น 85.73%");
    expect(card.textContent).toContain("กรอกแล้ว 35/42 รายการ");
    expect(within(card).getByRole("img", {name:/จังหวะ คนทัก.*85.73%.*จากยอดที่กรอก/}).closest(".pg.zinc")).toBeTruthy();
    expect(card.textContent).not.toMatch(/ใกล้เป้า|ช้ากว่าแผน|เดือนก่อน/);
    expect(screen.getByRole("group", {name:/20.92%.*347 \/ 1,658/})).toBeTruthy();
    expect(screen.getByText("352")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button"));
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("แผนสะสม 1,933.80");
    expect(tip.textContent).toContain("38.72% ของเป้าเดือน");
    expect(tip.textContent).toContain("ไม่นับ 5 Lead");
    rerender(display(view.pipelines.b_td, view.goals.byBrand.b_td));
    expect(screen.getByText("702").closest(".ads-stage").textContent).toContain("จังหวะเบื้องต้น 95.07%");
    expect(screen.getByText("กรอกแล้ว 13/14 รายการ")).toBeTruthy();
    rerender(display(view.pipelines.b_jt, view.goals.byBrand.b_jt));
    expect(screen.getByText("1,175").closest(".ads-stage").textContent).toContain("จังหวะ 130.08% เหนือแผน");
  });
  it("กรอกศูนย์แสดง 0% แต่ไม่สร้างจังหวะเมื่อไม่มีข้อมูล ไม่มีเป้าที่ใช้ได้ หรือดูช่วงสั้น", () => {
    const draw = (value, target, elapsed, vsLabel) => <SalePipeline gauge vsLabel={vsLabel}
      items={[{...items[0], value, partial:true}]} goals={{inquiries:targetProgress("inquiries", value, target, {mode:"month",elapsed})}}/>;
    const {rerender} = render(draw(0,100,0.5));
    expect(screen.getByText("0.00%")).toBeTruthy();
    expect(screen.getByRole("img")).toBeTruthy();
    for (const args of [[null,100,0.5],[20,0,0.5],[20,null,0.5],[20,100,0],[20,100,0.5,"ช่วงก่อนหน้า"]]) {
      rerender(draw(...args));
      expect(screen.queryByRole("img")).toBeNull();
      expect(screen.queryByText(/จังหวะเบื้องต้น/)).toBeNull();
    }
    rerender(<SalePipeline gauge items={[{ ...items[1], partial:true }]} goals={goals}/>);
    expect(screen.queryByRole("img")).toBeNull();
  });
  it("บนจอเหลือ ค่า + จังหวะ + สถานะ — เป้าเดือน/ทำได้/ที่มา ต้องไม่อยู่บนจอ", () => {
    show();
    // ค่าจริง / เป้าเดือน คู่กัน (อาร์ตขอ 21 ก.ย. ค่ำ)
    const num = screen.getByText("1,293").closest(".aw-metric-num");
    expect(num.textContent.replace(/\s+/g, " ")).toContain("1,293 / 1,488");
    expect(screen.getByText(/124\.13%/)).toBeTruthy();
    expect(screen.getByText(/เหนือแผน/)).toBeTruthy();
    // เทียบเดือนก่อนต้องอยู่บนจอ (อาร์ตขอ 21 ก.ย. ค่ำ): มีข้อมูล = บอกทิศ · ไม่มี = บอกตรงๆ ไม่เดา
    // ประโยคเดียวกับกล่อง ROAS/%Ads (อาร์ต 9 ธ.ค. 69): บอกทิศเป็นคำ · สีอยู่ที่คำตัดสิน
    expect(screen.getByText("ดีขึ้น").closest(".aw-metric-foot").textContent).toContain("สูงกว่าเดือนก่อน 22.47% · ดีขึ้น");   // Lead 109 จาก 89
    expect(screen.getByText("ดีขึ้น").className).toContain("ads-good");
    expect(screen.getByText("เทียบเดือนก่อนไม่ได้")).toBeTruthy();       // คนทัก before = null
    expect(screen.queryByText(/เป้าเดือน/)).toBeNull();   // คำว่า "เป้าเดือน" ไม่ต้องมี — เลขเป้าอยู่หลัง / แล้ว
    expect(screen.queryByText(/ทำได้/)).toBeNull();
    expect(screen.queryByText(/จากแอด Meta/)).toBeNull();
  });
  it("ส่วนโค้งเป็นภาพเปล่า ไม่มีตัวเลขซ้ำ (กฎ: หนึ่งบล็อกมีตัวเลขเด่นตัวเดียว)", () => {
    const { container } = show();
    expect(container.querySelectorAll(".pg").length).toBe(2);
    expect(container.querySelectorAll(".pg .pg-value")).toHaveLength(0);
    expect(container.querySelectorAll(".pg .pg-state")).toHaveLength(0);
  });
  it("บริบทที่หายจากจอ ไปอยู่ครบในไอคอน i และ 'หล่นแรงสุด' ยังอยู่บนจอ", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: /รายละเอียด คนทัก/ }));
    const tip = screen.getByRole("tooltip");
    for (const line of ["จากแอด Meta 1,466 · ทีมกรอก 19/20 วัน", "ทำได้ 86.89% ของเป้าเดือน"]) {
      expect(tip.textContent).toContain(line);
    }
    expect(screen.getByText("คอขวด")).toBeTruthy();      // คอขวดต้องเห็นโดยไม่ต้องเปิดไอคอน
  });
  it("ป้ายอัตราอยู่ระหว่างสองขั้น ไม่มีช่องป้ายว่างเหนือหัวข้อ", () => {
    const { container } = show();
    const path = container.querySelector(".sf-path");
    expect([...path.children].map(el => el.classList.contains("ads-stage"))).toEqual([true, false, true]);
    const rate = screen.getByRole("group", { name: /คนทัก → Lead.*8.43%/ });
    expect(rate.closest(".sf-between").classList.contains("is-leak")).toBe(true);
    expect(rate.textContent).toContain("เทียบไม่ได้");
    expect(path.querySelector(".ads-stage .sf-link")).toBeNull();
  });
});

/* รีวิว UX 25 ก.ย. ข้อ 10: ขั้นที่ไม่มีข้อมูลเลยขึ้น "— / ยังไม่ตั้งเป้า / เทียบเดือนก่อนไม่ได้" ซ้ำทุกกล่อง
   ไม่มีค่า = พูดประโยคเดียวพอ ไม่ต้องไล่บอกว่าเทียบอะไรไม่ได้บ้าง */
describe("ขั้นที่ยังไม่มีข้อมูล", () => {
  it("ค่าเป็น null = ขึ้น 'ยังไม่มีข้อมูล' บรรทัดเดียว ไม่มี 'ยังไม่ตั้งเป้า' หรือ 'เทียบเดือนก่อนไม่ได้'", () => {
    render(<SalePipeline row gauge items={[{ key: "deposits", label: "มัดจำ", value: null, before: null, fmt: "int" }]} goals={{}} />);
    const foot = document.querySelector(".aw-metric-foot");
    expect(foot.textContent).toBe("ยังไม่มีข้อมูล");
  });
});

/* โหมดช่วงที่เลือก (อาร์ต 9 ธ.ค. 69 "ทำไมไม่เอาแบบหน้าแรก") — การ์ดขั้นหน้าตาเดียวกับเดือนนี้ แต่ไม่มีเป้า: เทียบช่วงก่อนหน้า ไม่พูด "ยังไม่ตั้งเป้า" */
describe("SalePipeline โหมด gauge ในช่วงที่เลือก", () => {
  it("เทียบตาม vsLabel · ไม่ขึ้นยังไม่ตั้งเป้า · ไม่มีหน้าปัด", () => {
    const { container } = render(<SalePipeline row gauge goals={null} vsLabel="ช่วงก่อนหน้า" worstKey="qualified" items={items} />);
    const feet = [...container.querySelectorAll(".aw-metric-foot")].map((f) => f.textContent);
    expect(feet[1]).toContain("สูงกว่าช่วงก่อนหน้า 22.47%");
    expect(feet.join(" ")).not.toMatch(/ยังไม่ตั้งเป้า|เดือนก่อน/);
    expect(feet[0]).toContain("เทียบช่วงก่อนหน้าไม่ได้");
    expect(container.querySelectorAll(".pg")).toHaveLength(0);
    expect(container.querySelectorAll(".ads-stage")).toHaveLength(2);
  });
});

describe("เทียบอัตราระหว่างขั้น", () => {
  const sales = { inquiries: 702, days: 14, inquiryFilledDays: 14, leads: 198, deposits: 96, orders: 97 };
  const prevSales = { inquiries: 603, days: 14, inquiryFilledDays: 14, leads: 264, deposits: 118, orders: 102 };
  const make = (over = {}) => salesPipeline({
    sales, prevSales, depositsSince: "2026-09-01", from: "2026-12-01", to: "2026-12-14",
    previousRange: { from: "2026-11-01", to: "2026-11-14" }, ...over,
  });
  const draw = over => {
    const pipe = make(over);
    return render(<SalePipeline row gauge items={pipe.items.slice(0, 4)} worstKey={pipe.worstKey}
      previousLabel="1 – 14 พ.ย."/>);
  };
  it("จับคู่คนทักกับ Lead ในแบรนด์และวันเดียวกัน โดยไม่แก้ยอด Lead หรืออัตรามัดจำ", () => {
    const brands = ["b_td","b_jk","b_ta","b_jt"].map(id => ({id, name:id}));
    const fact = (id, day, inquiries, qualified_leads) => ({
      brand_id:id, fact_date:"2026-12-0" + day, source:id === "b_jt" ? "tmk" : "crm",
      inquiry_filled:inquiries !== null, inquiries:inquiries ?? 0, qualified_leads,
      gross_revenue:1000, revenue_new:800, deposits:10, orders:8,
    });
    const rows = [
      fact("b_td",1,500,100), fact("b_td",2,200,98),
      fact("b_jk",1,0,0), fact("b_jk",2,621,89),
      fact("b_ta",1,337,60), fact("b_ta",2,null,5),
      fact("b_jt",1,900,0), fact("b_jt",2,800,0),
    ];
    const view = buildOverviewModel({
      data:{brands}, ads:{source:"meta_pilot", sales:rows, cards:[], salesGoals:[]},
      filters:{period:"custom", from:"2026-12-01", to:"2026-12-02", basis:"total", channel:"all"},
      inBrandScope:()=>true, brandFilter:"all",
    });
    const {items:steps, worstKey} = view.overallPipeline;
    expect(steps[0]).toMatchObject({value:1658, coverage:"กรอกแล้ว 5/6 รายการ"});
    expect(steps[1]).toMatchObject({value:352, conv:null});
    expect(steps[2].conv).toBe(60/352);
    expect(worstKey).not.toBe("qualified");
    const ta = view.pipelines.b_ta.items;
    expect(stageRate(ta[0],ta[1]).current).toBe(60/337);
    const td = view.pipelines.b_td.items;
    expect(stageRate(td[0],td[1]).current).toBe(198/700);
    render(<SalePipeline row gauge items={steps.slice(0,4)} worstKey={worstKey}/>);
    const link = screen.getByRole("group", {name:/คนทัก → Lead.*20.92%.*347 \/ 1,658.*เฉพาะวันที่มีข้อมูล/});
    expect(within(link).getByText("347 / 1,658")).toBeTruthy();
    expect(link.textContent).not.toMatch(/คอขวด|เดิม|จุด|เทียบไม่ได้/);
    expect(screen.getByText("352")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"รายละเอียด คนทัก (ทีมกรอก)"}));
    expect(screen.getByRole("tooltip").textContent).toContain("ไม่นับ 5 Lead");
  });
  it("ข้อมูลบางวันไม่เทียบกับเดือนเต็ม แยกกลุ่มใช้ Lead ของวันที่กรอกคนทัก และไม่เติมค่าที่ขาด", () => {
    const part = {...sales, inquiriesIncomplete:true, inquiryFilledDays:13, inquiryRows:14, leadsOnInquiryDays:0};
    const rateOf = (patch, basis="total") => {
      const {items:steps}=make({sales:{...part,...patch}, basis});
      return stageRate(steps[0],steps[1]);
    };
    expect(rateOf({})).toMatchObject({current:0, previous:null, points:null});
    expect(rateOf({inquiries:0}).current).toBeNull();
    expect(rateOf({leadsOnInquiryDays:null}).current).toBeNull();
    expect(rateOf({qualifiedIncomplete:true, leads:null}).current).toBeNull();
    const split = {leadsNew:110, leadsOnInquiryDays:190, leadsOnInquiryDaysNew:104};
    expect(rateOf(split, "new")).toMatchObject({current:104/702, matched:{leads:104, inquiries:702}, previous:null});
    expect(rateOf(split, "old")).toMatchObject({current:86/702, matched:{leads:86, inquiries:702}, previous:null});
    expect(rateOf({...split, leadsOnInquiryDaysNew:null}, "new").current).toBeNull();
    expect(rateOf({...split, leadsNew:null}, "new").current).toBeNull();
  });
  it("Lead ลูกค้าใหม่ของวันที่กรอกคนทักมาจากข้อมูลรายวัน วันที่ไม่รู้กลุ่มไม่เดาเป็นศูนย์", () => {
    const day = (d, inquiries, leads, fresh, known = true) => ({ brand_id:"b_ta", fact_date:"2026-12-0" + d, source:"crm",
      inquiry_filled:inquiries !== null, inquiries:inquiries ?? 0, qualified_leads:leads, leads_new:fresh, leads_split_known:known, gross_revenue:0, revenue_new:0, orders:0, deposits:0 });
    const of = rows => salesFactsByBrand(rows, { from:"2026-12-01", to:"2026-12-02", requireComplete:true }).get("b_ta");
    expect(of([day(1,100,20,15), day(2,null,5,4)])).toMatchObject({ leadsNew:19, leadsOnInquiryDays:20, leadsOnInquiryDaysNew:15 });
    expect(of([day(1,100,20,15,false), day(2,null,5,4)]).leadsOnInquiryDaysNew).toBeNull();
  });
  it("เทียบอัตราจากจำนวนสองคู่ด้วยจุดเปอร์เซ็นต์ ไม่ตัดอัตราเกินร้อยและไม่มีแผงขยาย", () => {
    draw();
    const link = screen.getByRole("group", { name: /คนทัก → Lead.*28.20%.*43.78%.*ลดลง 15.57 จุดเปอร์เซ็นต์/ });
    expect(screen.getByRole("group", { name: /Lead → มัดจำ.*48.48%.*เพิ่มขึ้น/ })).toBeTruthy();
    expect(screen.getByRole("group", { name: /มัดจำ → ยืนยันออเดอร์.*101.04%.*เพิ่มขึ้น/ })).toBeTruthy();
    expect(within(link).getByText("เดิม 43.78%")).toBeTruthy();
    expect(within(link).getByText("15.57 จุด")).toBeTruthy();
    expect(link.querySelector("button")).toBeNull();
    expect(screen.queryByText(/วิธีคิด|อัตราเกิน 100% ได้/)).toBeNull();
    expect(screen.queryByRole("region")).toBeNull();
  });
  it.each([
    ["new", /คนทัก → Lead.*จากคนทักทุกกลุ่ม.*14\.24%.*19\.90%.*ลดลง 5\.65 จุด/, /Lead → มัดจำ.*55\.00%.*50\.00%/],
    ["old", /คนทัก → Lead.*จากคนทักทุกกลุ่ม.*13\.96%.*23\.88%.*ลดลง/, /Lead → มัดจำ.*41\.83%/],
  ])("กด %s แล้วยังเห็นอัตราคนทัก → Lead พร้อมบอกว่าหารคนทักทุกกลุ่ม", (basis, first, second) => {
    const over = { basis, sales: { ...sales, leadsNew: 100, depositsNew: 55, ordersNew: 50 }, prevSales: { ...prevSales, leadsNew: 120, depositsNew: 60, ordersNew: 55 } };
    const { container } = draw(over);
    expect(screen.getByRole("group", { name: first }).textContent).toContain("จากคนทักทุกกลุ่ม");
    expect(screen.getByRole("group", { name: second })).toBeTruthy();
    expect(container.textContent.match(/จากคนทักทุกกลุ่ม/g)).toHaveLength(1);
    // ตัวหารคนละกลุ่ม จึงไม่ใช้ขั้นนี้ชี้คอขวด
    expect(make(over).worstKey).not.toBe("qualified");
  });
  it.each([["new", 60], ["old", 37]])("ระบบสองขั้น (JUNTAKARN) กด %s เห็นอัตราคนทัก → ยืนยันออเดอร์", (basis, count) => {
    const { items } = make({ basis, stages: ["inquiries", "closed"], sales: { ...sales, ordersNew: 60 } });
    expect(stageRate(items[0], items[3])).toMatchObject({ current: count / 702, reason: null });
  });
  it("ลูกค้าใหม่บวกลูกค้าเก่าเท่ากับอัตรารวม และไม่รู้กลุ่มยังเป็นขีด", () => {
    const rate = (basis, leadsNew = 100) => { const { items } = make({ basis, sales: { ...sales, leadsNew } }); return stageRate(items[0], items[1]).current; };
    expect(rate("new") + rate("old")).toBeCloseTo(rate("total"), 10);
    expect(rate("new", null)).toBeNull();
  });
  it("ระบบสองขั้นเปรียบเทียบคนทักกับยืนยันออเดอร์โดยตรง ไม่สร้างสองขั้นที่ต้นทางไม่มี", () => {
    const { container } = draw({ stages: ["inquiries", "closed"] });
    expect(container.querySelectorAll(".ads-stage")).toHaveLength(2);
    expect(screen.getByRole("group", { name: /คนทัก → ยืนยันออเดอร์.*13.81%.*16.91%/ })).toBeTruthy();
    expect(screen.queryByText("คอขวด")).toBeNull();
  });
  it("ช่วงก่อนมีวันขาดหรือมัดจำเพิ่งเริ่มกลางช่วง งดระบุทิศทาง", () => {
    const { items: steps } = make({ prevSales: { ...prevSales, inquiryFilledDays: 13 }, depositsSince: "2026-11-05" });
    for (const i of [1,2,3]) {
      expect(stageRate(steps[i-1], steps[i])).toMatchObject({ previous:null, points:null });
    }
    const old = make({ depositsSince: "2026-12-01" });
    expect(old.items[2].before).toBeNull();
    expect(stageRate(old.items[2], old.items[3]).previous).toBeNull();
  });
  it("รักษาค่าศูนย์ ฐานเดิมศูนย์ เท่าเดิม และฐานน้อยแยกจากข้อมูลที่หาย", () => {
    const rate = (a, b, x, y) => stageRate({ value: a, before: x }, { value: b, before: y, conv: a ? b/a : null });
    expect(rate(100,0,100,20)).toMatchObject({ current:0, previous:0.2, points:-20 });
    expect(rate(100,20,100,0)).toMatchObject({ points:20 });
    expect(rate(0,2,10,2)).toMatchObject({ current:null, points:null });
    expect(rate(10,1,0,2)).toMatchObject({ previous:null, points:null });
    expect(rate(10,1,20,2)).toMatchObject({ points:0 });
    expect(rate(5,4,5,5)).toMatchObject({ lowBase:true });
  });
});
