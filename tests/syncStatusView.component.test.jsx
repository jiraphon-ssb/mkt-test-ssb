// @vitest-environment jsdom
/* หน้า Sync ทั้งหน้า — บั๊กบน production 17 ก.ย.: ระหว่างรอ API หน้าเดิมขึ้น "ยังไม่เคยดึง / ยังไม่ได้เชื่อม Meta" ทั้งที่ดึงสำเร็จแล้ว
   หน้าใหม่ต้อง: ระหว่างโหลดบอกว่ากำลังตรวจ · ส่วนไหนมาแล้วขึ้นก่อน · โหลดเสร็จแล้วสรุปถูก */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const pending = {};
const factArgs = [];
/* ผลของ sales-sync รอบเดียวกันมีทั้งยอดขายและเป้า (ระบบขายพี่ทัช + ระบบ TMK) */
let snapshotResult = { accounts: 8 };
let salesSyncResult = { written: 42, jk: { written: 14, error: null }, goals: { written: 3, error: null }, jkGoals: { written: 2, error: null } };
/* ประตูหน่วงยอดขาย — ใช้จำลองช่วง "กำลังดึงอยู่" (29 ก.ย. กันเปลี่ยนหน้าระหว่างดึง) */
const gates = { sales: null, snapshotCalls: 0 };
const deferred = (key) => new Promise((resolve, reject) => { pending[key] = { resolve, reject }; });
vi.mock("../src/foundation/data/apiClient.js", () => ({ apiClient: { ads: {
  recentSyncs: () => deferred("syncRuns"), connections: () => deferred("connections"), reconciliations: () => deferred("recons"),
  syncCoverage: () => deferred("coverage"), cronTicks: () => deferred("ticks"), pipelineRuns: () => deferred("pipes"),
  businessFacts: (args) => { factArgs.push(args); return deferred("facts"); }, salesGoals: () => deferred("goals"),
  goalOverrides: () => deferred("goalOverrides"), oauthStatus: () => deferred("oauth"),
  accountSnapshots: () => deferred("snapshots"),
  importBatches: () => deferred("importBatches"),
  snapshotAccounts: async () => { gates.snapshotCalls += 1; return snapshotResult; },
  salesSync: async () => { if (gates.sales) await gates.sales.promise; return salesSyncResult; },
  // ChatGPT Ads: จดว่าดึงบัญชีไหน และดึง Creative ของบัญชีไหน (Creative ต้องเป็นของ Meta เท่านั้น)
  sync: async (id) => { syncLog.facts.push(id); return { rowsWritten: 1, settings: id === "c1" ? syncLog.settings : null }; },
  syncCreatives: async (id) => { syncLog.creatives.push(id); return { saved: 0, nextCursor: null }; },
} } }));
const syncLog = { facts: [], creatives: [] };
const auth = { demo: false, user: { role: "team_lead" } };
vi.mock("../src/foundation/auth/AuthContext.jsx", () => ({ useAuth: () => auth }));
vi.mock("../src/modules/marketing/ads/useAdsData.js", () => ({ loadPilotFacts: () => Promise.resolve() }));
const brands = [{ id: "b_td", name: "TEAMDEE" }, { id: "b_jt", name: "JUNTAKARN" }];
const toastRef = { fn: () => {} };
vi.mock("../src/modules/marketing/useMkt.jsx", () => ({ useApp: () => ({ toast: (...a) => toastRef.fn(...a), data: { brands, settings: { ads_control: {
  sources: { meta: { syncEveryHours: 6 } },
  // ค่าเก่าใน settings: บอกว่าดึงล่าสุดเมื่อวาน (ข้อมูลขาด) — ห้ามเอามาสรุประหว่างโหลด
  mappings: { meta: { b_td: { enabled: true, accountId: "act_1", connectionId: "c1", oauthStatus: "connected", lastSuccessAt: "2026-09-16T08:07:00Z" } }, ...extraMappings },
} } } }) }));
/* เทส ChatGPT Ads ใส่ mapping ของ openai ที่นี่ (ล้างทุกเทส) — เทสอื่นไม่มีแถว openai ตามเดิม */
const extraMappings = {};
const { SyncStatusView } = await import("../src/modules/marketing/ads/SyncStatusView.jsx");

