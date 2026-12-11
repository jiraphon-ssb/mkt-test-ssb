// @vitest-environment jsdom
/* ตารางแคมเปญ — ระดับหน้าจอ (หน้าที่ทีมเปิดบ่อยสุด)
   ใช้ข้อมูลผ่านท่อจริง campaignRows → withSpendShare → campaignDecision เหมือน CampaignsView
   จึงจับได้ทั้งตอนตารางพัง และตอนที่ท่อข้อมูลเปลี่ยนรูปจนตารางแสดงผิด
   กราฟถูกแทนด้วยของปลอม: Chart.js ต้องมี canvas จริงและ ThemeContext ซึ่งไม่ใช่สิ่งที่เทสนี้ตรวจ */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("../src/modules/marketing/dash/charts/ChartBox.jsx", () => ({
  ChartBox: ({ ariaLabel }) => <div data-testid="chart" aria-label={ariaLabel} />,
}));

const { CampaignsTable } = await import("../src/modules/marketing/campaigns/CampaignsTable.jsx");
const { campaignRows, campaignDecision, withSpendShare } = await import("../src/modules/marketing/adsCampaigns.js");

afterEach(cleanup);
beforeAll(() => { window.scrollTo = () => {}; });   // ลิ้นชักคืนตำแหน่ง scroll ตอนปิด — jsdom ไม่มีเมธอดนี้

const RANGE = { start: "2026-07-01T00:00:00.000Z", end: "2026-07-16T00:00:00.000Z" };
const PREV = { start: "2026-06-16T00:00:00.000Z", end: "2026-07-01T00:00:00.000Z" };
const BRANDS = [{ id: "b_td", name: "TEAMDEE" }];
const card = (id, day, over = {}) => ({
  id, track: "project", status: "measured", brand_id: "b_td", archived: true,
  campaign: "Always-on — คนเคยทัก", creative: "ชิ้น A",
  brief: { channels: ["Facebook"], publish_at: null },
  metrics: {
    spend: 1000, leads: 4, revenue: 3000, impressions: 20_000, clicks: 300, reach: 10_000,
    measured_at: `2026-07-${String(day).padStart(2, "0")}T09:00:00.000Z`,
  },
  ...over,
});
const cards = [
  card("a1", 3), card("a2", 5),
  card("a3", 8, { campaign: "Prospecting — กลุ่มใหม่", metrics: { ...card("x", 8).metrics, spend: 2000, leads: 0 } }),
];
const campaignBudgets = [
  { brand_id: "b_td", channel: "Meta Ads", campaign: "Always-on — คนเคยทัก", month: "2026-07", share: 0.6, objective: "messages", status: "active" },
  { brand_id: "b_td", channel: "Meta Ads", campaign: "Prospecting — กลุ่มใหม่", month: "2026-07", share: 0.4, objective: "leads", status: "active" },
];

const buildRows = () => withSpendShare(campaignRows(cards, RANGE, {
  brands: BRANDS, adBudgets: [{ brand_id: "b_td", channel: "Facebook", month: "2026-07", amount: 10_000 }],
  campaignBudgets, today: "2026-07-15", prevRange: PREV,
})).map((row) => ({ ...row, decision: campaignDecision(row, null) }));

const show = (props = {}) => render(
  <CampaignsTable
    rows={buildRows()} compareLabel="ช่วงก่อนหน้า" revenueLabel="ยอดรวม"
    {...props}
  />,
);

/* 10 ธ.ค. 69: ChatGPT Ads นับเหตุการณ์ pixel (กด LINE) ไม่ใช่แชท — เลือกเฉพาะ ChatGPT ต้องไม่ขึ้นคำของ Meta
   · มุมมองรวมหลายช่องทางคง "แชท" (อาร์ตเคาะ) */
