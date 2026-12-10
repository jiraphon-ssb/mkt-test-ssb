import { describe, expect, it, vi } from "vitest";
import { checkOpenAiEvents } from "../supabase/functions/_shared/openaiEventCheck.js";

const row = (o = {}) => ({ provider: "openai", brand_id: "b1", external_account_id: "adacct_1", timezone: "Asia/Bangkok", authorization_id: "a1", config: { leadEvent: "contact_line_clicked" }, ...o });
const args = (plan = {}, rest = {}) => ({
  plan: { promotions: [], upserts: [], disable: [], errors: [], ...plan },
  existing: [], liveAuthIds: new Set(["a1", "a2"]), now: new Date("2026-12-10T03:00:00Z"),
  decryptFor: vi.fn(async () => "KEY"), fetchEvents: vi.fn(async () => ({})), ...rest,
});
const unknown = () => Object.assign(new Error("x"), { code: "OPENAI_EVENT_UNKNOWN", status: 400 });

describe("checkOpenAiEvents", () => {
  it("(a) EVENT_UNKNOWN ที่แถว promotion: ตัดออกจาก promotions + ลง errors", async () => {
    const out = await checkOpenAiEvents(args({ promotions: [{ id: "c1", ...row() }] }, { fetchEvents: vi.fn(async () => { throw unknown(); }) }));
    expect(out.abortCode).toBeNull();
    expect(out.plan.promotions).toEqual([]);
    expect(out.plan.errors).toEqual([{ brandId: "b1", accountId: "adacct_1", code: "OPENAI_EVENT_UNKNOWN" }]);
  });
  it("(b) เช่นเดียวกันกับแถว upsert (แถวอื่นยังอยู่)", async () => {
    const bad = row(), good = row({ brand_id: "b2", external_account_id: "adacct_2", authorization_id: "a2" });
    let n = 0;
    const out = await checkOpenAiEvents(args({ upserts: [bad, good] }, { fetchEvents: vi.fn(async () => { if (n++ === 0) throw unknown(); return {}; }) }));
    expect(out.plan.upserts).toEqual([good]);
    expect(out.plan.errors.map((e) => e.brandId)).toEqual(["b1"]);
  });
  it.each([[401, "OPENAI_KEY_INVALID"], [429, "OPENAI_RATE_LIMIT"], [500, "OPENAI_UNAVAILABLE"]])("(c) error %i = abort และแผนไม่ถูกแตะ", async (status, code) => {
    const r = row();
    const out = await checkOpenAiEvents(args({ upserts: [r] }, { fetchEvents: vi.fn(async () => { throw Object.assign(new Error(code), { code, status }); }) }));
    expect(out.abortCode).toBe(code);
    expect(out.abortAt).toEqual({ brandId: "b1", accountId: "adacct_1" });
    expect(out.plan.upserts).toEqual([r]);
    expect(out.plan.errors).toEqual([]);
  });
  it("(c2) error ที่ไม่มี code OPENAI_ = CONNECTIONS_SAVE_FAILED", async () => {
    const out = await checkOpenAiEvents(args({ upserts: [row()] }, { fetchEvents: vi.fn(async () => { throw new TypeError("net"); }) }));
    expect(out.abortCode).toBe("CONNECTIONS_SAVE_FAILED");
  });
  it("(d) เมื่อวานนับตามเขตเวลาของแถว", async () => {
    const seen = [];
    const fetchEvents = vi.fn(async (req) => { seen.push(JSON.stringify(req)); return {}; });
    // 05:00Z = กรุงเทพ 12-10 12:00 · โฮโนลูลู 12-09 19:00
    const plan = { upserts: [row({ timezone: "Asia/Bangkok" }), row({ brand_id: "b2", external_account_id: "adacct_2", timezone: "Pacific/Honolulu" })] };
    await checkOpenAiEvents(args(plan, { now: new Date("2026-12-10T05:00:00Z"), fetchEvents }));
    expect(seen[0]).toContain("2026-12-09");
    expect(seen[0]).not.toContain("2026-12-08");
    expect(seen[1]).toContain("2026-12-08");
  });
  it("(e) decrypt หนึ่งครั้งต่อ authorization", async () => {
    const a = args({ upserts: [row(), row({ brand_id: "b2", external_account_id: "adacct_2" }), row({ brand_id: "b3", external_account_id: "adacct_3", authorization_id: "a2" })] });
    await checkOpenAiEvents(a);
    expect(a.decryptFor).toHaveBeenCalledTimes(2);
  });
  it("(f) แบรนด์ที่แถวใหม่ถูกตัดเพราะ EVENT_UNKNOWN ไม่ถูกปิด connection เดิม", async () => {
    const existing = [{ id: "old1", brand_id: "b1" }, { id: "old2", brand_id: "b9" }];
    const out = await checkOpenAiEvents(args({ upserts: [row()], disable: ["old1", "old2"] }, { existing, fetchEvents: vi.fn(async () => { throw unknown(); }) }));
    expect(out.plan.disable).toEqual(["old2"]);
  });
  it("(M6) authorization ไม่อยู่ในชุดที่ใช้ได้ = abort AUTHORIZATION_NOT_READY", async () => {
    const a = args({ upserts: [row({ authorization_id: "zzz" })] });
    const out = await checkOpenAiEvents(a);
    expect(out.abortCode).toBe("AUTHORIZATION_NOT_READY");
    expect(a.decryptFor).not.toHaveBeenCalled();
  });
});