beforeEach(() => { auth.user = { role: "team_lead" }; factArgs.length = 0; for (const key of Object.keys(pending)) delete pending[key]; vi.useFakeTimers({ now: new Date("2026-09-17T03:00:00Z"), toFake: ["Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); toastRef.fn = () => {}; for (const key of Object.keys(extraMappings)) delete extraMappings[key]; });
const show = () => render(<MemoryRouter initialEntries={["/mkt/ads/sync"]}><SyncStatusView /></MemoryRouter>);
const settle = async (key, value) => { await act(async () => { pending[key].resolve(value); }); };
// เป้าของหน้านี้ = เป้าจากระบบขาย + ค่าที่คนแก้เอง (merge) → เทสต้องปล่อยทั้งสองก้อน
const settleGoals = async (goals = [], overrides = []) => { await settle("goals", goals); await settle("goalOverrides", overrides); };

describe("SyncStatusView — ระหว่างโหลด", () => {
  it("ไม่สรุปว่ายังไม่เคยดึง / ยังไม่ได้เชื่อม / ข้อมูลขาด · บอกว่ากำลังตรวจ", () => {
    show();
    expect(screen.getByRole("status").textContent).toContain("กำลังตรวจข้อมูล…");
    // คำรองตายตัวของการ์ดนำเข้าไฟล์ ("สำหรับบัญชีที่ยังไม่ได้เชื่อม API", 10 ธ.ค. 69) ไม่ใช่ผลสรุปสถานะ — ไม่นับเฉพาะบรรทัดนั้น (ส่วนอื่นของการ์ดยังถูกตรวจ)
    expect(screen.queryAllByText(/ยังไม่เคยดึง|ยังไม่ได้เชื่อม|ข้อมูลขาด/).filter((el) => !el.closest(".sy-card-sub"))).toEqual([]);
    expect(screen.getAllByText("กำลังตรวจ…").length).toBeGreaterThanOrEqual(3);
  });

  it("ส่วนที่มาแล้วขึ้นก่อน: ยอดขายมาก่อน Meta ก็ขึ้นสถานะยอดขายได้เลย", async () => {
    show();
    await settle("pipes", [{ id: "s1", pipeline: "sales", status: "success", trigger_kind: "cron", started_at: "2026-09-17T02:07:00Z" }]);
    await settle("facts", [{ brand_id: "b_td", fact_date: "2026-09-01", inquiry_filled: true }]);
    const sales = screen.getByText("ยอดขาย TD · JD · TA").closest('[role="row"]');
    expect(within(sales).getByText("ปกติ")).toBeTruthy();
    expect(within(sales).getByText("53 นาทีก่อน")).toBeTruthy();
    const meta = screen.getByText("ค่าแอด Meta").closest('[role="row"]');
    expect(within(meta).getByText("กำลังตรวจ…")).toBeTruthy();
  });
});

describe("SyncStatusView — โหลดเสร็จ", () => {
  it("ทุกอย่างปกติ + token ไม่รู้วันหมดอายุ = ใช้ได้แต่ควรดู 1 เรื่อง · JUNTAKARN รอเชื่อม · แท็บสลับได้", async () => {
    show();
    await settle("connections", [{ id: "c1", provider: "meta", brand_id: "b_td", external_account_id: "act_1", status: "connected", last_success_at: "2026-09-16T22:07:00Z", timezone: "Asia/Bangkok", config: { backfillDays: 3 } }]);
    // ประวัติดึงครอบคลุมช่วงวัน (ว่าง = ระบบถือว่าวันที่ขาดจริง ซึ่งถูกต้อง)
    await settle("coverage", [{ connection_id: "c1", mode: "incremental", status: "success", range_from: "2026-06-01", range_to: "2026-09-17", started_at: "2026-09-16T22:07:00Z" }]);
    await settle("recons", []);
    await settle("syncRuns", []);
    await settle("ticks", [{ id: "t1", started_at: "2026-09-17T02:07:00Z", finished_at: "2026-09-17T02:07:02Z", status: "success", source: "pg_cron" }]);
    await settle("pipes", [{ id: "s1", pipeline: "sales", status: "success", trigger_kind: "cron", started_at: "2026-09-17T02:07:00Z" }]);
    await settle("facts", []);
    await settleGoals([{ brand_id: "b_td", month: "2026-09-01", goal_source: "sale_goal", version: 2, sales_target: 1, ad_budget: 1, cpl: 1, roas: 1, pct_ads_new: 1, cac: 1, cpi: 1, inquiry_target: 1, leads_target: 1, deposits_target: 1, orders_target: 1 }]);
    await settle("oauth", { authorizations: [{ id: "a1", status: "connected", expires_at: null, provider_user_name: "อาร์ต" }] }); await settle("snapshots", [{ external_account_id: "1", account_name: "JD1", account_status: 1, fetched_at: "2026-09-17T02:40:00Z" }]); await settle("importBatches", []);

    expect(screen.getByRole("status").textContent).toContain("ข้อมูลใช้ได้ · มี");
    const issues = screen.getByRole("list", { name: "เรื่องที่ควรดู" });
    expect(within(issues).getByText("token Meta ไม่รู้วันหมดอายุ")).toBeTruthy();
    expect(screen.getByText("ยอดขาย JUNTAKARN").closest('[role="row"]').textContent).toContain("รอเชื่อมแหล่งข้อมูล");

    // แท็บบอกว่าเรื่องที่ควรดูอยู่แท็บไหน (token → สิทธิ์และคีย์) · แท็บที่ไม่มีเรื่องไม่มีป้าย
    const access = screen.getByRole("tab", { name: /สิทธิ์และคีย์/ });
    expect(access.querySelector(".sy-tab-badge.warn")?.textContent).toBe("1");
    expect(access.getAttribute("aria-label") ?? access.textContent).toMatch(/ควรดู 1 เรื่อง/);
    expect(screen.getByRole("tab", { name: "ประวัติ" }).querySelector(".sy-tab-badge")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "ประวัติ" }));
    expect(screen.getByRole("tab", { name: "ประวัติ" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("ดึงยอดขาย")).toBeTruthy();
  });

  it("แถวค่าแอดจากไฟล์ = เลื่อนไปการ์ดนำเข้า (ไม่ใช่สลับแท็บที่ไม่มีอยู่)", async () => {
    const scrolled = [];
    Element.prototype.scrollIntoView = function () { scrolled.push(this); };
    show();
    await settle("connections", [{ id: "g1", provider: "google", brand_id: "b_td", external_account_id: "123", status: "connected", config: { source: "file" } }]);
    await settle("importBatches", []);
    fireEvent.click(screen.getByRole("button", { name: "ดูรายละเอียด ค่าแอดที่นำเข้าจากไฟล์" }));
    expect(scrolled.some((el) => el.getAttribute("aria-labelledby") === "sy-import-title")).toBe(true);
  });

  it("โหลดส่วนไหนไม่สำเร็จ = บอกที่แถวนั้น ไม่ทำเหมือนไม่มีข้อมูล", async () => {
    show();
    await act(async () => { pending.pipes.reject(new Error("boom")); });
    await settle("facts", []);
    const sales = screen.getByText("ยอดขาย TD · JD · TA").closest('[role="row"]');
    expect(within(sales).getByText("โหลดสถานะไม่สำเร็จ")).toBeTruthy();
    expect(within(sales).queryByText("ยังไม่เคยดึง")).toBeNull();
  });
});

/* ปุ่มเดิมสองปุ่มชื่อคล้ายกัน ("ดึงข้อมูลตอนนี้" = ค่าแอด vs "ดึงยอดขายตอนนี้" ในเมนู) ใช้งานยาก
   ของใหม่: ปุ่มหลักเดียวทำครบ · งานที่เหลืออยู่ในเมนูที่จัดกลุ่มและบอกว่าแต่ละอันทำอะไร */
describe("SyncStatusView — แถบปุ่มสั่งงาน", () => {
  it("ปุ่มหลักเดียว 'ดึงข้อมูลทั้งหมด' ไม่มีปุ่มชื่อคล้ายกันซ้อน", () => {
    show();
    expect(screen.getByRole("button", { name: /ดึงข้อมูลทั้งหมด/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^ดึงข้อมูลตอนนี้$/ })).toBeNull();
  });
  it("เมนูงานอื่นจัดกลุ่ม 3 กลุ่ม · ทุกงานมีคำอธิบายใต้ชื่อ", () => {
    show();
    const menu = screen.getByRole("menu");
    expect([...menu.querySelectorAll(".sy-menu-group")].map((node) => node.textContent)).toEqual(["ดึงแหล่งเดียว", "ระบบขาย", "Meta"]);
    const items = within(menu).getAllByRole("menuitem");
    expect(items).toHaveLength(7);
    for (const item of items) expect(item.querySelector("small")?.textContent?.length).toBeGreaterThan(8);
    expect(within(menu).getByText("ดึงค่าแอด Meta เท่านั้น")).toBeTruthy();
    expect(within(menu).getByText("ดึงยอดขายเท่านั้น")).toBeTruthy();
  });
});

describe("SyncStatusView — สมาชิกที่ไม่ใช่หัวหน้าทีม", () => {
  it("ยังโหลดสถานะบัญชีจริงจากฐาน (อ่านได้ทุกคน) · ไม่เห็นปุ่มสั่งงาน", async () => {
    auth.user = { role: "member" };
    show();
    expect(pending.connections).toBeTruthy();
    expect(pending.coverage).toBeTruthy();
    expect(screen.queryByRole("button", { name: /ดึงข้อมูลทั้งหมด/ })).toBeNull();
    expect(screen.queryByText("งานอื่น")).toBeNull();
  });

  /* บั๊กที่เทสเดิมมองไม่เห็นเพราะ mock ทั้งก้อน: businessFacts ของจริงกรอง source='crm' ไว้
     ถ้าหน้านี้ไม่ขอ 'tmk' มาด้วย แถว JK จะบอก "รอเชื่อมแหล่งข้อมูล" ตลอดไปแม้ข้อมูลเข้าฐานแล้ว */
  it("ขอยอดขายทั้ง crm และ tmk (ไม่งั้นแถว JUNTAKARN ไม่เห็นข้อมูลของตัวเอง)", () => {
    show();
    expect(factArgs.length).toBeGreaterThan(0);
    expect(factArgs[0]?.sources).toEqual(["crm", "tmk"]);
  });

  it("เฟส JK ของรอบล่าสุดล้ม = แถว JUNTAKARN ขึ้นดึงไม่สำเร็จพร้อมเหตุผลไทย", async () => {
    show();
    await settle("pipes", [{ id: "s1", pipeline: "sales", status: "partial", trigger_kind: "cron", started_at: "2026-09-17T02:07:00Z", summary: { jk: { error: "JK_NO_PERMISSION" } } }]);
    await settle("facts", []);
    const jk = screen.getByText("ยอดขาย JUNTAKARN").closest('[role="row"]');
    expect(within(jk).getByText("ดึงไม่สำเร็จ")).toBeTruthy();
    expect(within(jk).getByText(/service role key/)).toBeTruthy();
  });

  /* แถวนี้เคยอ่านคนละภาษากับอีก 3 แถว: "สดแค่ไหน" โชว์วันที่ของข้อมูล (ไม่ใช่เวลารอบดึง)
     และ "ครบแค่ไหน" โชว์คำนิยามแทนความครบ → เทียบข้ามแถวไม่ได้ */
  it("แถวยอดขาย JUNTAKARN: อ่านคอลัมน์เดียวกับแถวอื่นได้ · นิยามที่ต่างย้ายไปใต้ชื่อแหล่ง", async () => {
    show();
    await settle("pipes", [{ id: "s1", pipeline: "sales", status: "success", trigger_kind: "cron", started_at: "2026-09-17T02:07:00Z" }]);
    await settle("facts", [{ brand_id: "b_jt", fact_date: "2026-09-17", source: "tmk", inquiry_filled: true, orders: 2 }]);
    const jk = screen.getByText("ยอดขาย JUNTAKARN").closest('[role="row"]');
    expect(within(jk).getByText("ปกติ")).toBeTruthy();
    expect(within(jk).getByText("53 นาทีก่อน")).toBeTruthy();
    /* ข้อความคั่น " · " ถูกห่อเป็นท่อน (ui/Phrases.jsx) → เทียบทั้งก้อนของ <small> แทน getByText ที่อ่านแค่ text node ตรงๆ */
    expect(within(jk).getByText((_, el) => el?.tagName === "SMALL" && el.textContent.replace(/\u00a0/g, " ") === "ดึงวันละครั้ง · พร้อมยอดขาย")).toBeTruthy();
    expect(within(jk).getByText(/ข้อมูลถึง 17 ก\.ย\./)).toBeTruthy();
    expect(within(jk).getByText("คนทักทีมกรอก 1/1 วัน")).toBeTruthy();
    expect(within(jk).getByText("ระบบ TMK · Facebook + LINE").title).toContain("นับเฉพาะออเดอร์ช่องทาง Facebook + LINE");
    expect(within(jk).getByRole("button", { name: /ดูรายละเอียด/ })).toBeTruthy();
  });
});

/* ค่าที่แก้ในหน้าตั้งค่าเป้าต้องชนะถึงหน้าจอจริง ไม่ใช่ชนะแค่ในฟังก์ชัน merge
   (ถ้าลืมต่อ merge เข้าหน้านี้ ตารางเป้าจะบอกว่า "ยังไม่ตั้ง" ทั้งที่ตั้งไว้แล้ว) */
describe("SyncStatusView — เป้าที่ตั้งเองชนะเป้าจากระบบขาย", () => {
  const openSales = async () => { await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /ยอดขาย/ })); }); };

  it("แก้งบแอดในตั้งค่า = ตารางเป้าใช้ค่าที่แก้ และบอกที่มาว่าตั้งค่าเอง", async () => {
    show();
    await settle("pipes", []);
    await settle("facts", []);
    await settleGoals(
      [{ brand_id: "b_td", month: "2026-09-01", goal_source: "sale_goal", version: 2, sales_target: 3500000, ad_budget: 210000 }],
      [{ brand_id: "b_td", month: "2026-09-01", ad_budget: 250000, updated_at: "2026-09-18T10:00:00Z" }],
    );
    await openSales();
    // ตารางเป้าอยู่ในบล็อก sy-goal-block — แถวชื่อแบรนด์มีทั้งในตารางเป้าและตารางความครบ
    const row = within(document.querySelector(".sy-goal-block")).getByRole("row", { name: /TEAMDEE/ });
    expect(within(row).getByText("฿250,000")).toBeTruthy();      // ค่าที่แก้
    expect(within(row).queryByText("฿210,000")).toBeNull();      // ค่าจากระบบขายไม่ถูกใช้
    expect(within(row).getByText("฿3,500,000")).toBeTruthy();    // ช่องที่ไม่ได้แก้ยังมาจากระบบขาย
    expect(within(row).getByText(/ตั้งค่าเอง 1 ช่อง/)).toBeTruthy();
    expect(within(row).getByText(/หน้าเป้าหมาย v2/)).toBeTruthy();   // ช่องที่เหลือยังมาจากระบบขาย
  });

  it("เป้าของ JUNTAKARN ที่มาจากระบบ TMK บอกที่มาถูก (ไม่ใช่ 'ยังไม่ตั้งเป้า')", async () => {
    show();
    await settle("pipes", []);
    await settle("facts", []);
    await settleGoals([{ brand_id: "b_jt", month: "2026-09-01", goal_source: "tmk_month", version: 0, sales_target: 900000, ad_budget: 150000, roas: 6 }], []);
    await openSales();
    const row = within(document.querySelector(".sy-goal-block")).getByRole("row", { name: /JUNTAKARN/ });
    expect(within(row).getByText("ระบบ TMK")).toBeTruthy();
    expect(within(row).getByText("฿900,000")).toBeTruthy();
  });
});

