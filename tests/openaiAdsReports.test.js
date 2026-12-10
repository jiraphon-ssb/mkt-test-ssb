import { describe, expect, it, vi } from "vitest";
import {
  OPENAI_ADS_BASE, OPENAI_CONVERSION_EVENTS, OPENAI_INSIGHT_FIELDS, accountRequest, eventsRequest, fetchOpenAi, insightsRequest, isRetryableOpenAiError, openAiErrorCode,
} from "../supabase/functions/_shared/openaiAdsReports.js";

const range = { since: "2026-12-01", until: "2026-12-07", timezone: "Asia/Bangkok" };
const q = (url) => new URL(url).searchParams;

describe("openaiAdsReports", () => {
  it("accountRequest", () => {
    expect(accountRequest()).toEqual({ method: "GET", path: "/ad_account", url: `${OPENAI_ADS_BASE}/ad_account` });
  });

  it("insightsRequest: รายวัน ระดับโฆษณา attribution ชัด", () => {
    const r = insightsRequest(range);
    expect([r.method, r.path]).toEqual(["GET", "/ad_account/insights"]);
    expect(r.url.startsWith("https://api.ads.openai.com/v1/ad_account/insights?")).toBe(true);
    const p = q(r.url);
    expect([p.get("aggregation_level"), p.get("time_granularity"), p.get("limit")]).toEqual(["ad", "daily", "2000"]);
    expect(JSON.parse(p.get("time_ranges[]"))).toEqual({ type: "date_range", ...range });
    expect(p.getAll("fields[]")).toEqual(OPENAI_INSIGHT_FIELDS);
    expect([p.get("attribution_window_days"), p.get("view_through_attribution_window_days"), p.get("attribution_time_basis")]).toEqual(["30", "1", "ad_event_time"]);
    expect(p.has("after")).toBe(false);
    expect(q(insightsRequest({ ...range, after: "row_9" }).url).get("after")).toBe("row_9");
    expect(() => insightsRequest({ ...range, since: "2026-12-08" })).toThrow();
    expect(() => insightsRequest({ ...range, until: "2026-13-01" })).toThrow();
  });

  it("fields ที่ขอ = ชุดที่ API จริงรับ (ด่าน probe 10 ธ.ค.: ขอ start_time = 400 · คำตอบส่ง start_time/end_time มาเอง)", () => {
    expect(OPENAI_INSIGHT_FIELDS).toEqual(["campaign_id", "campaign_name", "ad_group_id", "ad_group_name", "ad_id", "ad_name",
      "readable_time", "impressions", "clicks", "spend", "spend_micros", "reach"]);
    expect(q(insightsRequest(range).url).getAll("fields[]")).not.toContain("start_time");
  });

  it("eventsRequest: รายวันต่อโฆษณา และแบบรวมทั้งบัญชี", () => {
    const r = eventsRequest({ ...range, eventName: "lead_created", adIds: ["ad_1", "ad_2"] });
    expect([r.method, r.path, r.url]).toEqual(["POST", "/conversions/insights", "https://api.ads.openai.com/v1/conversions/insights"]);
    expect({ ...r.body, time_ranges: r.body.time_ranges.map(JSON.parse) }).toEqual({
      aggregation_level: "ad", time_granularity: "daily", time_ranges: [{ type: "date_range", ...range }],
      include: ["attributed_events"], event_names: ["lead_created"], attribution_time_basis: "ad_event_time",
      attribution_window_days: 30, view_through_attribution_window_days: 1, group_by_entity: true, entity_ids: ["ad_1", "ad_2"],
    });
    const total = eventsRequest({ ...range, eventName: "contact_line_clicked", daily: false }).body;
    expect([total.time_granularity, total.group_by_entity, "entity_ids" in total]).toEqual(["none", false, false]);
    expect(() => eventsRequest({ ...range, eventName: "order_created" })).toThrow();
    expect(() => eventsRequest({ ...range, eventName: "lead_created", adIds: [] })).toThrow();
  });

  /* 10 ธ.ค. 69 อาร์ตเคาะ: ผลลัพธ์ = Conversions แบบ Ads Manager (เช็กแล้ว ต.ค. 0 · พ.ย. 5 · 3–9 ธ.ค. 10 = LINE 9 + Lead 1 · page view ไม่นับ) */
  it("eventsRequest: conversions = ขอ 3 เหตุการณ์ในคำขอเดียว (ไม่รวม page_viewed)", () => {
    expect(OPENAI_CONVERSION_EVENTS).toEqual(["lead_created", "contact_line_clicked", "contact_phone_clicked"]);
    const r = eventsRequest({ ...range, eventName: "conversions", adIds: ["ad_1"] });
    expect(r.body.event_names).toEqual(["lead_created", "contact_line_clicked", "contact_phone_clicked"]);
    expect(r.body.event_names).not.toContain("page_viewed");
  });

  it.each([[401, "/ad_account", "OPENAI_KEY_INVALID"], [403, "/ad_account", "OPENAI_NOT_PERMITTED"], [413, "/conversions/insights", "OPENAI_REPORT_TOO_LARGE"],
    [429, "/ad_account/insights", "OPENAI_RATE_LIMIT"], [400, "/conversions/insights", "OPENAI_EVENT_UNKNOWN"], [400, "/ad_account/insights", "OPENAI_ERROR"],
    [503, "/ad_account/insights", "OPENAI_UNAVAILABLE"]])("openAiErrorCode %i %s → %s", (status, path, code) => expect(openAiErrorCode(status, path)).toBe(code));

  it("isRetryableOpenAiError", () => {
    expect([429, 500, 503].map(isRetryableOpenAiError)).toEqual([true, true, true]);
    expect([400, 401, 403, 413].map(isRetryableOpenAiError)).toEqual([false, false, false, false]);
  });

  it("fetchOpenAi: Bearer · ลองซ้ำ 429 · 401 ไม่ลองซ้ำ · error ไม่มี key", async () => {
    const ok = (body) => ({ ok: true, status: 200, json: async () => body });
    const bad = (status) => ({ ok: false, status, json: async () => ({}) });
    const sleep = vi.fn(async () => {});
    const fetch = vi.fn().mockResolvedValueOnce(bad(429)).mockResolvedValueOnce(ok({ id: "x" }));
    expect(await fetchOpenAi(accountRequest(), { apiKey: "KEY-SECRET", fetch, sleep })).toEqual({ payload: { id: "x" }, retries: 1 });
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer KEY-SECRET");
    expect(sleep).toHaveBeenCalledWith(2000);
    const denied = vi.fn(async () => bad(401));
    const err = await fetchOpenAi(accountRequest(), { apiKey: "KEY-SECRET", fetch: denied, sleep }).catch((e) => e);
    expect([err.code, err.status, denied.mock.calls.length]).toEqual(["OPENAI_KEY_INVALID", 401, 1]);
    expect(String(err.message) + JSON.stringify(err)).not.toContain("KEY-SECRET");
  });

  it("fetchOpenAi: ลองซ้ำครบแล้วโยน · POST ใส่ Content-Type และ body", async () => {
    const sleep = vi.fn(async () => {});
    const fetch = vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }));
    const err = await fetchOpenAi(accountRequest(), { apiKey: "K", fetch, sleep, maxRetries: 2 }).catch((e) => e);
    expect([err.code, fetch.mock.calls.length, sleep.mock.calls.map((c) => c[0])]).toEqual(["OPENAI_UNAVAILABLE", 3, [2000, 4000]]);
    const post = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    const req = eventsRequest({ ...range, eventName: "lead_created" });
    await fetchOpenAi(req, { apiKey: "K", fetch: post, sleep });
    const init = post.mock.calls[0][1];
    expect([init.method, init.headers["Content-Type"], init.body]).toEqual(["POST", "application/json", JSON.stringify(req.body)]);
  });

  it("fetchOpenAi: redirect ต้องเป็น error", async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    await fetchOpenAi(accountRequest(), { apiKey: "K", fetch, sleep: async () => {} });
    expect(fetch.mock.calls[0][1].redirect).toBe("error");
  });

  it("timezone ต้องเป็นสตริงไม่ว่าง", () => {
    expect(() => insightsRequest({ since: range.since, until: range.until })).toThrow();
    expect(() => insightsRequest({ ...range, timezone: "" })).toThrow();
    expect(() => eventsRequest({ since: range.since, until: range.until, eventName: "lead_created" })).toThrow();
  });

  it("endpoint guard: ปฏิเสธ URL หลอก โดยไม่ยิง · รับ query string ปกติ", async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    const sleep = async () => {};
    const get = (url, path = "/ad_account") => ({ method: "GET", path, url });
    for (const request of [
      get(`${OPENAI_ADS_BASE}/ad_account/../conversions/insights`),
      get("https://api.ads.openai.com/v1@evil.test/ad_account"),
      get(`${OPENAI_ADS_BASE}/ad_account#x`),
      get("http://api.ads.openai.com/v1/ad_account"),
      get(`${OPENAI_ADS_BASE}/ad_account/insightsX`, "/ad_account/insights"),
    ]) await expect(fetchOpenAi(request, { apiKey: "k", fetch, sleep })).rejects.toMatchObject({ code: "OPENAI_ENDPOINT_BLOCKED" });
    expect(fetch).not.toHaveBeenCalled();
    await fetchOpenAi(get(`${OPENAI_ADS_BASE}/ad_account/insights?aggregation_level=ad`, "/ad_account/insights"), { apiKey: "k", fetch, sleep });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("fetchOpenAi ปฏิเสธ endpoint นอกรายการและ host อื่น โดยไม่ยิง", async () => {
    const fetch = vi.fn();
    for (const request of [
      { method: "POST", path: "/ad_account/insights", url: `${OPENAI_ADS_BASE}/ad_account/insights` },
      { method: "GET", path: "/ad_account", url: "https://evil.test/v1/ad_account" },
      { method: "GET", path: "/ad_account", url: `${OPENAI_ADS_BASE}/ad_accountX` },
      { method: "POST", path: "/x", url: `${OPENAI_ADS_BASE}/x` },
    ]) await expect(fetchOpenAi(request, { apiKey: "k", fetch, sleep: async () => {} })).rejects.toMatchObject({ code: "OPENAI_ENDPOINT_BLOCKED" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
