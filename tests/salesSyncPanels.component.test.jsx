// @vitest-environment jsdom
/* หน้า Sync — ส่วนระบบขาย · creative · สิทธิ์ ระดับหน้าจอ: ทุกสถานะ "ไม่มีข้อมูล" ต้องอ่านออกว่าเพราะอะไร */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AccessPanel, CoverageTable, GoalMatrix, InventoryList } from "../src/modules/marketing/ads/SalesSyncPanels.jsx";

afterEach(cleanup);
const brands = [{ id: "b_td", name: "TEAMDEE" }, { id: "b_jt", name: "JUNTAKARN" }];
const noSource = { id: "b_new", name: "แบรนด์ใหม่" };   // แบรนด์ที่ยังไม่มีแหล่งยอดขายเลย (JUNTAKARN มีแล้วตั้งแต่ 18 ก.ย. 69)
const day = (fact_date, patch = {}) => ({ brand_id: "b_td", fact_date, inquiries: 0, inquiry_filled: false, qualified_leads: 1, deposits: 0, orders: 1, gross_revenue: 100, ...patch });

/* รื้อ 10 ธ.ค. 69: ความครบเป็นตารางแบรนด์ละแถว · ตัวชี้วัด × เดือน เป็นช่องเล็ก (เดิมไล่ 25 แถวที่เกือบทั้งหมดคือ "ครบ")
   ครบ = เครื่องหมายถูกเงียบๆ · ช่องที่ทีมต้องทำโชว์ตัวเลข · คำเต็มของทุกช่องยังอยู่ (title + โปรแกรมอ่านจอ) */