/* กด "ดึงข้อมูลทั้งหมด" แล้วต้องเห็นว่าเป้าถูกดึงด้วย — ไม่ใช่เดาเอาเองว่ารวมอยู่ในขั้นยอดขาย */
describe("SyncStatusView — ไทม์ไลน์มีขั้นเป้า", () => {
  const settleAll = async () => {
    await settle("syncRuns", []); await settle("connections", []); await settle("recons", []);
    await settle("coverage", []); await settle("ticks", []); await settle("pipes", []);
    await settle("facts", []); await settleGoals([], []); await settle("oauth", { authorizations: [] }); await settle("importBatches", []);
  };

  it("ดึงยอดขายอย่างเดียว = 2 ขั้น (ยอดขาย · เป้า) พร้อมผลของแต่ละขั้น", async () => {
    salesSyncResult = { written: 42, jk: { written: 14, error: null }, goals: { written: 3, error: null }, jkGoals: { written: 2, error: null } };
    show();
    await settleAll();
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: /ดึงยอดขายเท่านั้น/ })); });
    const steps = screen.getAllByRole("listitem").filter((node) => node.className.includes("ok") || node.className.includes("bad"));
    const timeline = screen.getByLabelText("ความคืบหน้าการดึงข้อมูล");
    expect(within(timeline).getByText(/ยอดขาย 42 วัน×แบรนด์ · JUNTAKARN 14 วัน/)).toBeTruthy();
    expect(within(timeline).getByText(/ระบบขาย 3 แถว · ระบบ TMK 2 เดือน/)).toBeTruthy();
    expect(within(timeline).getByText("เป้าเดือนนี้")).toBeTruthy();
    expect(steps.length).toBeGreaterThanOrEqual(2);
  });

  it("เป้าล้มแต่ยอดเข้า = ขั้นยอดเสร็จ ขั้นเป้าไม่สำเร็จพร้อมเหตุผลไทย", async () => {
    salesSyncResult = { written: 42, jk: { written: 14, error: null }, goals: { written: 0, error: null }, jkGoals: { written: 0, error: "JK_GOAL_NO_PERMISSION" } };
    show();
    await settleAll();
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: /ดึงยอดขายเท่านั้น/ })); });
    const timeline = screen.getByLabelText("ความคืบหน้าการดึงข้อมูล");
    expect(within(timeline).getByText(/ไม่สำเร็จ · .*service role key/)).toBeTruthy();
    expect(within(timeline).getByRole("status").textContent).toContain("เป้าเดือนนี้");
  });
});

