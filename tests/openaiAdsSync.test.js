import { describe, expect, it } from "vitest";
import { API_SYNC_PROVIDERS, collectOpenAiFacts, emptyResultFilter, publicSyncCode, syncFailureStatus } from "../supabase/functions/_shared/adsSyncJob.js";

const midnight = (date) => Date.parse(`${date}T00:00:00+07:00`) / 1000;
const r = (date, adId, micros) => ({ ad_id: adId, ad_name: adId, start_time: midnight(date), end_time: midnight(date) + 86400, readable_time: date, spend_micros: micros, impressions: 10, clicks: 1, reach: 9 });
const page = (rows, more = false, last = null) => ({ data: rows, has_more: more, last_id: last, coverage: { settled_through_hour_utc: "2026-12-08T10" } });
const events = (rows) => ({ data: rows });
const ev = (adId, date, n) => ({ entity_id: adId, date, attributed_events: [{ event_name: "lead_created", attributed_event_count: n }] });
const json = (body) => ({ ok: true, status: 200, json: async () => body });
const fail = (status) => ({ ok: false, status, json: async () => ({}) });
const run = (fetch, over = {}) => collectOpenAiFacts({ apiKey: "K", from: "2026-12-01", to: "2026-12-07", timezone: "Asia/Bangkok", fetch, sleep: async () => {}, ...over });

function make({ insights, events: evHandler = () => json(events([])) }) {
  const insightCalls = [], eventCalls = [];
  const fetch = async (url, init) => {
    if (url.includes("/ad_account/insights")) { insightCalls.push(url); return insights(url, insightCalls.length - 1); }
    eventCalls.push({ url, body: init.body });
    return evHandler(JSON.parse(init.body), eventCalls.length - 1);
  };
  return { fetch, insightCalls, eventCalls };
}