describe("CoverageTable", () => {
  const facts = [day("2026-08-01"), day("2026-08-02"), day("2026-09-01", { inquiry_filled: true, deposits: 2 }), day("2026-09-02", { deposits: 1 })];
  const rowOf = (name) => screen.getAllByRole("row").find((row) => row.querySelector("th")?.textContent === name);
  const cellOf = (row, metric, month) => row.querySelector(`td[data-metric="${metric}"][data-month="${month}"] .sy-cell`);

  it("แบรนด์ละแถว · ทีมยังไม่กรอก / กรอกบางวัน บอกในช่องของตัวชี้วัดนั้น · ยังไม่เริ่มเก็บ = สีข้อจำกัดของแหล่ง", () => {
    render(<CoverageTable facts={facts} brands={brands} from="2026-08-01" to="2026-09-02" />);
    expect(screen.getAllByRole("row").filter((row) => row.querySelector('th[scope="row"]')).map((row) => row.querySelector("th").textContent)).toEqual(["TEAMDEE", "JUNTAKARN"]);
    const td = rowOf("TEAMDEE");
    expect(cellOf(td, "inquiries", "2026-08").textContent).toContain("ทีมยังไม่กรอก");
    expect(cellOf(td, "inquiries", "2026-08").className).toContain("not_filled");
    const sep = cellOf(td, "inquiries", "2026-09");
    expect(sep.textContent).toContain("กรอก 1/2");
    expect(sep.getAttribute("title")).toBe("กรอก 1/2");
    const deposits = cellOf(td, "deposits", "2026-08");
    expect(deposits.textContent).toContain("เริ่มเก็บ 1 ก.ย.");
    expect(deposits.className).toContain("since");
    // JUNTAKARN ไม่มีขั้นมัดจำในระบบขาย → ต้องบอกว่าไม่มีขั้นนี้ ไม่ใช่ปล่อยให้ดูเหมือนทีมไม่กรอก
    expect(cellOf(rowOf("JUNTAKARN"), "deposits", "2026-09").textContent).toContain("ระบบขายไม่มีขั้นนี้");
    // หัวตารางสรุปว่าทีมต้องกรอกเพิ่มกี่ช่อง (นับเฉพาะช่องที่คนต้องทำ ไม่นับข้อจำกัดของแหล่ง)
    expect(document.querySelector(".sy-cov-sum").textContent).toMatch(/ทีมต้องกรอกเพิ่ม \d+ ช่อง/);
  });
  it("ช่องที่ครบไม่โชว์คำว่าครบซ้ำทุกช่อง — เครื่องหมายถูก (คำเต็มยังอ่านได้)", () => {
    render(<CoverageTable facts={facts} brands={brands} from="2026-08-01" to="2026-09-02" />);
    const full = cellOf(rowOf("TEAMDEE"), "orders", "2026-08");
    expect(full.className).toContain("full");
    expect(full.querySelector("svg")).toBeTruthy();
    expect(full.querySelector('[aria-hidden="true"]')?.textContent ?? "").not.toContain("ครบ");
    expect(full.textContent).toContain("ครบ");   // ข้อความสำหรับโปรแกรมอ่านจอ
  });
  it("แบรนด์ที่ยังไม่มีแหล่งยอดขาย ไม่มีแถว บอกครั้งเดียวใต้ตาราง", () => {
    render(<CoverageTable facts={facts} brands={[...brands, noSource]} from="2026-08-01" to="2026-09-02" />);
    expect(rowOf("แบรนด์ใหม่")).toBeUndefined();
    expect(screen.getAllByText(/รอเชื่อมแหล่งข้อมูล/)).toHaveLength(1);
  });
  it("ระบบขายเริ่มเก็บกลางเดือน = สีข้อจำกัดของแหล่ง ไม่ใช่สีเตือนให้ทีมกรอก", () => {
    render(<CoverageTable facts={[day("2026-08-02"), day("2026-08-03")]} brands={[brands[0]]} from="2026-08-01" to="2026-08-03" />);
    const started = [...document.querySelectorAll(".sy-cell")].filter((el) => /^เริ่ม /.test(el.getAttribute("title") ?? ""));
    expect(started.length).toBeGreaterThan(0);
    for (const el of started) expect(el.className).toContain("since");
  });
  it("หัวคอลัมน์บอกช่วงวันจริง: เริ่มกลางเดือน · เดือนที่ยังไม่จบ", () => {
    render(<CoverageTable facts={[day("2026-06-18"), day("2026-09-17")]} brands={[brands[0]]} from="2026-06-18" to="2026-09-17" today="2026-09-17" />);
    expect(screen.getAllByRole("columnheader", { name: /มิ\.ย\. 69.*18–30/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("columnheader", { name: /ก\.ย\. 69.*ถึงวันนี้/ }).length).toBeGreaterThan(0);
  });
  it("ไม่มีข้อมูลเลย = บอกว่าจะขึ้นเมื่อไร", () => {
    render(<CoverageTable facts={[]} brands={[]} from="2026-09-01" to="2026-09-17" />);
    expect(screen.getByText("ยังไม่มีข้อมูลความครบ")).toBeTruthy();
  });
});

describe("GoalMatrix", () => {
  it("ตารางแบรนด์ × ช่องเป้า โชว์ตัวเลขจริง · ช่องที่ยังไม่ตั้ง = — · สรุปช่องที่ขาดด้านบน · แบรนด์ที่ยังไม่มีแหล่ง = รอเชื่อม", () => {
    render(<GoalMatrix brands={[...brands, noSource]} goals={[{ brand_id: "b_td", goal_source: "sale_target", version: 0, sales_target: 3300000, orders_target: 193, deposits_target: 206, leads_target: 344, inquiry_target: 1173 }]} />);
    const td = screen.getByRole("row", { name: /TEAMDEE/ });
    expect(within(td).getByText("เป้าแบบเก่า")).toBeTruthy();
    expect(within(td).getByText("฿3,300,000")).toBeTruthy();   // ยอดเต็มบาทไม่ต้องมี .00
    expect(within(td).getByText("1,173")).toBeTruthy();
    expect(within(td).getAllByText("—")).toHaveLength(8);
    // สรุปช่องที่ขาด แยกบรรทัดละแบรนด์ (JUNTAKARN ยังไม่มีเป้าเลย จึงมีบรรทัดของตัวเองด้วย)
    const lines = screen.getAllByText(/ยังไม่ตั้ง:/).map((el) => el.closest("li").textContent);
    expect(lines.some((line) => line.startsWith("TEAMDEE"))).toBe(true);
    expect(lines.some((line) => line.startsWith("JUNTAKARN"))).toBe(true);
    const summary = lines.join(" ");
    for (const label of ["งบแอด", "CPL", "ROAS", "%Ads", "CAC", "ต้นทุนต่อคนทัก", "เป้ายอดขาย", "ยอดลูกค้าใหม่"]) expect(summary).toContain(label);
    expect(within(screen.getByRole("row", { name: /แบรนด์ใหม่/ })).getByText("รอเชื่อมแหล่งข้อมูล")).toBeTruthy();
    // JUNTAKARN มีแหล่งแล้วแต่ยังไม่มีใครตั้งเป้าให้ → ต้องบอกว่า "ยังไม่ตั้งเป้า" ไม่ใช่ "รอเชื่อมแหล่งข้อมูล"
    expect(within(screen.getByRole("row", { name: /JUNTAKARN/ })).getByText("ยังไม่ตั้งเป้า")).toBeTruthy();
    // แถวที่ขาดบอกจำนวนช่องที่ขาดท้ายแถว · หัวส่วนบอกว่าตั้งครบกี่แบรนด์
    expect(within(td).getByText("ขาด 8 ช่อง")).toBeTruthy();
    expect(document.querySelector(".sy-goal-sum").textContent).toBe("ครบตามแหล่ง 0/2 แบรนด์");
  });
  it("ไม่มีเป้าเลย = ยังไม่ตั้งเป้า · ตั้งครบ = ไม่มีบรรทัดสรุปช่องที่ขาด", () => {
    render(<GoalMatrix brands={[brands[0]]} goals={[]} />);
    expect(screen.getByText("ยังไม่ตั้งเป้า")).toBeTruthy();
    cleanup();
    const full = { brand_id: "b_td", goal_source: "sale_goal", version: 3, sales_target: 1, sales_new_target: 1, sales_old_target: 0, orders_target: 1, deposits_target: 1, leads_target: 1, inquiry_target: 1, ad_budget: 1000, cpl: 400, roas: 6, pct_ads_new: 0.16, cac: 5000, cpi: 90 };
    render(<GoalMatrix brands={[brands[0]]} goals={[full]} />);
    expect(screen.getByText("หน้าเป้าหมาย v3")).toBeTruthy();
    expect(screen.getByText("6.00×")).toBeTruthy();
    expect(screen.getByText("16.00%")).toBeTruthy();
    expect(screen.queryByText(/ยังไม่ตั้ง:/)).toBeNull();
    expect(document.querySelector(".sy-goal-sum").textContent).toBe("ครบตามแหล่ง 1/1 แบรนด์");
    expect(screen.getByText("฿0")).toBeTruthy();
    expect(screen.getByText("฿1,000")).toBeTruthy();      // งบแอดเต็มบาท
    expect(screen.getByText("฿400")).toBeTruthy();
  });
  it("แสดงยอดและจำนวนแยกกลุ่มพร้อมกัน ระบุช่องที่ TMK ไม่ส่งโดยไม่เตือนให้ไปตั้ง", () => {
    render(<GoalMatrix brands={brands} goals={[
      { brand_id: "b_td", goal_source: "sale_goal", sales_target: 3500000, sales_new_target: 2100000, sales_old_target: 1400000,
        leads_target: 300, leads_new_target: 200, leads_old_target: 100, deposits_new_target: 0, orders_old_target: 40 },
      { brand_id: "b_jt", goal_source: "tmk_month", sales_target: 255000, ad_budget: 60000, roas: 4.25 },
    ]}/>);
    expect(screen.getByRole("columnheader", { name: "ยอดเก่า" })).toBeTruthy();
    for (const value of ["฿2,100,000", "฿1,400,000", "ใหม่ 200", "เก่า 100", "ใหม่ 0", "เก่า 40"])
      expect(screen.getByText(value)).toBeTruthy();
    expect(screen.getByText(/แยกลูกค้าใหม่และเก่า 1\/2/)).toBeTruthy();
    const jt = screen.getByRole("row", { name: /JUNTAKARN/ });
    expect(jt.textContent).toContain("ครบตามแหล่ง");
    expect(jt.textContent).toContain("TMK ยังไม่ส่งช่องนี้");
    expect(jt.textContent).not.toContain("ขาด");
  });
});

describe("InventoryList", () => {
  it("ยังไม่เคยสำรวจ = บอกว่าระบบสำรวจเองวันละครั้ง", () => {
    render(<InventoryList run={null} />);
    expect(screen.getByText("ยังไม่เคยสำรวจแหล่งข้อมูล")).toBeTruthy();
  });
  it("แยก มีข้อมูล / ยังไม่มีข้อมูล / เรียกได้ / อ่านไม่ได้", () => {
    render(<InventoryList run={{ started_at: "2026-09-17T01:00:00Z", trigger_kind: "cron", summary: {
      goals: { state: "open", rowCount: 0, summary: {} }, legacyTargets: { state: "open", rowCount: 18, summary: { "2026-09-01": {} } },
      pipeline: { state: "open", summary: {} }, plRevenue: { state: "open", rowCount: 0, summary: {} },
    } }} />);
    expect(screen.getByText("ระบบพร้อม แต่ยังไม่มีใครบันทึกเป้าในหน้าเป้าหมาย")).toBeTruthy();
    expect(screen.getByText("มีข้อมูล")).toBeTruthy();
    expect(screen.getByText("เรียกได้")).toBeTruthy();
    expect(screen.getByText("อ่านไม่ได้")).toBeTruthy();
    // หัวส่วนสรุปว่าอ่านได้กี่แหล่ง (มีข้อมูล + เรียกได้)
    expect(document.querySelector(".sy-inv-sum").textContent).toBe("อ่านได้ 2 จาก 4 แหล่ง");
  });
});

describe("AccessPanel", () => {
  it("token เหลือกี่วัน · คีย์ระบบขายยืนยันจากรอบดึงล่าสุด", () => {
    render(<MemoryRouter><AccessPanel now={Date.parse("2026-09-17T00:00:00Z")}
      authorizations={[{ id: "a1", status: "connected", expires_at: "2026-11-14T08:46:00Z", provider_user_name: "Art" }]}
      salesRun={{ status: "success", started_at: "2026-09-17T01:00:00Z" }} /></MemoryRouter>);
    expect(screen.getByText("เหลือ 58 วัน")).toBeTruthy();
    expect(screen.getByText("ใช้ได้")).toBeTruthy();
  });
  it("Meta ไม่ส่งวันหมดอายุ = บอกว่าไม่รู้และเตือนไม่ได้ ไม่ใช่บอกว่าไม่มีวันหมดอายุ", () => {
    render(<MemoryRouter><AccessPanel authorizations={[{ id: "a1", status: "connected", expires_at: null }]} /></MemoryRouter>);
    expect(screen.getByText("ไม่รู้วันหมดอายุ")).toBeTruthy();
    expect(screen.getByText(/Meta ไม่ระบุวันหมดอายุ จึงเตือนล่วงหน้าไม่ได้/)).toBeTruthy();
    expect(screen.queryByText("ไม่มีวันหมดอายุ")).toBeNull();
  });
});