/* ขั้น "เป้า" ต้องไม่โกหก 2 แบบที่รีวิวจับได้
   ก) ยังไม่ได้ตั้งคีย์ JK = ยังไม่เคยยิงไปหา TMK เลย ห้ามขึ้นเขียวว่า "เดือนนี้ไม่มีใครตั้งเป้า"
   ข) รอบยอดขายล้ม = อ่านผลของขั้นเป้าไม่ได้ ห้ามบอกว่า "ไม่ได้ดึงเป้า" (เฟสเป้ารันไปก่อนแล้ว) */
describe("SyncStatusView — ขั้นเป้าไม่โกหก", () => {
  const settleAll = async () => {
    await settle("syncRuns", []); await settle("connections", []); await settle("recons", []);
    await settle("coverage", []); await settle("ticks", []); await settle("pipes", []);
    await settle("facts", []); await settleGoals([], []); await settle("oauth", { authorizations: [] }); await settle("importBatches", []);
  };
  const pullSales = async () => { await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: /ดึงยอดขายเท่านั้น/ })); }); };

  it("HTTP 200 ที่ข้ามการดึงยอดขายต้องแจ้งปัญหาแทนการแสดงว่าสำเร็จ", async () => {
    salesSyncResult = { skipped: "SALES_API_NOT_CONFIGURED" };
    show();
    await settleAll();
    await pullSales();
    const timeline = screen.getByLabelText("ความคืบหน้าการดึงข้อมูล");
    expect(within(timeline).getByText(/ไม่สำเร็จ · .*SALES_API_URL/)).toBeTruthy();
    expect(timeline.textContent).not.toContain("ยอดขาย 0 วัน");
  });

  it("ยังไม่ได้ตั้งคีย์ระบบ TMK = บอกว่าข้ามไป ไม่ใช่ว่าไม่มีใครตั้งเป้า", async () => {
    salesSyncResult = { written: 42, jk: { written: 0, error: null }, goals: { written: 3, error: null }, jkGoals: { written: 0, error: null, skipped: "JK_NOT_CONFIGURED" } };
    show();
    await settleAll();
    await pullSales();
    const timeline = screen.getByLabelText("ความคืบหน้าการดึงข้อมูล");
    expect(within(timeline).getByText(/ระบบ TMK ยังไม่ได้ตั้งคีย์ — ข้ามไป/)).toBeTruthy();
    expect(within(timeline).queryByText(/ยังไม่มีใครตั้งเป้าในระบบต้นทาง/)).toBeNull();
  });

  it("รอบยอดขายล้ม = ขั้นเป้าบอกว่าไม่ทราบผล ไม่ใช่บอกว่าไม่ได้ดึง", async () => {
    const boom = new Error("SALES_READ_FAILED");
    const { apiClient } = await import("../src/foundation/data/apiClient.js");
    const original = apiClient.ads.salesSync;
    apiClient.ads.salesSync = async () => { throw boom; };
    try {
      show();
      await settleAll();
      await pullSales();
      const timeline = screen.getByLabelText("ความคืบหน้าการดึงข้อมูล");
      expect(within(timeline).getByText(/ไม่ทราบผลของขั้นเป้า/)).toBeTruthy();
      expect(within(timeline).queryByText(/ไม่ได้ดึงเป้า/)).toBeNull();
    } finally { apiClient.ads.salesSync = original; }
  });
});


