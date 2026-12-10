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
    renderDetail={(row) => <p>รายละเอียดของ {row.name}</p>} {...props}
  />,
);

/* 10 ธ.ค. 69: ChatGPT Ads นับเหตุการณ์ pixel (กด LINE) ไม่ใช่แชท — เลือกเฉพาะ ChatGPT ต้องไม่ขึ้นคำของ Meta
   · มุมมองรวมหลายช่องทางคง "แชท" (อาร์ตเคาะ) */
describe("CampaignsTable — ป้ายผลลัพธ์ตามช่องทาง", () => {
  const chatgpt = (id, label = "กด LINE") => card(id, 4, { campaign: "TD | Clicks", ad_platform: "ChatGPT Ads", brief: { channels: ["ChatGPT Ads"], publish_at: null }, result_label: label });
  const rowsOf = (list) => withSpendShare(campaignRows(list, RANGE, { brands: BRANDS, today: "2026-07-15" })).map((row) => ({ ...row, decision: campaignDecision(row, null) }));
  it("เฉพาะ ChatGPT Ads: หัวคอลัมน์ ยอดรวม และตัวเลือกเรียง ใช้ กด LINE", () => {
    const { container } = render(<CampaignsTable rows={rowsOf([chatgpt("g1")])} compareLabel="ช่วงก่อนหน้า" revenueLabel="ยอดรวม" renderDetail={() => null} />);
    const totals = container.querySelector(".cp-totals").textContent;
    expect(totals).toContain("กด LINE");
    expect(totals).toContain("ต้นทุนต่อกด LINE");
    expect(totals).not.toContain("แชท");
    expect(container.textContent).not.toContain("ต้นทุนต่อแชท");
  });
  it("มุมมองรวม Meta + ChatGPT: หัวคอลัมน์และยอดรวมคง แชท", () => {
    const { container } = render(<CampaignsTable rows={rowsOf([...cards, chatgpt("g1")])} compareLabel="ช่วงก่อนหน้า" revenueLabel="ยอดรวม" renderDetail={() => null} />);
    expect(container.querySelector(".cp-totals").textContent).toContain("ต้นทุนต่อแชท");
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

  /* รื้อ UI 9 ธ.ค. 69: แท็บกลุ่ม 8 อัน → แถบ "ค่าแอดไปอยู่ไหน" (ชุดกลุ่มเดียวกับหัวกลุ่มในตาราง) */
  const keys = (container) => [...container.querySelectorAll(".cp-money .cp-key")];
  it("แถบค่าแอด: เลขบนปุ่มกลุ่มตรงกับจำนวนแถวที่กดแล้วได้จริง ทุกกลุ่ม", () => {
    const { container } = show();
    expect(keys(container).length).toBeGreaterThan(0);
    for (const key of keys(container)) {
      const count = Number(key.querySelector("em").textContent);
      fireEvent.click(key);
      expect(key.getAttribute("aria-pressed")).toBe("true");
      expect(container.querySelectorAll(".cp-campaign").length).toBe(count);
    }
  });

  it("กดกลุ่มเดิมซ้ำ = กลับมาทั้งหมด · กดแท่งในแถบก็กรองได้เหมือนกัน", () => {
    const { container } = show();
    const [key] = keys(container);
    fireEvent.click(key);
    fireEvent.click(key);
    expect(key.getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelectorAll(".cp-campaign").length).toBe(2);
    const [bar] = container.querySelectorAll(".cp-split button");
    fireEvent.click(bar);
    expect(bar.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelectorAll(".cp-campaign").length).toBe(Number(key.querySelector("em").textContent));
  });

  it("แถบค่าแอดรวมค่าแอดทุกแถว · แชท · ต้นทุนต่อแชทเฉลี่ย", () => {
    const { container } = show();
    const totals = container.querySelector(".cp-totals").textContent;
    expect(totals).toContain("฿4,000.00");   // 1,000 + 1,000 + 2,000
    expect(totals).toContain("8");
    expect(totals).toContain("฿500.00");
  });

  it("เรียงตามสิ่งที่ต้องทำ (ค่าเริ่ม) = มีหัวกลุ่ม บอกจำนวนและค่าแอดของกลุ่ม", () => {
    const { container } = show();
    const heads = [...container.querySelectorAll(".cp-group-head")];
    expect(heads.length).toBeGreaterThan(0);
    for (const h of heads) expect(h.textContent).toMatch(/\d+ · ฿[\d,]+\.\d{2}/);
  });

  it("กดปุ่มขยายแล้วเปิดลิ้นชักรายละเอียด และปิดได้", () => {
    show();
    const expand = screen.getByRole("button", { name: /ดูรายละเอียด Always-on/ });
    expect(expand.getAttribute("aria-haspopup")).toBe("dialog");   // แผงเป็น dialog (ชุด B) ไม่ใช่กางในแถว
    fireEvent.click(expand);
    expect(screen.getByText("รายละเอียดของ Always-on — คนเคยทัก")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: /รายละเอียด Always-on/ })).toBeTruthy();
    // ชื่อ "ปิดรายละเอียด" ต้องมีปุ่มเดียว — พื้นหลังเป็นแค่พื้นที่กดของเมาส์ ไม่ควรถูกอ่านซ้ำ
    expect(screen.getAllByRole("button", { name: "ปิดรายละเอียด" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "ปิดรายละเอียด" }));
    expect(screen.queryByText("รายละเอียดของ Always-on — คนเคยทัก")).toBeNull();
  });

  /* รื้อ 26 ก.ย.: หัวแผงมีสถานะแคมเปญ + ‹ n/N › ไปแคมเปญถัดไปได้ไม่ต้องปิด (ภาษาเดียวกับหน้าต่างครีเอทีฟ) */
  it("หัวแผง: สถานะแคมเปญ · ‹ › ไปแคมเปญถัดไปโดยไม่ต้องปิด", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: /ดูรายละเอียด Always-on/ }));
    const drawer = screen.getByRole("dialog", { name: /รายละเอียด Always-on/ });
    expect(within(drawer).getByText("1 / 2")).toBeTruthy();
    expect(drawer.querySelector(".cv-pill")).toBeTruthy();                       // fixture มี status active จากงบแคมเปญ = รู้สถานะ
    fireEvent.click(within(drawer).getByRole("button", { name: "แคมเปญถัดไป" }));
    expect(screen.getByRole("dialog", { name: /รายละเอียด Prospecting/ })).toBeTruthy();
  });

  it("กดพื้นหลังก็ปิดลิ้นชักได้ (คนใช้เมาส์คาดหวังแบบนี้)", () => {
    const { container } = show();
    fireEvent.click(screen.getByRole("button", { name: /ดูรายละเอียด Always-on/ }));
    const backdrop = container.querySelector(".cp-drawer-backdrop");
    expect(backdrop).toBeTruthy();
    fireEvent.click(backdrop);
    expect(container.querySelector(".cp-drawer")).toBeNull();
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
  /* ทดสอบแบบใช้งานจริง 27 ก.ย.: ช่องว่างอ่านเหมือนข้อมูลหาย → เขียน "ปกติ" สีจาง (เหตุผลอยู่ใน title) */
  /* รื้อ UI 9 ธ.ค. 69: คอลัมน์ "ควรทำต่อ" ถอด — หัวกลุ่มบอกแล้ว เหตุผลอยู่ในแผง · ป้ายที่รวมใน "ปกติ" ยังขึ้นเป็นป้ายเล็กในแถว */
  it("ต้นทุนดี/ติดตาม อยู่กลุ่มปกติ · ต้นทุนดีมีป้ายเล็กในแถว ติดตามไม่มี", () => {
    const rows = bare().map((r, i) => (i === 0
      ? { ...r, decision: { tag: "good", label: "ต้นทุนดี", tone: "emerald", why: "CPL ถูกกว่าเฉลี่ย", next: "ดูยอดขาย", basis: "average" } }
      : { ...r, decision: { tag: "watch", label: "ติดตาม", tone: "zinc", why: "x", next: "y" } }));
    const { container } = show({ rows });
    const heads = [...container.querySelectorAll(".cp-group-head")];
    expect(heads).toHaveLength(1);
    expect(heads[0].textContent).toContain("ปกติ");
    expect(container.querySelector(".cp-decision")).toBeNull();
    expect(rowOf(container, "Always-on").querySelector(".cp-tag").textContent).toBe("ต้นทุนดี");
    expect(rowOf(container, "Prospecting").querySelector(".cp-tag")).toBeNull();
  });
  it("กลุ่มที่เป็น 0 ไม่ขึ้นในแถบค่าแอด และไม่มีการ์ด 'วันนี้ต้องดู' ซ้ำด้านบน", () => {
    const { container } = show({ rows: bare() });
    const keys = [...container.querySelectorAll(".cp-money .cp-key")];
    for (const key of keys) expect(Number(key.querySelector("em").textContent)).toBeGreaterThan(0);
    expect(container.querySelector(".cp-focus")).toBeNull();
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
  /* ตรวจการโหลด 10 ธ.ค. 69: แถบค่าแอดโผล่ทีหลังแล้วดันตารางลง ~300px (CLS 0.26) → ระหว่างโหลดจองที่ด้วยโครงเดียวกัน
     โครงต้องไม่มีตัวเลข/ปุ่ม (ไม่ให้เข้าใจว่าเป็นค่าจริง) และซ่อนจาก screen reader (สถานะ "กำลังโหลดแคมเปญ" บอกแล้ว) */
  it("กำลังโหลด = บอกว่ากำลังโหลด ไม่ขึ้นข้อความไม่มีข้อมูล · แถบค่าแอดเป็นโครงจองที่ ไม่มีตัวเลข", () => {
    const { container } = show({ rows: [], loading: true, scopeEmpty: true });
    expect(screen.getByRole("status").textContent).toContain("กำลังโหลดแคมเปญ");
    expect(container.textContent).not.toContain("ไม่มีข้อมูลแคมเปญ");
    const box = container.querySelector(".cp-money");
    expect(box).toBeTruthy();
    expect(box.getAttribute("aria-hidden")).toBe("true");
    expect(box.textContent).not.toMatch(/\d|฿/);
    expect(box.querySelector("button")).toBeNull();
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

/* ชุด B ข้อ 16–17 (ตรวจรอบละเอียด 26 ก.ย.): แผงแคมเปญเป็น dialog จริง · กดแถวเปิดได้ · ลิงก์ ?open= ใช้ได้ทุกครั้ง */
describe("แผงแคมเปญ — คีย์บอร์ดและลิงก์", () => {
  const open = () => { const btn = screen.getByRole("button", { name: /ดูรายละเอียด Always-on/ }); btn.focus(); fireEvent.click(btn); return btn; };
  it("เป็น dialog · focus เข้าแผง · Esc ปิด · ปิดแล้ว focus กลับปุ่มเดิม", () => {
    show();
    const trigger = open();
    const dialog = screen.getByRole("dialog", { name: /Always-on/ });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
  it("Tab วนอยู่ในแผง (ตัวสุดท้าย → ตัวแรก · Shift+Tab ตัวแรก → ตัวสุดท้าย)", () => {
    show();
    open();
    const dialog = screen.getByRole("dialog");
    const items = [...dialog.querySelectorAll("button:not([disabled]), a[href], input, [tabindex]:not([tabindex='-1'])")];
    items.at(-1).focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(items.at(-1));
  });
  it("กดที่ไหนในแถวก็เปิดแผงได้ (ไม่ต้องเล็งปุ่มลูกศรเล็กๆ ท้ายแถว)", () => {
    const { container } = show();
    fireEvent.click([...container.querySelectorAll(".cp-campaign-row")].find((r) => r.textContent.includes("Always-on")));
    expect(screen.getByRole("dialog", { name: /Always-on/ })).toBeTruthy();
  });
  it("ลิงก์ ?open= ที่เปลี่ยนภายหลัง (จากหน้าต่างครีเอทีฟ) เปิดแคมเปญใหม่ได้ทุกครั้ง", () => {
    const view = show({ initialOpenName: "Always-on — คนเคยทัก" });
    expect(screen.getByRole("dialog", { name: /Always-on/ })).toBeTruthy();
    view.rerender(<CampaignsTable rows={buildRows()} compareLabel="ช่วงก่อนหน้า" revenueLabel="ยอดรวม" renderDetail={(row) => <p>รายละเอียดของ {row.name}</p>} initialOpenName="Prospecting — กลุ่มใหม่" />);
    expect(screen.getByRole("dialog", { name: /Prospecting/ })).toBeTruthy();
  });
});

/* ชุด C (ข้อเล็ก): ชื่อที่ถูกตัดท้ายต้องชี้แล้วอ่านเต็มได้ */
it("ชื่อแคมเปญที่อาจถูกตัดมี title ให้อ่านเต็ม", () => {
  const { container } = show();
  const h3 = container.querySelector(".cp-campaign-name h3");
  expect(h3.getAttribute("title")).toBe(h3.textContent);
});

/* ทดสอบละเอียด 27 ก.ย.: ลิงก์ ?open= ไปแคมเปญเดิมเป็นครั้งที่สองเงียบ — จำชื่อที่เปิดแล้วไว้ และ open ค้างในลิงก์ (รีโหลดแล้วแผงเด้งเอง) */
it("ปิดแผงที่เปิดจากลิงก์ = ล้าง open ในลิงก์ · ลิงก์เดิมครั้งถัดไปเปิดได้อีก", () => {
  const cleared = [];
  const props = (name) => ({ rows: buildRows(), compareLabel: "ช่วงก่อนหน้า", revenueLabel: "ยอดรวม", renderDetail: (row) => <p>รายละเอียดของ {row.name}</p>, initialOpenName: name, onOpenHandled: () => cleared.push(true) });
  const view = render(<CampaignsTable {...props("Always-on — คนเคยทัก")} />);
  fireEvent.click(screen.getByRole("button", { name: "ปิดรายละเอียด" }));
  expect(cleared).toHaveLength(1);
  view.rerender(<CampaignsTable {...props("")} />);
  view.rerender(<CampaignsTable {...props("Always-on — คนเคยทัก")} />);
  expect(screen.getByRole("dialog", { name: /Always-on/ })).toBeTruthy();
});

/* รื้อ UI 9 ธ.ค. 69 (อาร์ต: "ไม่เอาคำเยอะๆ"): สัดส่วนค่าแอดย้ายไปอยู่ในแผง ไม่ขึ้นซ้ำทุกแถว */
it("แถวไม่มีข้อความสัดส่วนค่าแอดซ้ำ · ส่วนต่างเทียบช่วงก่อนเป็นตัวเลขสั้น", () => {
  const { container } = show();
  expect(container.querySelector(".cp-list").textContent).not.toContain("ของค่าแอดทั้งหมด");
});

/* รื้อ UI 9 ธ.ค. 69: ล็อก scroll แบบ body fixed ทำให้ sidebar (sticky) เลื่อนขึ้นตามระยะที่เลื่อนไว้ หลังพื้นหลังมืด
   จอเมาส์ล็อก html อย่างเดียว · ท่า body hidden+fixed เก็บไว้เฉพาะจอสัมผัส (iOS เลื่อนทะลุถ้าไม่ fix) */
it("เปิดแผงบนจอเมาส์ = ล็อกด้วย overflow ไม่ตั้ง body fixed · ปิดแล้วคืนค่า", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: /ดูรายละเอียด Always-on/ }));
  expect(document.documentElement.style.overflow).toBe("hidden");
  expect(document.body.style.position).toBe("");
  expect(document.body.style.overflow).toBe("");   // body hidden = body กลายเป็นกล่อง scroll เอง sidebar sticky ยึดกับมันแล้วหลุดขึ้นบน
  fireEvent.click(screen.getByRole("button", { name: "ปิดรายละเอียด" }));
  expect(document.documentElement.style.overflow).toBe("");
});