describe("CampaignsTable — ป้ายผลลัพธ์ตามช่องทาง", () => {
  const chatgpt = (id, label = "กด LINE") => card(id, 4, { campaign: "TD | Clicks", ad_platform: "ChatGPT Ads", brief: { channels: ["ChatGPT Ads"], publish_at: null }, result_label: label });
  const rowsOf = (list) => withSpendShare(campaignRows(list, RANGE, { brands: BRANDS, today: "2026-07-15" })).map((row) => ({ ...row, decision: campaignDecision(row, null) }));
  it("เฉพาะ ChatGPT Ads: หัวคอลัมน์ใช้ กด LINE", () => {
    const { container } = render(<CampaignsTable rows={rowsOf([chatgpt("g1")])} compareLabel="ช่วงก่อนหน้า" revenueLabel="ยอดรวม" renderDetail={() => null} />);
    const labels = container.querySelector(".cp-list-labels").textContent;
    expect(labels).toContain("กด LINE");
    expect(labels).toContain("ต้นทุนต่อกด LINE");
    expect(labels).not.toContain("แชท");
    expect(container.textContent).not.toContain("ต้นทุนต่อแชท");
  });
  it("มุมมองรวม Meta + ChatGPT: หัวคอลัมน์คง แชท", () => {
    const { container } = render(<CampaignsTable rows={rowsOf([...cards, chatgpt("g1")])} compareLabel="ช่วงก่อนหน้า" revenueLabel="ยอดรวม" renderDetail={() => null} />);
    expect(container.querySelector(".cp-list-labels").textContent).toContain("ต้นทุนต่อแชท");
  });
});

describe("CampaignsTable — สิ่งที่เห็นบนหน้าจอ", () => {
  it("ขึ้นครบทุกแคมเปญพร้อมจำนวนรายการ", () => {
    show();
    expect(screen.getByRole("heading", { name: "รายการแคมเปญ" })).toBeTruthy();
    expect(screen.getByText("2 รายการ")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Always-on — คนเคยทัก" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Prospecting — กลุ่มใหม่" })).toBeTruthy();
  });

  /* 26 ก.ย. อาร์ตสั่งลบกล่องสรุป 3 ใบ (ค่าแอด/ผลลัพธ์/ยอดขาย) — ตัวเลขรวมอยู่ในหน้าภาพรวมแล้ว */
  it("ไม่มีกล่องสรุปเหนือรายการ", () => {
    const { container } = show();
    expect(container.querySelector(".cp-summary")).toBeNull();
  });

  it("ค่าที่ยังไม่รู้ขึ้น — ไม่ใช่ 0 (แคมเปญที่ยังไม่มีผลลัพธ์ต้องไม่ดูเหมือน CPL เป็นศูนย์)", () => {
    const { container } = show();
    const rows = [...container.querySelectorAll(".cp-campaign")];
    const prospecting = rows.find((row) => row.textContent.includes("Prospecting"));
    expect(prospecting.querySelector('[data-label="ต้นทุนต่อแชท"] b').textContent).toBe("—");
  });

  /* 11 ธ.ค. (อาร์ต "หน้าแคมเปญเอาสิ่งที่ต้องลงมือทำออก เพราะมีในหน้าที่เราพึ่งทำไปแล้ว"):
     หน้าแคมเปญ = สมุดผลงาน — ไม่มีกลุ่มสิ่งที่ต้องทำ · หัวรายการ = ยอดรวม + ค่าแอดแบ่งตามช่องทาง/แบรนด์ */
  it("ไม่มีกลุ่มสิ่งที่ต้องทำ: ไม่มีหัวกลุ่ม ป้ายคำตัดสิน หรือแถบแบ่งตามคำตัดสิน", () => {
    const { container } = show();
    expect(container.querySelector(".cp-group-head, .cp-tag, .cp-money")).toBeNull();
    expect(container.textContent).not.toMatch(/ควรหยุด|สเกลได้|งบติดขัด|ตามสิ่งที่ต้องทำ|ค่าแอดไปอยู่ไหน/);
  });
  /* อาร์ต 11 ธ.ค. "อันนี้ไม่เอา" — กล่องยอดรวม + แถบค่าแอดแบ่งช่องทางถอด หน้าเริ่มที่รายการเลย */
  it("ไม่มีกล่องยอดรวม / แถบแบ่งช่องทางเหนือรายการ", () => {
    const { container } = show();
    expect(container.querySelector(".cp-sum, .cp-split, .cp-totals")).toBeNull();
  });
  it("กดหัวคอลัมน์ = เรียงตามคอลัมน์นั้น (มากก่อน) · กดซ้ำ = กลับทิศ", () => {
    const { container } = show();
    const names = () => [...container.querySelectorAll(".cp-campaign h3")].map((h) => h.textContent);
    const chats = () => screen.getByRole("button", { name: "แชท" });
    fireEvent.click(chats());
    expect(chats().getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "ค่าแอด" }).getAttribute("aria-pressed")).toBe("false");
    expect(names()[0]).toBe("Always-on — คนเคยทัก");
    fireEvent.click(chats());
    expect(names()[0]).toBe("Prospecting — กลุ่มใหม่");
    expect(screen.queryByRole("button", { name: /^เรียง/ })).toBeNull();   // ไม่มีเมนูเรียงแยกแล้ว
  });




  it("ไม่มีแคมเปญ: บอกสาเหตุต่างกันระหว่างกรองไม่เจอ กับไม่มีข้อมูลในช่วงนั้นเลย", () => {
    const filtered = show({ rows: [] });
    expect(screen.getByText("ไม่พบแคมเปญตามตัวกรองนี้")).toBeTruthy();
    filtered.unmount();
    show({ rows: [], scopeEmpty: true });
    expect(screen.getByText("ไม่มีข้อมูลแคมเปญในช่วงเวลาหรือช่องทางนี้")).toBeTruthy();
  });
});