/* แถว Snapshot บัญชีแอด (หน้า บิล & กระทบยอด · 22 ก.ย.) — RLS เฉพาะ team_lead */
describe("แถว Snapshot บัญชีแอด", () => {
  it("team_lead: โหลดเสร็จเห็นจำนวนบัญชี · สถานะผิดปกติดันเป็นเตือน", async () => {
    show();
    expect(screen.getByText("ยอดค้างบัญชีแอด")).toBeTruthy();
    await settle("snapshots", [
      { external_account_id: "1", account_name: "JD1", account_status: 1, fetched_at: "2026-09-17T02:40:00Z" },
      { external_account_id: "2", account_name: "Finix2", account_status: 2, fetched_at: "2026-09-17T02:40:00Z" },
    ]);
    const row = screen.getByText("ยอดค้างบัญชีแอด").closest(".sy-src");
    expect(within(row).getByText("2 บัญชีที่เข้าถึงได้")).toBeTruthy();
    expect(within(row).getByText("บัญชีสถานะผิดปกติ 1")).toBeTruthy();
  });
  it("ไม่ใช่ team_lead: บอกตรงๆ ว่าเฉพาะหัวหน้าทีม ไม่ยิง API", () => {
    auth.user = { role: "staff" };
    show();
    const row = screen.getByText("ยอดค้างบัญชีแอด").closest(".sy-src");
    expect(within(row).getByText("เฉพาะหัวหน้าทีม")).toBeTruthy();
    expect(pending.snapshots).toBeUndefined();
  });
});


