/* โมเดลฝั่งหน้าเว็บของ ChatGPT Ads API (provider "openai") */
import { describe, expect, it, vi } from "vitest";

const calls = [];
const reply = { data: { connections: [], errors: [], disabled: [] }, error: null, next: null };
vi.mock("../src/foundation/data/supabaseClient.js", () => {
  const db = { functions: { invoke: async (name, opts) => { calls.push({ name, body: opts?.body }); return typeof reply.next === "function" ? reply.next(name) : reply; } } };
  return { supabase: db, requireSupabase: () => db };
});

const { apiClient } = await import("../src/foundation/data/apiClient.js");
const { ADS_PROVIDERS, OPENAI_RESULT_EVENTS, openAiResultLabel, resultLabelFor, metaResultLabel } = await import("../src/modules/marketing/ads/adsConnectorContract.js");
const { OPENAI_LEAD_EVENTS } = await import("../supabase/functions/_shared/openaiAdsReports.js");
const { openAiSourceRow } = await import("../src/modules/marketing/ads/syncOverview.js");
const { factsToAdCards } = await import("../src/modules/marketing/ads/adsFacts.js");
const { adsDecisionRows } = await import("../src/modules/marketing/adsOverview.js");

describe("สัญญา provider openai", () => {
  it("รายการ openai ตรงกับฝั่ง server", () => {
    const openai = ADS_PROVIDERS.find((p) => p.id === "openai");
    expect(openai).toEqual({
      id: "openai", name: "ChatGPT Ads", color: "#10A37F", phase: 2, accountPrefix: "", accountLabel: "Advertiser ID",
      metrics: ["spend", "impressions", "clicks", "leads"], leadEvents: ["lead_created", "contact_line_clicked", "contact_phone_clicked", "conversions"],
      connect: "api_key", doc: "https://developers.openai.com/ads",
    });
    expect(openai.leadEvents).toEqual(OPENAI_LEAD_EVENTS);
    expect(OPENAI_RESULT_EVENTS.map(([key]) => key)).toEqual(OPENAI_LEAD_EVENTS);
  });
  it("ป้ายผลลัพธ์", () => {
    expect(["lead_created", "contact_line_clicked", "contact_phone_clicked", "conversions", "x"].map(openAiResultLabel)).toEqual(["Lead (pixel)", "กด LINE", "กดโทร", "Conversions", "ผลลัพธ์ pixel"]);
    expect(resultLabelFor("openai", "contact_line_clicked")).toBe("กด LINE");
    expect(resultLabelFor("meta", "lead")).toBe(metaResultLabel("lead"));
    expect(resultLabelFor("google", "x")).toBe("ผลลัพธ์");
  });
  it("หน้าภาพรวม: ChatGPT Ads เรียกผลลัพธ์ว่า ผลลัพธ์ pixel", () => {
    const conn = { id: "o1", provider: "openai", brand_id: "teamdee", external_account_id: "adv_1", status: "connected" };
    const fact = { connection_id: "o1", fact_date: "2026-12-01", level: "ad", ad_id: "a1", ad_name: "ad", spend: 100, leads: 0 };
    const cards = factsToAdCards([fact], [conn], { today: "2026-12-10" });
    const rows = adsDecisionRows(cards, { start: "2026-12-01T00:00:00.000Z", end: "2026-12-31T00:00:00.000Z" }, []);
    expect(rows[0]?.resultLabel).toBe("ผลลัพธ์ pixel");
  });
});

describe("apiClient.ads", () => {
  it("saveConnections ส่ง provider และ replace", async () => {
    calls.length = 0;
    await apiClient.ads.saveConnections({ b_td: {} }, {}, "openai", { replace: { b_td: "c-typo" } });
    await apiClient.ads.saveConnections({ b_td: {} }, {});
    await apiClient.ads.saveConnections({ b_td: {} }, {}, "google", { replace: null });
    expect(calls[0]).toEqual({ name: "ads-connections", body: { mappings: { b_td: {} }, source: {}, provider: "openai", replace: { b_td: "c-typo" } } });
    expect(calls[1].body.provider).toBe("meta"); expect("replace" in calls[1].body).toBe(false);
    expect(calls[2].body.provider).toBe("google"); expect("replace" in calls[2].body).toBe(false);
  });
  it("connectKey เรียก ads-key-connect · error สำรอง KEY_CONNECT_FAILED", async () => {
    calls.length = 0;
    reply.next = () => ({ data: { account: { id: "a" }, authorizationId: "z" }, error: null });
    expect(await apiClient.ads.connectKey("openai", "sk-x")).toEqual({ account: { id: "a" }, authorizationId: "z" });
    expect(calls[0]).toEqual({ name: "ads-key-connect", body: { provider: "openai", apiKey: "sk-x" } });
    reply.next = () => ({ data: null, error: { name: "FunctionsHttpError" } });
    await expect(apiClient.ads.connectKey("openai", "sk-x")).rejects.toMatchObject({ code: "KEY_CONNECT_FAILED" });
    reply.next = null;
  });
});

describe("openAiSourceRow", () => {
  it("ไม่มีบัญชี = null · key ใช้ไม่ได้ = บอกให้วางใหม่", () => {
    expect(openAiSourceRow({ accounts: [] })).toBeNull();
    expect(openAiSourceRow({ accounts: [{ providerId: "meta", connected: true }] })).toBeNull();
    const row = openAiSourceRow({ accounts: [{ providerId: "openai", connected: true, state: "error", errorCode: "OPENAI_KEY_INVALID" }] });
    expect([row.key, row.name, row.icon, row.state, row.hint]).toEqual(["openai", "ค่าแอด ChatGPT Ads", "meta", "bad", "วาง API key ใหม่ในหน้าตั้งค่า"]);
  });
  it("สถานะเดียวกับ Meta: ปกติ · ล่าช้า · โหลด · ไม่มีส่วนตรวจยอด", () => {
    const acc = (state, extra = {}) => ({ providerId: "openai", connected: true, state, ageHours: 3, missingDays: 0, ...extra });
    const ok = openAiSourceRow({ accounts: [acc("ok")] });
    expect([ok.state, ok.stateLabel, ok.sub]).toEqual(["ok", "ปกติ", "1 บัญชี"]);
    expect(ok.complete.sub).toBeNull();
    expect(openAiSourceRow({ accounts: [acc("ok"), acc("stale")] })).toMatchObject({ state: "warn", stateLabel: "ล่าช้า 1 บัญชี" });
    expect(openAiSourceRow({ accounts: [acc("error", { errorCode: "OPENAI_RATE_LIMIT" })] })).toMatchObject({ state: "bad", stateLabel: "ดึงไม่สำเร็จ 1 บัญชี", hint: "ดูรหัสปัญหาในแท็บบัญชี ChatGPT Ads" });
    expect(openAiSourceRow({ accounts: [acc("ok")], ready: false }).state).toBe("loading");
  });
});
