import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exactCount, salesControl } from "../supabase/functions/_shared/salesWindow.js";
import { FACT_COLUMNS } from "../supabase/functions/_shared/salesBridge.js";

const { upsert, finishRun, startRun } = vi.hoisted(() => ({ upsert: vi.fn(), finishRun: vi.fn(), startRun: vi.fn(() => "test") }));
vi.mock("../supabase/functions/_shared/adsOAuth.ts", () => ({
  adminClient: () => ({ from: (table) => ({ upsert: (rows) => upsert(table, rows) }) }),
  isServiceRole: () => true, corsHeaders: () => ({}), requireTeamLead: vi.fn(),
  json: (_req, payload, status = 200) => Response.json(payload, { status }),
}));
vi.mock("../supabase/functions/_shared/pipelineRuns.ts", () => ({
  startRun, finishRun, runCode: (code, fallback) => code || fallback,
}));

const range = { from: "2026-09-01", to: "2026-09-03" };
const book = { kind: "book", brand: "TD", day: range.from, channel: "FB", amount: 9000, n: 1, is_new: true };
const env = { SALES_API_URL: "https://crm.invalid", SALES_API_KEY: "test" };
const reply = (rows, count = rows.length) => Response.json(rows, {
  headers: count == null ? {} : { "Content-Range": (rows.length ? "0-" + (rows.length - 1) : "*") + "/" + count },
});
let handler;
beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (fn) => { handler = fn; }, env: { get: (k) => env[k] } });
  await import("../supabase/functions/sales-sync/index.ts");
});
beforeEach(() => {
  vi.clearAllMocks();
  upsert.mockResolvedValue({ error: null });
  delete env.JK_API_URL;
  delete env.JK_API_KEY;
});
afterAll(() => vi.unstubAllGlobals());

async function sync({ main = [book], total, control = main, count, absent = [], jk, jkGoals, goals = [], tasks, late = false, options = {} } = {}) {
  if (jk || jkGoals) Object.assign(env, { JK_API_URL: "https://tmk.invalid", JK_API_KEY: "test" });
  const reads = [];
  vi.stubGlobal("fetch", vi.fn(async (target, init) => {
    const url = new URL(target);
    if (url.pathname.endsWith("/jk_ads_daily_facts")) return reply(jk);
    if (url.pathname.endsWith("/jk_ads_monthly_goal") && jkGoals) return jkGoals(url.searchParams.get("select"));
    if (url.pathname.endsWith("/sale_goal")) return reply(goals);
    if (!url.pathname.endsWith("/sale_dashboard_facts")) return reply([]);
    const body = JSON.parse(init.body);
    reads.push({ columns: url.searchParams.get("select"), count: init.headers.Prefer, filter: url.searchParams.get("or"), ...body });
    if (body.p_brands.length < 3) return reply(absent);
    if (body.p_from > range.to) return reply([{ ...book, day: body.p_from }], 2);
    return url.searchParams.has("or") ? reply(control, count) : reply(main, total);
  }));
  const res = await handler(new Request("https://local.invalid", { method: "POST",
    body: JSON.stringify(late ? { ...range, to: "2026-09-04" } : { ...range, tasks, ...options }) }));
  return { status: res.status, body: await res.json(), reads };
}