describe("collectOpenAiFacts", () => {
  it("สองหน้า + เหตุการณ์ → leads ลงถูกแถว", async () => {
    const m = make({
      insights: (url, i) => json(i === 0 ? page([r("2026-12-01", "ad_1", 1e6), r("2026-12-02", "ad_1", 2e6)], true, "p1") : page([r("2026-12-02", "ad_2", 3e6)])),
      events: () => json(events([ev("ad_1", "2026-12-02", 2)])),
    });
    const { facts, summary } = await run(m.fetch);
    expect(facts.map((f) => [f.fact_date, f.ad_id, f.spend, f.leads])).toEqual([["2026-12-01", "ad_1", 1, 0], ["2026-12-02", "ad_1", 2, 2], ["2026-12-02", "ad_2", 3, 0]]);
    expect([summary.pages, summary.rowsRead, summary.leadEvent, summary.coverage, summary.unmatchedLeads]).toEqual([2, 3, "lead_created", { settled_through_hour_utc: "2026-12-08T10" }, 0]);
    expect(new URL(m.insightCalls[1]).searchParams.get("after")).toBe("p1");
    expect(JSON.parse(m.eventCalls[0].body).entity_ids).toEqual(["ad_1", "ad_2"]);
  });

  it("ไม่มี coverage ในคำตอบ → null", async () => {
    const m = make({ insights: () => json({ data: [r("2026-12-01", "ad_1", 1e6)], has_more: false, last_id: null }) });
    expect((await run(m.fetch)).summary.coverage).toBeNull();
  });

  it("10 วัน = 2 ก้อน (7 + 3)", async () => {
    const m = make({ insights: () => json(page([])) });
    await run(m.fetch, { from: "2026-12-01", to: "2026-12-10" });
    const ranges = m.insightCalls.map((u) => JSON.parse(new URL(u).searchParams.get("time_ranges[]")));
    expect(ranges.map((x) => [x.since, x.until])).toEqual([["2026-12-01", "2026-12-07"], ["2026-12-08", "2026-12-10"]]);
  });

  it("บัญชีหยุดยิง: 0 แถว จบสำเร็จ ไม่ขอเหตุการณ์", async () => {
    const m = make({ insights: () => json(page([])) });
    const { facts, summary } = await run(m.fetch);
    expect([facts, summary.rowsRead, m.eventCalls.length]).toEqual([[], 0, 0]);
  });

  it("แถวนอกช่วง = รอบล้ม", async () => {
    const m = make({ insights: () => json(page([r("2026-11-30", "ad_1", 1e6)])) });
    await expect(run(m.fetch)).rejects.toMatchObject({ code: "OPENAI_ROW_INVALID" });
  });

  it("413 → ผ่าครึ่งช่วงวันแล้วรวมผล", async () => {
    const m = make({
      insights: () => json(page([r("2026-12-01", "ad_1", 1e6), r("2026-12-06", "ad_1", 1e6)])),
      events: (body, i) => (i === 0 ? fail(413) : json(events(body.time_ranges[0].includes("2026-12-01") ? [ev("ad_1", "2026-12-01", 1)] : [ev("ad_1", "2026-12-06", 4)]))),
    });
    const { facts } = await run(m.fetch);
    expect(m.eventCalls.length).toBe(3);
    expect(facts.map((f) => f.leads)).toEqual([1, 4]);
  });

  it("413 ที่ 1 วัน หลายโฆษณา → ผ่าครึ่งรายการ ad_id", async () => {
    const m = make({
      insights: () => json(page([r("2026-12-07", "ad_1", 1e6), r("2026-12-07", "ad_2", 1e6), r("2026-12-07", "ad_3", 1e6)])),
      events: (body, i) => (i === 0 ? fail(413) : json(events(body.entity_ids.map((id) => ev(id, "2026-12-07", 1))))),
    });
    const { facts } = await run(m.fetch, { from: "2026-12-07", to: "2026-12-07" });
    expect(m.eventCalls.map((c) => JSON.parse(c.body).entity_ids)).toEqual([["ad_1", "ad_2", "ad_3"], ["ad_1", "ad_2"], ["ad_3"]]);
    expect(facts.map((f) => f.leads)).toEqual([1, 1, 1]);
  });

  it("413 จนเหลือ 1 วัน 1 โฆษณา = OPENAI_REPORT_TOO_LARGE", async () => {
    const m = make({ insights: () => json(page([r("2026-12-07", "ad_1", 1e6)])), events: () => fail(413) });
    await expect(run(m.fetch, { from: "2026-12-07", to: "2026-12-07" })).rejects.toMatchObject({ code: "OPENAI_REPORT_TOO_LARGE" });
  });

  it("ชื่อเหตุการณ์ไม่ผ่าน = รอบล้ม ไม่คืนยอดครึ่งเดียว", async () => {
    const m = make({ insights: () => json(page([r("2026-12-01", "ad_1", 1e6)])), events: () => fail(400) });
    await expect(run(m.fetch)).rejects.toMatchObject({ code: "OPENAI_EVENT_UNKNOWN" });
  });

  it("เหตุการณ์ที่ไม่มีแถว insights ตรงกัน → นับใน unmatchedLeads ไม่ล้ม", async () => {
    const m = make({
      insights: () => json(page([r("2026-12-01", "ad_1", 1e6)])),
      events: () => json(events([ev("ad_1", "2026-12-01", 1), ev("ad_1", "2026-12-03", 3), ev("ad_9", "2026-12-02", 2), ev("ad_1", "2026-12-04", 0)])),
    });
    const { facts, summary } = await run(m.fetch);
    expect(facts.map((f) => f.leads)).toEqual([1]);
    expect(summary.unmatchedLeads).toBe(5);
  });

  it("คำตอบเหตุการณ์ 200 แต่ไม่มี data เป็นอาเรย์ = รอบล้ม ไม่เดา leads = 0", async () => {
    const m = make({ insights: () => json(page([r("2026-12-01", "ad_1", 1e6)])), events: () => json({}) });
    await expect(run(m.fetch)).rejects.toMatchObject({ code: "OPENAI_RESPONSE_INVALID" });
  });

  it("แบ่งหน้าไม่จบ = หยุด", async () => {
    const noLast = make({ insights: () => json(page([r("2026-12-01", "ad_1", 1e6)], true, null)) });
    await expect(run(noLast.fetch)).rejects.toMatchObject({ code: "OPENAI_RESPONSE_INVALID" });
    const endless = make({ insights: () => json(page([r("2026-12-01", "ad_1", 1e6)], true, "x")) });
    await expect(run(endless.fetch, { maxPages: 3 })).rejects.toMatchObject({ code: "OPENAI_RESPONSE_INVALID" });
    expect(endless.insightCalls.length).toBe(3);
  });

  it("leadEvent จาก config · ค่าแปลกกลับเป็นค่าเริ่มต้น", async () => {
    const a = make({ insights: () => json(page([r("2026-12-01", "ad_1", 1e6)])) });
    const resA = await run(a.fetch, { config: { leadEvent: "contact_line_clicked" } });
    expect(JSON.parse(a.eventCalls[0].body).event_names).toEqual(["contact_line_clicked"]);
    expect(resA.summary.leadEvent).toBe("contact_line_clicked");
    const b = make({ insights: () => json(page([r("2026-12-01", "ad_1", 1e6)])) });
    await run(b.fetch, { config: { leadEvent: "purchase" } });
    expect(JSON.parse(b.eventCalls[0].body).event_names).toEqual(["lead_created"]);
    const c = make({ insights: () => json(page([r("2026-12-01", "ad_1", 1e6)])) });
    const resC = await run(c.fetch, { config: { leadEvent: "conversions" } });
    expect(JSON.parse(c.eventCalls[0].body).event_names).toEqual(["lead_created", "contact_line_clicked", "contact_phone_clicked"]);
    expect(resC.summary.leadEvent).toBe("conversions");
  });

  it("รหัสและค่าคงที่", () => {
    expect(API_SYNC_PROVIDERS).toEqual(["meta", "google", "openai"]);
    expect([emptyResultFilter("openai"), emptyResultFilter("meta"), emptyResultFilter("google")]).toEqual(["level.eq.ad,spend.gt.0", null, null]);
    for (const code of ["OPENAI_KEY_INVALID", "OPENAI_NOT_PERMITTED", "OPENAI_RATE_LIMIT", "OPENAI_UNAVAILABLE", "OPENAI_REPORT_TOO_LARGE", "OPENAI_EVENT_UNKNOWN", "OPENAI_ROW_INVALID", "OPENAI_RESPONSE_INVALID", "OPENAI_ERROR", "OPENAI_ENDPOINT_BLOCKED", "TOKEN_PROVIDER_MISMATCH"]) expect(publicSyncCode({ code })).toBe(code);
    expect([syncFailureStatus("OPENAI_KEY_INVALID"), syncFailureStatus("OPENAI_UNAVAILABLE")]).toEqual(["expired", "error"]);
  });
});