/* รื้อ 26 ก.ย. (อาร์ต: "ให้สอดคล้องกับระบบหรือข้อมูลที่มี") — ข้อมูลจริง 20/20 แถวขึ้น "ยังไม่ตั้งงบ · ไม่ระบุเป้าหมาย · เทียบไม่ได้" ซ้ำทุกแถว
   ตารางใหม่: ไม่ขึ้นช่องที่ไม่มีข้อมูล · CPL เทียบค่าเฉลี่ยแบรนด์ · ROAS เฉพาะที่ Meta เห็นยอด · สถานะจากท้ายชื่อ · ป้ายเฉพาะข้อยกเว้น */
describe("CampaignsTable — ตารางตามข้อมูลที่มีจริง", () => {
  const bare = () => withSpendShare(campaignRows(cards, RANGE, { brands: BRANDS, adBudgets: [], campaignBudgets: [], today: "2026-07-15" }))
    .map((row) => ({ ...row, decision: campaignDecision(row, null, undefined, { roasFromMeta: false }) }));
  const rowOf = (container, name) => [...container.querySelectorAll(".cp-campaign")].find((r) => r.textContent.includes(name));

  it("ไม่มีงบ/เป้าหมาย/สถานะ/ช่วงเทียบ = ไม่ขึ้นข้อความแทนที่ว่าง และไม่มีคอลัมน์งบ", () => {
    const { container } = show({ rows: bare() });
    for (const text of ["ยังไม่ตั้งงบ", "ไม่ระบุเป้าหมาย", "ไม่ทราบสถานะ", "เทียบไม่ได้"]) expect(container.textContent).not.toContain(text);
    expect(container.querySelector(".cp-list-labels").textContent).not.toContain("งบเดือน");
  });
  it("มีแถวที่ตั้งงบ = คอลัมน์งบกลับมา", () => {
    const { container } = show();
    expect(container.querySelector(".cp-list-labels").textContent).toContain("งบเดือน");
  });
  /* 9 ธ.ค. 69 อาร์ต: เอาเส้นเทียบเฉลี่ยออก → คอลัมน์ แชท · ต้นทุนต่อแชท · ROAS · %Ads (ชื่อบอกฐาน Meta ตาม glossary) */
  const label = (container) => container.querySelector(".cp-list-labels").textContent;
  it("หัวคอลัมน์ แชท · ต้นทุนต่อแชท · ROAS (Meta) · ไม่มี %Ads และเส้นเทียบเฉลี่ย (อาร์ตเอาออก 9 ธ.ค. 69)", () => {
    const { container } = show({ rows: bare() });
    for (const t of ["แชท", "ต้นทุนต่อแชท", "ROAS (Meta)"]) expect(label(container)).toContain(t);
    expect(label(container)).not.toContain("%Ads");
    expect(container.querySelector('[data-label="%Ads (Meta)"]')).toBeNull();
    expect(label(container)).not.toContain("เฉลี่ยแบรนด์");
    expect(container.querySelector(".cp-dev, .cp-pc")).toBeNull();
  });
  it("ค่าในแถว: แชท · ต้นทุนต่อแชท · ROAS", () => {
    const { container } = show({ rows: bare() });
    const row = rowOf(container, "Always-on");
    const val = (l) => row.querySelector(`[data-label="${l}"] b`).textContent;
    expect(val("แชท")).toBe("8");   // Always-on มี 2 การ์ด × 4
    expect(val("ต้นทุนต่อแชท")).toBe("฿250.00");
    expect(val("ROAS (Meta)")).toBe("3.00×");
  });
  it("Meta ไม่เห็นยอดขาย = ROAS ขึ้น — ไม่ใช่ 0 · ROAS ไม่ซ้ำใต้ชื่อแล้ว", () => {
    const rows = bare().map((r) => (r.name.startsWith("Always-on") ? r : { ...r, roas: null, pctAds: null }));
    const { container } = show({ rows });
    const row = rowOf(container, "Prospecting");
    expect(row.querySelector('[data-label="ROAS (Meta)"] b').textContent).toBe("—");
    expect(rowOf(container, "Always-on").querySelector(".cp-campaign-name").textContent).not.toContain("ROAS");
  });
  it("สถานะจากท้ายชื่อ บอกว่าอ่านจากชื่อ", () => {
    const rows = bare().map((r, i) => (i === 0 ? { ...r, name: "JD1 | RE | PIC | CLS" } : r));
    const { container } = show({ rows });
    expect(rowOf(container, "JD1 | RE").textContent).toContain("ปิดอยู่ (ตามชื่อ)");
  });
  /* 11 ธ.ค. (อาร์ต): ป้ายคำตัดสินในแถวถอด — คำตัดสินอยู่หน้า Optimize · ส่วนต่างเทียบช่วงก่อนใต้ แชท / ต้นทุนต่อแชท ด้วย */
  it("แถวไม่มีป้ายคำตัดสิน (ต้นทุนดี ฯลฯ)", () => {
    const rows = bare().map((r) => ({ ...r, decision: { tag: "good", label: "ต้นทุนดี", tone: "emerald", why: "x", next: "y" } }));
    const { container } = show({ rows });
    expect(container.querySelector(".cp-tag")).toBeNull();
    expect(container.querySelector(".cp-list").textContent).not.toContain("ต้นทุนดี");
  });
  it("แชทและต้นทุนต่อแชทมีเทียบช่วงก่อนใต้ตัวเลข เหมือนค่าแอด", () => {
    const rows = bare().map((r) => ({ ...r, delta: { ...r.delta, leads: 25, cpl: -10 } }));
    const { container } = show({ rows });
    const row = rowOf(container, "Always-on");
    expect(row.querySelector('[data-label="แชท"] .cp-delta').textContent).toBe("▲ 25.00%");
    expect(row.querySelector('[data-label="ต้นทุนต่อแชท"] .cp-delta').textContent).toBe("▼ 10.00%");
  });
});