/* ปุ่ม "ดึง Snapshot บัญชีแอด" ในเมนูงานอื่น (อาร์ตขอ 22 ก.ย.: ไม่อยากรอรอบ cron) */
describe("งานอื่น · ดึง Snapshot บัญชีแอด", () => {
  it("กดแล้วเรียก snapshotAccounts · แจ้งจำนวนบัญชี · โหลดสถานะใหม่", async () => {
    const toastSpy = [];
    toastRef.fn = (msg, kind) => toastSpy.push([msg, kind]);
    show();
    await settle("snapshots", []);
    fireEvent.click(screen.getByText("งานอื่น"));
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: /ดึงยอดค้างบัญชีแอด/ })); });
    expect(toastSpy.some(([msg]) => msg.includes("8"))).toBe(true);
  });
  /* 29 ก.ย.: ปุ่มเดียวกันดึงรายการตัดบัตรจาก Meta ด้วย — แจ้งจำนวนรายการ · ดึงไม่ได้ = บอกตรงๆ ไม่เงียบ */
  it("แจ้งจำนวนรายการตัดบัตรที่ดึงได้ · บันทึกไม่สำเร็จ = บอกว่ารายการตัดบัตรยังไม่เข้า", async () => {
    const toastSpy = [];
    toastRef.fn = (msg, kind) => toastSpy.push([msg, kind]);
    snapshotResult = { accounts: 8, charges: { rows: 12, failedAccounts: 0, stored: true } };
    show();
    await settle("snapshots", []);
    fireEvent.click(screen.getByText("งานอื่น"));
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: /ดึงยอดค้างบัญชีแอด/ })); });
    expect(toastSpy.at(-1)).toEqual(["เก็บยอดค้างบัญชีแอดแล้ว 8 บัญชี · รายการตัดบัตร 12 รายการ", "ok"]);
    cleanup();
    snapshotResult = { accounts: 8, charges: { rows: 12, failedAccounts: 0, stored: false } };
    show();
    await settle("snapshots", []);
    fireEvent.click(screen.getByText("งานอื่น"));
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: /ดึงยอดค้างบัญชีแอด/ })); });
    expect(toastSpy.at(-1)).toEqual(["เก็บยอดค้างบัญชีแอดแล้ว 8 บัญชี · แต่รายการตัดบัตรบันทึกไม่สำเร็จ", "bad"]);
    snapshotResult = { accounts: 8 };
  });
});

/* ทดสอบละเอียดรอบ 2 (27 ก.ย.) — จำลองโหลดพังบนหน้าจริง: หัวหน้าขึ้น "ข้อมูลล่าสุด 13:38 (6 วันก่อน)" จากค่าเก่าใน settings
   และ JUNTAKARN ขึ้น "รอเชื่อมแหล่งข้อมูล · ยังไม่เคยดึง" ทั้งที่เชื่อมอยู่ — โหลดไม่ได้ ≠ ไม่มี */
describe("SyncStatusView — โหลดพังทั้งหน้า", () => {
  it("ไม่เอาเวลาเก่าใน settings มาบอกว่าข้อมูลล่าสุดเมื่อไร · JUNTAKARN บอกว่าโหลดไม่สำเร็จ", async () => {
    show();
    for (const key of ["connections", "recons", "coverage", "pipes", "facts"]) await act(async () => { pending[key].reject(new Error("boom")); });
    const heads = screen.getAllByText(/^ข้อมูลล่าสุด/).map((el) => el.textContent);
    expect(heads.some((t) => /ข้อมูลล่าสุด —/.test(t))).toBe(true);
    expect(document.body.textContent).not.toMatch(/ข้อมูลล่าสุด \d/);
    const jk = screen.getByText("ยอดขาย JUNTAKARN").closest('[role="row"]');
    expect(within(jk).getByText("โหลดสถานะไม่สำเร็จ")).toBeTruthy();
    expect(jk.textContent).not.toMatch(/รอเชื่อมแหล่งข้อมูล|ยังไม่เคยดึง/);
  });
});


/* 29 ก.ย. — อาร์ต: "กดดึงทั้งหมดต้องมาทั้งหมด (เท่ารอบ 9 โมง)" + "ระหว่างดึงห้ามเปลี่ยนหน้า / ต้องมีเตือน" */
describe("SyncStatusView — ดึงข้อมูลทั้งหมด = ชุดเดียวกับรอบ 09:00 + กันเปลี่ยนหน้าระหว่างดึง", () => {
  const settleAll = async () => {
    await settle("syncRuns", []); await settle("connections", []); await settle("recons", []);
    await settle("coverage", []); await settle("ticks", []); await settle("pipes", []);
    await settle("facts", []); await settleGoals([], []); await settle("oauth", { authorizations: [] }); await settle("importBatches", []);
    await settle("snapshots", []);
  };
  beforeEach(() => { gates.snapshotCalls = 0; });   // เทสกลุ่มอื่นก็กดดึงยอดค้าง — นับใหม่ทุกข้อ
  afterEach(() => { gates.sales = null; snapshotResult = { accounts: 8 }; });
  /* ขั้นค่าแอดของรอบที่กดโหลดบัญชี + ช่วงที่เคยดึงใหม่ (ไม่มีช่วงให้ดึง = ผ่านไปขั้นถัดไป) */
  const runLoads = async () => { await settle("connections", []); await settle("coverage", []); };

  it("มีขั้น 'ยอดค้าง + รายการตัดบัตร' (หน้าบิล) · เรียกดึงยอดค้างจริง · บอกจำนวนบัญชีและรายการ", async () => {
    snapshotResult = { accounts: 8, charges: { rows: 12, failedAccounts: 0, stored: true } };
    show();
    await settleAll();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /ดึงข้อมูลทั้งหมด/ })); });
    await runLoads();
    const timeline = screen.getByLabelText("ความคืบหน้าการดึงข้อมูล");
    expect(within(timeline).getByText("ยอดค้าง + รายการตัดบัตร")).toBeTruthy();
    expect(within(timeline).getByText(/8 บัญชี · รายการตัดบัตร 12 รายการ/)).toBeTruthy();
    expect(gates.snapshotCalls).toBe(1);
  });
  it("ระหว่างดึง: แถบเตือนห้ามเปลี่ยนหน้า + รีเฟรช/ปิดแท็บต้องถาม · ดึงเสร็จ = หายทั้งคู่", async () => {
    let open; gates.sales = { promise: new Promise((resolve) => { open = resolve; }) };
    show();
    await settleAll();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /ดึงข้อมูลทั้งหมด/ })); });
    expect(screen.getByText(/อย่าเปลี่ยนหน้า รีเฟรช หรือปิดหน้านี้จนกว่าจะเสร็จ/)).toBeTruthy();
    await runLoads();
    const during = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(during);
    expect(during.defaultPrevented).toBe(true);
    await act(async () => { open(); });
    expect(screen.queryByText(/อย่าเปลี่ยนหน้า รีเฟรช หรือปิดหน้านี้จนกว่าจะเสร็จ/)).toBeNull();
    const after = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});