describe("sales-sync ใช้เฉพาะ API และฐานข้อมูลจำลอง", () => {
  it("ตรวจ CRM และเป้าแบบอ่านอย่างเดียว ไม่เปิดรอบ ไม่แตะ TMK และไม่คืนรายการขาย", async () => {
    const options = { check: true, validateCrm: true };
    const good = await sync({ options, jk: [] });
    expect(good.body).toEqual({ check: true, validated: true, ...range, read: 1, days: 9, goals: 0, negativeBooks: 0 });
    expect(fetch.mock.calls.every(([url]) => url.startsWith(env.SALES_API_URL + "/"))).toBe(true);
    const bad = await sync({ options, count: null });
    expect(bad.body).toEqual({ check: true, validated: false, error: "SALES_PARTIAL_RESULT", phase: "CONTROL", reason: "COUNT_UNAVAILABLE" });
    expect((await sync({ options: { validateCrm: true } })).status).toBe(400);
    expect(startRun).not.toHaveBeenCalled();
    expect(finishRun).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });
  it("คงเครื่องหมายยอดยืนยันที่ตรวจตรงกันทั้งสองชุด ไม่หักซ้ำในยอดยกเลิก", async () => {
    const main = [book, { ...book, n: 0, amount: "-250.25" }, { ...book, is_new: false, n: 0, amount: -10 }];
    const result = await sync({ main, control: [...main].reverse(), tasks: ["crm", "goals"] });
    expect(result.status).toBe(200);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0][1][0]).toMatchObject({
      gross_revenue: 8739.75, revenue_new: 8749.75, orders: 1, orders_new: 1, cancelled: 0, refunds: 0,
    });
    expect(finishRun.mock.calls.at(-1)[2].summary.ssb.negativeBooks).toBe(2);
  });
  it.each([
    [[book, { ...book, amount: -10 }], [book, { ...book, amount: 10 }], "CONTROL_VALUES"],
    [[{ ...book, amount: -10 }], undefined, "NEGATIVE_NEW_DAY"],
    [[{ ...book, kind: "canc", amount: -10 }], undefined, "NEGATIVE_AMOUNT_CANC"],
    [[{ ...book, kind: "won", amount: -10 }], undefined, "NEGATIVE_AMOUNT_WON"],
  ])("ข้อมูลยังไม่พร้อมต้องหยุดทั้งตอนตรวจและตอนเขียน %#", async (main, control, reason) => {
    const check = await sync({ main, control, options: { check: true, validateCrm: true } });
    expect(check.body).toMatchObject({ validated: false, reason });
    expect((await sync({ main, control })).body).toMatchObject({ error: "SALES_PARTIAL_RESULT", reason });
    expect(upsert).not.toHaveBeenCalled();
  });
  it("รับจำนวนแถวที่มีตัวเลขยืนยัน รวมถึงกรณี 0 แถว", () => {
    expect(exactCount("0-1/2")).toBe(2);
    expect(exactCount("*/0")).toBe(0);
    expect(exactCount("0-1/*")).toBeNull();
    expect(() => salesControl([{ ...book, extra: "blocked" }], range)).toThrow("SALES_COLUMN_LEAK");
  });
  it.each([
    ["ไม่มีจำนวนแถวต้นทาง", { total: null }],
    ["จำนวนแถวขาด", { total: 2 }],
    ["วันที่หายมีรายการในผลตรวจ", { control: [book, { ...book, day: range.to }] }],
    ["ผลตรวจไม่มีจำนวนแถว", { count: null }],
    ["แบรนด์ที่หายกลับมีรายการ", { absent: [{ ...book, brand: "TA" }] }],
    ["รายการซ้ำในคำตอบแรก", { main: [book, book], control: [book] }],
    ["จำนวนเท่าเดิมแต่ยอดเปลี่ยน", { control: [{ ...book, amount: 8100 }] }],
    ["ยอดหาย", { main: [{ ...book, amount: null }] }],
    ["วันสุดท้ายขาดหลังช่วงแรกครบ", { late: true }],
  ])("%s ห้ามเขียนทับแม้แต่วันเดียว", async (_, options) => {
    const result = await sync(options);
    expect(result.status).toBe(502);
    expect(result.body.error).toBe("SALES_PARTIAL_RESULT");
    expect(upsert).not.toHaveBeenCalled();
    expect(finishRun.mock.calls.at(-1)[2]).toMatchObject({ status: "failed" });
  });
  it("ออเดอร์ราคาเดียวกันสองใบที่ยืนยันแล้วนับทั้งคู่ และใช้ศูนย์เฉพาะวันว่างที่ตรวจแล้ว", async () => {
    const result = await sync({ main: [book, book] });
    expect(result.status).toBe(200);
    expect(result.reads.every((r) => r.columns === FACT_COLUMNS.join(",") && r.count === "count=exact")).toBe(true);
    expect(result.reads[1].filter).toContain("and(brand.eq.TD,day.eq.2026-09-03)");
    expect(result.reads[2].p_brands).toEqual(["JD", "TA"]);
    const [table, rows] = upsert.mock.calls[0];
    expect(table).toBe("business_daily_facts");
    expect(rows).toHaveLength(9);
    expect(rows.find((r) => r.external_record_id === "TD|" + range.from)).toMatchObject({ gross_revenue: 18000, orders: 2 });
    expect(finishRun.mock.calls.at(-1)[2].summary.ssb.confirmedEmpty).toBe(8);
  });
  it("คำตอบว่างทั้งช่วงไม่ทับฐานเดิม", async () => {
    expect((await sync({ main: [] })).body.error).toBe("SALES_EMPTY_RESULT");
    expect(upsert).not.toHaveBeenCalled();
  });
  it("TMK วันขาดไม่เขียน TMK ส่วน CRM ครบยังเขียนได้", async () => {
    const result = await sync({ jk: [{ day: range.from, sales: 20 }] });
    expect(result.body.jk.error).toBe("JK_EMPTY_RESULT");
    expect(result.body).toMatchObject({ status: "partial", retryTasks: ["jk"] });
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0][1].every((row) => row.source === "crm")).toBe(true);
    expect(finishRun.mock.calls.at(-1)[2].status).toBe("partial");
  });
  it("รอบซ่อม TMK ไม่อ่านหรือเขียนยอด CRM และเป้าเดิมซ้ำ", async () => {
    const jk = [range.from, "2026-09-02", range.to].map((day) => ({
      day, inquiries: 1, orders: 1, orders_new: 1, sales: 500, sales_new: 500, cancelled: 0, cancelled_value: 0,
    }));
    const result = await sync({ jk, tasks: ["jk"] });
    expect(result.body).toMatchObject({ status: "success", retryTasks: [], written: 0, jk: { written: 3 } });
    expect(result.reads).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0][1].every((r) => r.source === "tmk")).toBe(true);
  });
  it("ตรวจรายกลุ่มแบบอ่านอย่างเดียวก่อนเขียนจริง และลดเฉพาะสองช่องที่ RPC เดิมยังไม่มี", async () => {
    const jkGoals = vi.fn((select) => select.includes("sales_new_target")
      ? Response.json({ code: "42703", message: "column jk_ads_monthly_goal.sales_new_target does not exist" }, { status: 400 })
      : reply([{ month: range.from, sales_target: 255000, sales_target_all: 500000, ad_budget: 50000, has_row: true }]));
    const goals = [{ brand: "TD", month: range.from, version: 2, targets: {
      sales_new: 100, sales_old: 20, orders_new: 2, orders_old: 0, design_new: 1, design_old: 2, leads_new: 3, leads_old: 6,
    } }];
    expect((await sync({ options: { validateCustomerGoals: true } })).status).toBe(400);
    const preflight = await sync({ jkGoals, goals, options: { check: true, validateCrm: true, validateCustomerGoals: true } });
    expect(preflight.body).toMatchObject({ validated: true, tmk: { total: 1, fresh: 0, returning: 0 },
      segments: { orders: { total: 1, fresh: 1, returning: 1 } } });
    expect(startRun).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
    expect(jkGoals).toHaveBeenCalledTimes(2);
    expect(jkGoals.mock.calls[1][0]).toBe("month,sales_target,ad_budget,sales_target_all,ad_budget_all,has_row");
    const out = await sync({ jkGoals, goals, tasks: ["crm", "goals", "jkGoals"] });
    expect(out.body.status).toBe("success");
    const written = upsert.mock.calls.filter(([name]) => name === "ad_sales_goals").flatMap(([, rows]) => rows);
    expect(written).toHaveLength(2);
    expect(written.find(r => r.brand_id === "b_jt")).toMatchObject({ sales_target: 255000, sales_new_target: null, sales_old_target: null });
    expect(written.find(r => r.brand_id === "b_td")).toMatchObject({ deposits_new_target: 1, deposits_old_target: 2, orders_old_target: 0 });
  });
  it("TMK แยกได้เมื่อระบุจริง สิทธิ์ไม่ผ่านห้ามลองซ้ำหรือเขียนทับ", async () => {
    const jkGoals = vi.fn(() => reply([{ month: range.from, sales_target: 100, sales_new_target: 0, sales_old_target: 100, has_row: true }]));
    await sync({ jkGoals, tasks: ["jkGoals"] });
    expect(jkGoals).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0][1][0]).toMatchObject({ sales_new_target: 0, sales_old_target: 100 });
    const denied = vi.fn(() => Response.json({ code: "42501", message: "sales_old_target" }, { status: 403 }));
    expect((await sync({ jkGoals: denied, tasks: ["jkGoals"] })).body.retryTasks).toEqual(["jkGoals"]);
    expect(denied).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledTimes(1);
  });
});