/* 26 ก.ย. (สเปก campaign-page-audience): สลับมุม แคมเปญ | กลุ่มเป้าหมาย · CTR ลิงก์ · ความถี่ แสดงตลอด · สถานะโหลด */
/* อาร์ต 9 ธ.ค. 69 "ลบกลุ่มเป้าหมายออก" — หน้าแคมเปญมีมุมเดียว ไม่มีปุ่มสลับ */
describe("CampaignsTable — มุมเดียว (แคมเปญ)", () => {
  const labels = (container) => container.querySelector(".cp-list-labels").textContent;
  it("ไม่มีปุ่มสลับ แคมเปญ | กลุ่มเป้าหมาย · คอลัมน์ CTR ลิงก์ · ความถี่ ยังอยู่", () => {
    const { container } = show();
    expect(container.querySelector(".cp-column-view")).toBeNull();
    expect(screen.queryByRole("button", { name: "กลุ่มเป้าหมาย" })).toBeNull();
    expect(container.textContent).not.toContain("กลุ่มเป้าหมาย");
    expect(labels(container)).toContain("CTR ลิงก์");
    expect(labels(container)).toContain("ความถี่");
  });
  it("กำลังโหลด = บอกว่ากำลังโหลด ไม่ขึ้นข้อความไม่มีข้อมูล", () => {
    const { container } = show({ rows: [], loading: true, scopeEmpty: true });
    expect(screen.getByRole("status").textContent).toBe("กำลังโหลดแคมเปญ…");
    expect(container.textContent).not.toContain("ไม่มีข้อมูลแคมเปญ");
  });
});