/* รื้อ 9 ธ.ค. 69 (อาร์ต "ระบบนี้ต่อเลย รื้อมาได้ทั้งหมด"): คำตัดสินคือคำตอบของหน้า
   → ไม่มีคำโปรยใต้หัวที่ถามซ้ำ ("ข้อมูลแต่ละแหล่งมาครบ สด และเชื่อถือได้ไหม") · สถานะในแถวเป็นจุด+คำ */
describe("SyncStatusView — หัวหน้า (รื้อ 9 ธ.ค.)", () => {
  it("ไม่มีคำโปรยซ้ำใต้หัว · คำตัดสินยังเป็น status", () => {
    show();
    expect(screen.queryByText("ข้อมูลแต่ละแหล่งมาครบ สด และเชื่อถือได้ไหม")).toBeNull();
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
  });
  /* อาร์ต 9 ธ.ค. 69 "เหมือนหน้าอื่นยัง" — หัวชุดเดียวกับคลัง Creative / แคมเปญ (aw-toolbar--bare · aw-header · aw-controls) */
  it("หัวหน้าโครงเดียวกับหน้าอื่น: ชื่อซ้าย ปุ่มอยู่ใน aw-controls", () => {
    const { container } = show();
    expect(container.querySelector(".aw-toolbar.aw-toolbar--bare .aw-header h1")?.textContent).toBe("สถานะ Sync");
    expect(container.querySelector(".aw-header .aw-controls").textContent).toContain("ดึงข้อมูลทั้งหมด");
  });
});

/* ตารางแหล่งข้อมูล (รื้อ 9 ธ.ค. 69 อาร์ต "อันนี้ต่อเลย") — จัดเป็น 2 กลุ่มตามเส้นทางข้อมูล · หัวกลุ่มสรุปสถานะ
   ปกติ = เงียบ (ไม่ต้องอ่านทุกแถว) · ผิดปกติ = เด่น · กดทั้งแถวเปิดรายละเอียดได้ ไม่ต้องเล็งปุ่มเล็ก */
describe("SyncStatusView — ตารางแหล่งข้อมูลแบ่งกลุ่ม", () => {
  const show = () => render(<MemoryRouter initialEntries={["/mkt/ads/sync"]}><SyncStatusView /></MemoryRouter>);
  it("แบ่งกลุ่มค่าโฆษณา / ยอดขาย · แต่ละแหล่งอยู่กลุ่มของตัวเอง", () => {
    show();
    const ads = screen.getByRole("rowgroup", { name: "ค่าโฆษณา" });
    const sales = screen.getByRole("rowgroup", { name: "ยอดขาย" });
    expect(within(ads).getByText("ค่าแอด Meta")).toBeTruthy();
    expect(within(ads).getByText("Creative Meta")).toBeTruthy();
    expect(within(ads).getByText("ยอดค้างบัญชีแอด")).toBeTruthy();
    expect(within(sales).getByText("ยอดขาย TD · JD · TA")).toBeTruthy();
    expect(within(ads).queryByText("ยอดขาย TD · JD · TA")).toBeNull();
  });
  it("หัวกลุ่มบอกจำนวนแหล่ง + สรุปสถานะ (ยังโหลด = กำลังตรวจ)", async () => {
    show();
    expect(screen.getByRole("rowgroup", { name: "ยอดขาย" }).querySelector(".sy-src-group-sum").textContent).toMatch(/กำลังตรวจ/);
    await settle("pipes", [{ id: "s1", pipeline: "sales", status: "success", trigger_kind: "cron", started_at: "2026-09-17T02:07:00Z" }]);
    await settle("facts", [{ brand_id: "b_td", fact_date: "2026-09-01", inquiry_filled: true }]);
    const head = screen.getByRole("rowgroup", { name: "ยอดขาย" }).querySelector(".sy-src-group-head").textContent;
    expect(head).toMatch(/\d+ แหล่ง/);
  });
  it("ปุ่มรายละเอียดยังมีชื่อบอกแหล่ง (กดทั้งแถวได้ด้วย CSS)", () => {
    show();
    expect(screen.getByRole("button", { name: "ดูรายละเอียด ค่าแอด Meta" })).toBeTruthy();
  });
});

/* ChatGPT Ads เชื่อม API key (spec 2026-12-10 หัวข้อ ช.) — แถวสถานะของตัวเองในกลุ่มค่าโฆษณา
   ปุ่มดึงค่าแอดรวมบัญชี ChatGPT Ads ด้วย แต่ขั้น Creative ยังเป็นของ Meta อย่างเดียว */
