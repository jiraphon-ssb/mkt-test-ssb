import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { accountFromPayload, applyEventCounts, eventCounts, normalizeOpenAiRow } from "../supabase/functions/_shared/openaiAdsReports.js";

const load = (name) => JSON.parse(readFileSync(new URL(`./fixtures/openai-ads/${name}`, import.meta.url), "utf8"));
const account = load("account.json");
const meta = load("meta.json");
const insights = load("insights-ad-daily.json");
const eventsDaily = load("events-ad-daily.json");

const t = (iso) => Date.parse(iso) / 1000;
const row = (over = {}) => ({ campaign_id: "cmpn_1", campaign_name: "TD", ad_group_id: "adgrp_1", ad_group_name: "BKK", ad_id: "ad_1", ad_name: "A",
  start_time: t("2026-12-07T00:00:00+07:00"), impressions: 1831, clicks: 49, spend_micros: 219870000, spend: 219.87, reach: null, ...over });

describe("openaiAdsReports: normalize", () => {
  it("แถวปกติ → แถว ad_daily_facts", () => {
    expect(normalizeOpenAiRow(row(), { timezone: "Asia/Bangkok" })).toEqual({
      fact_date: "2026-12-07", level: "ad", campaign_id: "cmpn_1", campaign_name: "TD", ad_group_id: "adgrp_1", ad_group_name: "BKK", ad_id: "ad_1", ad_name: "A",
      spend: 219.87, impressions: 1831, reach: null, clicks: 49, link_clicks: null, leads: 0, attributed_conversions: null, attributed_value: null,
      attribution_window: "30d_click_1d_view" });
  });
  it("วันยึด timezone บัญชี ไม่ใช่ UTC", () => {
    expect(normalizeOpenAiRow(row({ start_time: t("2026-12-06T17:00:00Z") }), { timezone: "Asia/Bangkok" }).fact_date).toBe("2026-12-07");
    expect(normalizeOpenAiRow(row({ start_time: t("2026-12-06T17:00:00Z") }), { timezone: "UTC" }).fact_date).toBe("2026-12-06");
  });
  it("เงิน: micros ก่อน · ไม่มีใช้ spend · ไม่รู้ = null ไม่ใช่ 0", () => {
    expect(normalizeOpenAiRow(row({ spend_micros: undefined, spend: 216.26 })).spend).toBe(216.26);
    const unknown = normalizeOpenAiRow(row({ spend_micros: null, spend: null, impressions: null, clicks: undefined }));
    expect([unknown.spend, unknown.impressions, unknown.clicks]).toEqual([null, null, null]);
    expect(normalizeOpenAiRow(row({ spend_micros: 0 })).spend).toBe(0);
  });
  it("แถวผิดรูป = โยน", () => {
    for (const bad of [{ ad_id: null }, { ad_id: "" }, { start_time: "x" }, { start_time: undefined }])
      expect(() => normalizeOpenAiRow(row(bad))).toThrowError(expect.objectContaining({ code: "OPENAI_ROW_INVALID" }));
  });
  it("readable_time ไม่ตรงกับวันจาก start_time = โยน · ตรง = ผ่าน", () => {
    expect(() => normalizeOpenAiRow(row({ readable_time: "2026-12-08" }), { timezone: "Asia/Bangkok" }))
      .toThrowError(expect.objectContaining({ code: "OPENAI_ROW_INVALID" }));
    expect(normalizeOpenAiRow(row({ readable_time: "2026-12-07" }), { timezone: "Asia/Bangkok" }).fact_date).toBe("2026-12-07");
  });
  it("นับเหตุการณ์: รวมชื่อเดียวกัน · ไม่มี = 0 ไม่ใช่ null", () => {
    const counts = eventCounts({ data: [
      { entity_id: "ad_1", date: "2026-12-07", attributed_events: [{ event_name: "lead_created", attributed_event_count: 2 }, { event_name: "contact_line_clicked", attributed_event_count: 9 }] },
      { entity_id: "ad_1", date: "2026-12-08", attributed_events: [] },
      { entity_id: "ad_2", date: "2026-12-07", attributed_events: [{ event_name: "lead_created", attributed_event_count: 1 }, { event_name: "lead_created", attributed_event_count: 3 }] },
    ] }, "lead_created");
    expect([counts.get("ad_1|2026-12-07"), counts.has("ad_1|2026-12-08"), counts.get("ad_2|2026-12-07")]).toEqual([2, false, 4]);
    const facts = [["ad_1", "2026-12-07"], ["ad_1", "2026-12-08"], ["ad_9", "2026-12-07"]].map(([ad_id, fact_date]) => ({ ad_id, fact_date, leads: 0 }));
    const out = applyEventCounts(facts, counts);
    expect(out.map((f) => f.leads)).toEqual([2, 0, 0]);
    expect(out).not.toBe(facts);
    expect(facts.map((f) => f.leads)).toEqual([0, 0, 0]);
    expect(eventCounts({}, "lead_created").size).toBe(0);
  });
  it("นับ conversions = LINE + Lead + โทร รวมกัน · page_viewed ไม่นับ", () => {
    const counts = eventCounts({ data: [
      { entity_id: "ad_1", date: "2026-12-07", attributed_events: [
        { event_name: "contact_line_clicked", attributed_event_count: 9 }, { event_name: "lead_created", attributed_event_count: 1 },
        { event_name: "contact_phone_clicked", attributed_event_count: 2 }, { event_name: "page_viewed", attributed_event_count: 500 },
      ] },
    ] }, "conversions");
    expect(counts.get("ad_1|2026-12-07")).toBe(12);
  });
  it("จำนวนเหตุการณ์ไม่ใช่ตัวเลข = โยน OPENAI_RESPONSE_INVALID", () => {
    expect(() => eventCounts({ data: [{ entity_id: "ad_1", date: "2026-12-07", attributed_events: [{ event_name: "lead_created", attributed_event_count: "x" }] }] }, "lead_created"))
      .toThrowError(expect.objectContaining({ code: "OPENAI_RESPONSE_INVALID" }));
  });
  it("accountFromPayload", () => {
    expect(() => accountFromPayload({})).toThrowError(expect.objectContaining({ code: "OPENAI_RESPONSE_INVALID" }));
    expect(accountFromPayload({ id: "a", currency_code: "usd", timezone: "" })).toEqual({ id: "a", name: "", currency: "THB", timezone: "Asia/Bangkok", status: "" });
    expect(accountFromPayload({ id: "a", account_name: "N", currency_code: "USD", timezone: "UTC", status: "active" }))
      .toEqual({ id: "a", name: "N", currency: "USD", timezone: "UTC", status: "active" });
  });
  it("fixture จริง: ทุกแถวแปลงได้ วันอยู่ในช่วงที่ขอ ยอดรวมไม่เพี้ยน", () => {
    const acct = accountFromPayload(account);
    expect([Boolean(acct.id), acct.timezone]).toEqual([true, meta.timezone]);
    const facts = insights.data.map((r) => normalizeOpenAiRow(r, { timezone: acct.timezone }));
    for (const f of facts) expect(f.fact_date >= meta.since && f.fact_date <= meta.until).toBe(true);
    const micros = insights.data.reduce((n, r) => n + (r.spend_micros ?? Math.round((r.spend ?? 0) * 1e6)), 0);
    expect(Math.abs(facts.reduce((n, f) => n + (f.spend ?? 0), 0) - micros / 1e6)).toBeLessThan(0.01);
    expect(() => eventCounts(eventsDaily, "lead_created")).not.toThrow();
  });
});