/* ชุด A ข้อ 5: โหลดพัง = บอกตรงๆ + ลองใหม่ — ห้ามขึ้น "ไม่มีข้อมูลแคมเปญ" (อ่านแล้วเข้าใจว่าเดือนนี้ไม่ได้ยิงแอด) */
describe("CampaignsTable — โหลดไม่สำเร็จ", () => {
  it("ไม่ขึ้นข้อความไม่มีข้อมูล · มีปุ่มลองใหม่", () => {
    const retry = vi.fn();
    const { container } = show({ rows: [], scopeEmpty: true, loadError: true, loadErrorText: "อ่านยอดขายไม่สำเร็จ", onRetry: retry });
    expect(container.textContent).not.toContain("ไม่มีข้อมูลแคมเปญ");
    expect(container.textContent).toContain("โหลดตัวเลขไม่สำเร็จ · อ่านยอดขายไม่สำเร็จ");   // เหตุผลเฉพาะย้ายมาจากแถบบน (ทดสอบละเอียดรอบ 2)
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    expect(retry).toHaveBeenCalled();
  });
});


/* ชุด C (ข้อเล็ก): ชื่อที่ถูกตัดท้ายต้องชี้แล้วอ่านเต็มได้ */
it("ชื่อแคมเปญที่อาจถูกตัดมี title ให้อ่านเต็ม", () => {
  const { container } = show();
  const h3 = container.querySelector(".cp-campaign-name h3");
  expect(h3.getAttribute("title")).toBe(h3.textContent);
});


/* รื้อ UI 9 ธ.ค. 69 (อาร์ต: "ไม่เอาคำเยอะๆ"): สัดส่วนค่าแอดย้ายไปอยู่ในแผง ไม่ขึ้นซ้ำทุกแถว */
it("แถวไม่มีข้อความสัดส่วนค่าแอดซ้ำ · ส่วนต่างเทียบช่วงก่อนเป็นตัวเลขสั้น", () => {
  const { container } = show();
  expect(container.querySelector(".cp-list").textContent).not.toContain("ของค่าแอดทั้งหมด");
});

/* รื้อ UI 9 ธ.ค. 69: ล็อก scroll แบบ body fixed ทำให้ sidebar (sticky) เลื่อนขึ้นตามระยะที่เลื่อนไว้ หลังพื้นหลังมืด
   จอเมาส์ล็อก html อย่างเดียว · ท่า body hidden+fixed เก็บไว้เฉพาะจอสัมผัส (iOS เลื่อนทะลุถ้าไม่ fix) */

/* เจาะ 3 ชั้น (สเปก 2026-12-11-campaign-drilldown): แผงถอดแล้ว — กดแถว/ปุ่มท้ายแถว = ไปหน้าแคมเปญ */
describe("CampaignsTable — กดแถวไปหน้าแคมเปญ", () => {
  it("กดที่ไหนในแถวก็ส่ง key ของแคมเปญ · ไม่มี dialog", () => {
    const onOpen = vi.fn();
    show({ onOpen });
    const row = buildRows()[0];
    fireEvent.click(screen.getByRole("heading", { name: row.name }));
    expect(onOpen).toHaveBeenCalledWith(row.key);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("ปุ่มท้ายแถว (คีย์บอร์ด) ส่ง key ครั้งเดียว", () => {
    const onOpen = vi.fn();
    show({ onOpen });
    const row = buildRows()[0];
    fireEvent.click(screen.getByRole("button", { name: `ดูรายละเอียด ${row.name}` }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(row.key);
  });
});