describe("SyncStatusView — ChatGPT Ads (API key)", () => {
  const meta = { id: "c1", provider: "meta", brand_id: "b_td", external_account_id: "act_1", status: "connected", last_success_at: "2026-09-16T22:07:00Z", timezone: "Asia/Bangkok", config: { backfillDays: 3 } };
  const openai = { id: "o1", provider: "openai", brand_id: "b_td", external_account_id: "adacct_1", status: "connected", last_success_at: "2026-09-16T22:07:00Z", timezone: "Asia/Bangkok", config: { backfillDays: 3 } };
  const fileRow = { id: "f1", provider: "openai", brand_id: "b_jt", external_account_id: "adacct_file", status: "connected", config: { source: "file" } };
  beforeEach(() => {
    syncLog.facts.length = 0; syncLog.creatives.length = 0; syncLog.settings = null;
    extraMappings.openai = { b_td: { enabled: true, accountId: "adacct_1", currency: "THB", timezone: "Asia/Bangkok" } };
  });
  const settleAll = async (connections) => {
    await settle("syncRuns", []); await settle("connections", connections); await settle("recons", []);
    await settle("coverage", []); await settle("ticks", []); await settle("pipes", []);
    await settle("facts", []); await settleGoals([], []); await settle("oauth", { authorizations: [] }); await settle("importBatches", []);
    if (pending.snapshots) await settle("snapshots", []);   // ไม่ใช่หัวหน้าทีม = ไม่ยิง snapshots เลย
  };

  it("มีแถว 'ค่าแอด ChatGPT Ads' ในกลุ่มค่าโฆษณา เมื่อมีบัญชีที่ผูกไว้", async () => {
    show();
    await settleAll([meta, openai, fileRow]);
    const ads = screen.getByRole("rowgroup", { name: "ค่าโฆษณา" });
    const row = within(ads).getByText("ค่าแอด ChatGPT Ads").closest('[role="row"]');
    expect(row.textContent).toContain("1 บัญชี");   // แถวไฟล์ (config.source = file) ไม่นับเป็นบัญชี API
  });

  it("ไม่มี mapping ของ openai = ไม่มีแถว ChatGPT Ads (ไม่ขึ้นแถวเปล่า)", async () => {
    delete extraMappings.openai;
    show();
    await settleAll([meta]);
    expect(screen.queryByText("ค่าแอด ChatGPT Ads")).toBeNull();
  });

  it("การ์ดนำเข้าไฟล์บอกว่าใช้กับบัญชีที่ยังไม่เชื่อม API · ไม่พูดว่าไม่มี API", async () => {
    show();
    await settleAll([meta]);
    const card = document.querySelector('[aria-labelledby="sy-import-title"]');
    expect(card.textContent).toContain("สำหรับบัญชีที่ยังไม่ได้เชื่อม API — อัปไฟล์รายงานจาก Ads Manager");
    expect(card.textContent).not.toMatch(/ยังไม่มี API/);
  });

  it("ค่าแอดสำเร็จแต่ตั้งค่า Meta ไม่ครบ แจ้งแยกบัญชี ไม่ข้าม Creative และไม่ขึ้นว่าครบ", async () => {
    syncLog.settings = { error: "SETTINGS_TIMEOUT" };
    const toast = vi.fn();
    toastRef.fn = toast;
    show();
    await settleAll([meta, openai]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /ดึงข้อมูลทั้งหมด/ })); });
    await settle("connections", [meta, openai]);
    await settle("coverage", []);
    expect(syncLog.creatives).toEqual(["c1"]);
    expect(screen.getByText("ได้ค่าแอดแล้ว แต่ประวัติการตั้งค่ายังไม่ครบ")).toBeTruthy();
    expect(screen.getByText(/ประวัติการตั้งค่าไม่อัปเดต 1 บัญชี/).textContent).toContain("ได้บางส่วน");
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("ดึงข้อมูลได้บางส่วน"), "warn");
    expect(screen.queryByText(/ดึงครบทั้ง/)).toBeNull();
  });

  it("ดึงค่าแอด: ดึงทั้งบัญชี Meta และ ChatGPT Ads · Creative ดึงเฉพาะ Meta", async () => {
    show();
    await settleAll([meta, openai, fileRow]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /ดึงข้อมูลทั้งหมด/ })); });
    await settle("connections", [meta, openai, fileRow]);
    await settle("coverage", []);
    await act(async () => {});
    expect(new Set(syncLog.facts)).toEqual(new Set(["c1", "o1"]));
    expect(syncLog.creatives).toEqual(["c1"]);
    // ป้ายขั้นค่าแอดบอกช่องทางที่ดึงจริง — เดิมเขียน "ค่าแอด Meta" ทั้งที่ดึง ChatGPT Ads ด้วย (อาร์ต 10 ธ.ค.)
    expect(screen.getByText("ค่าแอด Meta + ChatGPT Ads")).toBeTruthy();
    expect(screen.queryByText("ค่าแอด Meta", { selector: ".sy-step b, .sy-step strong" })).toBeNull();
  });

  it("เมนูและคำอธิบายปุ่มบอกว่าดึงทั้ง Meta และ ChatGPT Ads", async () => {
    show();
    await settleAll([meta, openai, fileRow]);
    expect(screen.getByRole("button", { name: /ดึงข้อมูลทั้งหมด/ }).title).toMatch(/^ค่าแอด Meta \+ ChatGPT Ads \+ Creative/);
    expect(screen.getByText("ดึงค่าแอด Meta + ChatGPT Ads เท่านั้น")).toBeTruthy();
  });

  /* M5 (รีวิวรอบ 1): เรื่องที่ควรดูของ ChatGPT Ads เดิมพาไปแท็บ "บัญชี Meta" — ต้องไปแท็บบัญชีของหน้าตั้งค่า (ที่วาง key) */
  it("M5: ไม่ใช่หัวหน้าทีม · เรื่องของ ChatGPT Ads ลิงก์ไปหน้าตั้งค่า ไม่ใช่ปุ่มไปแท็บ Meta", async () => {
    auth.user = { role: "staff" };
    show();
    await settleAll([meta, { ...openai, last_error_code: "OPENAI_KEY_INVALID" }]);
    const issues = screen.getByRole("list", { name: "เรื่องที่ควรดู" });
    const item = within(issues).getByText(/ค่าแอด ChatGPT Ads/).closest("li");
    expect(within(item).getByRole("link").getAttribute("href")).toBe("/mkt/ads?panel=settings&tab=sources");
    expect(within(item).queryByRole("button", { name: "ดูรายละเอียด" })).toBeNull();
  });
});
