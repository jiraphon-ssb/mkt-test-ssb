import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createRedactor } from "../scripts/openai-ads/redact.mjs";
import {
  parseArgs, safeErrorDetail, diagnoseRequest, DIAG_VARIANTS, dateRange, validTimezone, clearFixtures, FIXTURE_FILES, eventTotal, gateChecks, collectAdIds, runProbe,
} from "../scripts/openai-ads/probe.mjs";

describe("createRedactor", () => {
  it("ปิด id/name/url ตามกติกา และไม่แตะตัวเลข", () => {
    const redact = createRedactor();
    const out = redact({ id: "adacct_9f3kd", name: "TEAMDEE", data: [{ ad_id: "ad_77x", campaign_id: "cmpn_1a", ad_name: "เสื้อทีม A", spend_micros: 219870000, ad_link: "https://teamdee.example/p" }] });
    expect(out).toEqual({ id: "adacct_1", name: "name 1", data: [{ ad_id: "ad_1", campaign_id: "cmpn_1", ad_name: "ad_name 1", spend_micros: 219870000, ad_link: "https://example.test/1" }] });
    expect(redact({ entity_id: "ad_77x" })).toEqual({ entity_id: "ad_1" });
    expect(JSON.stringify(redact({ event_name: "lead_created", date: "2026-12-07" }))).toBe('{"event_name":"lead_created","date":"2026-12-07"}');
  });

  it("id ไม่มี _ ใช้ id_<n> · นับแยกตาม prefix · ค่าเดิมได้ค่าเดิม", () => {
    const redact = createRedactor();
    expect(redact({ id: "abc", a_id: "abc", b_id: "xyz", c_id: "ad_1", d_id: "ad_2", e_id: "ad_1" }))
      .toEqual({ id: "id_1", a_id: "id_1", b_id: "id_2", c_id: "ad_1", d_id: "ad_2", e_id: "ad_1" });
  });

  it("name ต่อ key นับแยก · ค่าเดิมใน key เดิมได้ค่าเดิม · ad_title/ad_copy", () => {
    const redact = createRedactor();
    expect(redact([{ campaign_name: "X", ad_title: "T", ad_copy: "C" }, { campaign_name: "Y", ad_title: "T" }, { campaign_name: "X" }]))
      .toEqual([{ campaign_name: "campaign_name 1", ad_title: "ad_title 1", ad_copy: "ad_copy 1" }, { campaign_name: "campaign_name 2", ad_title: "ad_title 1" }, { campaign_name: "campaign_name 1" }]);
  });

  it("url/link ใช้ตัวนับรวม · ค่า null และชนิดอื่นใต้ key เหล่านี้คงเดิม · ซ้อนในอาเรย์/ออบเจ็กต์", () => {
    const redact = createRedactor();
    expect(redact({ a: { landing_url: "https://x/1", link: "https://x/2", deep_link: "https://x/1", ad_id: null, name: null, x: [{ image_url: "https://x/3" }] }, status: "active", currency_code: "THB", timezone: "Asia/Bangkok", ok: true }))
      .toEqual({ a: { landing_url: "https://example.test/1", link: "https://example.test/2", deep_link: "https://example.test/1", ad_id: null, name: null, x: [{ image_url: "https://example.test/3" }] }, status: "active", currency_code: "THB", timezone: "Asia/Bangkok", ok: true });
  });

  it("id: อาเรย์ · ตัวเลข · _ids · ค่าเดิมได้ค่าเดิมข้าม key", () => {
    const redact = createRedactor();
    expect(redact({ ad_id: "ad_77x", entity_ids: ["ad_77x", "ad_9"], id: 123456789, other_id: 123456789, linked_account_id: "acct_5" }))
      .toEqual({ ad_id: "ad_1", entity_ids: ["ad_1", "ad_2"], id: "id_1", other_id: "id_1", linked_account_id: "acct_1" });
  });

  it("prefix เก็บเฉพาะที่อยู่ใน allowlist · ที่เหลือเป็น id (ชื่อแบรนด์ไม่หลุด)", () => {
    const redact = createRedactor();
    const out = redact({ linked_account_id: "teamdee_summer", external_id: "teamdee_summer_x", a_id: "AB_1", b_id: "adacct_9f3kd", c_id: "cmpn_1a", d_id: "ad_77x", e_id: "teamdee_summer" });
    expect(out).toEqual({ linked_account_id: "id_1", external_id: "id_2", a_id: "id_3", b_id: "adacct_1", c_id: "cmpn_1", d_id: "ad_1", e_id: "id_1" });
    expect(JSON.stringify(out)).not.toMatch(/teamdee/i);
    expect(redact.unknownIdPrefixKeys()).toEqual(["linked_account_id×1", "external_id×1", "a_id×1"]);
    expect(JSON.stringify(redact.unknownIdPrefixKeys())).not.toMatch(/teamdee/i);
  });

  it("url/name ใช้กับอาเรย์ของ string · link เป็น segment ทั้งคำ", () => {
    const redact = createRedactor();
    expect(redact({ image_urls: ["https://a", "https://b", "https://a"], ad_names: ["x"], ad_link: "https://c", linked_account_id: "acct_1" }))
      .toEqual({ image_urls: ["https://example.test/1", "https://example.test/2", "https://example.test/1"], ad_names: ["ad_names 1"], ad_link: "https://example.test/3", linked_account_id: "acct_1" });
  });

  it("ข้อความที่ไม่รู้จักถูกปิด (allowlist) · วันที่/ตัวเลข/key ปลอดภัยคงเดิม · บันทึกเฉพาะชื่อ key", () => {
    const redact = createRedactor();
    const out = redact({
      title: "TEAMDEE เสื้อทีม", tags: ["TEAMDEE", "x"], email: "a@teamdee.example",
      created: "2026-12-08T10:00:00Z", hour: "2026-12-08T10", spend: "12.5",
      status: "active", object: "list", type: "ad", level: "ad", time_granularity: "daily", readable_time: "8 Dec", n: 5, ok: true, nothing: null,
    });
    expect(JSON.stringify(out)).not.toMatch(/TEAMDEE|teamdee/);
    expect(out).toMatchObject({ title: "title 1", tags: ["tags 1", "tags 2"], created: "2026-12-08T10:00:00Z", hour: "2026-12-08T10", spend: "12.5", status: "active", object: "list", type: "ad", level: "ad", time_granularity: "daily", readable_time: "8 Dec", n: 5, ok: true, nothing: null });
    expect(redact.fallbackKeys()).toEqual(["title", "tags"]);
  });

  it("วันที่ต้องทั้งค่า · ข้อความที่ขึ้นต้นด้วยวันที่ถูกปิดและเข้ารายการ fallback", () => {
    const redact = createRedactor();
    const out = redact({ headline: "2026-12-07 TEAMDEE โปรปีใหม่", a: "2026-12-08T10", b: "2026-12-07T00:00:00Z", c: "2026-12-07T00:00:00.000+07:00" });
    expect(JSON.stringify(out)).not.toMatch(/TEAMDEE/);
    expect(out).toMatchObject({ headline: "headline 1", a: "2026-12-08T10", b: "2026-12-07T00:00:00Z", c: "2026-12-07T00:00:00.000+07:00" });
    expect(redact.fallbackKeys()).toEqual(["headline"]);
  });

  it("เบอร์โทร/อีเมลถูกปิดเสมอ · เลขนำหน้า 0 ยาวไม่ใช่ตัวเลข", () => {
    const redact = createRedactor();
    const out = redact({ phone: "0812345678", contact_email: "a@b.test", tel: 812345678, note: "0812345678", count: "12", zip: "007" });
    expect(JSON.stringify(out)).not.toMatch(/0812345678|812345678|a@b/);
    expect(out).toMatchObject({ phone: "phone 1", contact_email: "contact_email 1", tel: "tel 1", note: "note 1", count: "12", zip: "007" });
    expect(redact.fallbackKeys()).toEqual(["note"]);
  });

  it("key ชื่อ error/skipped จาก API ถูกปิดตามปกติ", () => {
    const redact = createRedactor();
    expect(redact({ error: "TEAMDEE broke", skipped: "x" })).toEqual({ error: "error 1", skipped: "skipped 1" });
  });

  it("ไม่แก้ค่าต้นฉบับ", () => {
    const redact = createRedactor();
    const input = { id: "adacct_9" };
    redact(input);
    expect(input.id).toBe("adacct_9");
  });
});

describe("validTimezone / clearFixtures", () => {
  it("timezone", () => {
    expect(validTimezone("Asia/Bangkok")).toBe("Asia/Bangkok");
    expect(validTimezone("Mars/Base")).toBeNull();
    expect(validTimezone(undefined)).toBeNull();
  });
  it("ลบ fixture ห้าไฟล์ เหลือไฟล์อื่น", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oa-fx-"));
    try {
      for (const f of [...FIXTURE_FILES, "keep.json"]) fs.writeFileSync(path.join(dir, f), "{}");
      clearFixtures(dir);
      expect(fs.readdirSync(dir)).toEqual(["keep.json"]);
      clearFixtures(dir); // ไม่มีไฟล์ก็ไม่พัง
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("safeErrorDetail", () => {
  it("เก็บเฉพาะ message/param/code/type · ซ่อน sk- โทเคนยาว Bearer · ตัด 300", () => {
    const token = "a".repeat(40);
    const out = safeErrorDetail(JSON.stringify({ error: { message: `bad sk-abc_123 and ${token} Bearer xyz more`, param: "fields[0]", code: "invalid", type: "bad_request", secret: "CANARY" }, other: "CANARY" }));
    expect(out).toContain("param=fields[0]");
    expect(out).toContain("code=invalid");
    expect(out).not.toMatch(/sk-abc|aaaaaaaa|xyz|more|CANARY/);
    expect(safeErrorDetail(JSON.stringify({ message: "x".repeat(500) })).length).toBeLessThanOrEqual("message=".length + 300);
    expect(safeErrorDetail(JSON.stringify({ errors: [{ message: "one" }, { message: "two" }] }))).toBe("message=one; message=two");
  });
  it("ไม่ใช่ JSON = บอกแค่ขนาด", () => {
    expect(safeErrorDetail("<html>oops sk-secret</html>")).toBe("(ไม่ใช่ JSON, 27 ไบต์)");
    expect(safeErrorDetail(JSON.stringify({ other: "x" }))).toBe("(ไม่มีข้อความที่อ่านได้)");
  });
});

describe("diagnose ladder (fake fetch)", () => {
  const range = { since: "2026-12-03", until: "2026-12-09", timezone: "Asia/Bangkok", days: 7 };
  const ok = (body) => ({ ok: true, status: 200, json: async () => body });
  const bad = (status, body) => ({ ok: false, status, json: async () => body, clone: () => ({ text: async () => JSON.stringify(body) }) });
  function run(passWhen) {
    const seen = [];
    const out = [];
    const written = {};
    const fetch = async (url, init) => {
      if (url.endsWith("/ad_account")) return ok({ id: "adacct_real", name: "TEAMDEE", timezone: "Asia/Bangkok", currency_code: "THB" });
      seen.push(url);
      const p = new URL(url).searchParams;
      if (seen.length === 1) return bad(400, { error: { message: "main broke", param: "fields[]" }, canary: "CANARY_BODY_KEY" });
      return passWhen(p) ? ok({ data: [{ ad_id: "ad_real", ad_name: "TEAMDEE ad" }] }) : bad(400, { error: { message: "nope" }, canary: "CANARY_BODY_KEY" });
    };
    return { seen, out, written, go: () => runProbe({ days: 7 }, { apiKey: "sk-secret", fetch, sleep: async () => {}, write: (n, v) => { written[n] = v; }, log: (x) => out.push(x), now: new Date("2026-12-10T05:00:00Z") }) };
  }

  it("variants มี field/param ตามที่กำหนด", () => {
    const fieldsOf = (n) => new URL(diagnoseRequest(range, DIAG_VARIANTS.find((v) => v.name === n)).url).searchParams;
    const a = fieldsOf("A");
    expect(a.get("limit")).toBe("1");
    expect(a.get("time_ranges[]")).toContain('"since":"2026-12-09"');
    expect(a.has("attribution_window_days")).toBe(true);
    expect(fieldsOf("B").has("attribution_window_days")).toBe(false);
    expect(fieldsOf("B").has("attribution_time_basis")).toBe(false);
    expect(fieldsOf("B").getAll("fields[]")).toContain("spend_micros");
    expect(fieldsOf("C").getAll("fields[]")).not.toContain("spend_micros");
    expect(fieldsOf("C").getAll("fields[]")).toContain("reach");
    expect(fieldsOf("D").getAll("fields[]")).not.toContain("reach");
    expect(fieldsOf("E").getAll("fields[]")).not.toContain("start_time");
    const f = fieldsOf("F").getAll("fields[]");
    expect(f).not.toContain("spend_micros"); expect(f).not.toContain("reach"); expect(f).not.toContain("start_time");
    expect(fieldsOf("G").getAll("fields[]")).toEqual(["campaign_id", "campaign_name", "ad_group_id", "ad_group_name", "ad_id", "ad_name", "readable_time", "impressions", "clicks", "spend"]);
    expect(fieldsOf("H").getAll("fields[]")).toContain("ad.spend_micros");
    expect(fieldsOf("I").getAll("fields[]")).toEqual([...fieldsOf("G").getAll("fields[]"), "ad_spend_micros"]);
    expect(diagnoseRequest(range, DIAG_VARIANTS[0]).url.startsWith("https://api.ads.openai.com/v1/ad_account/insights?")).toBe(true);
  });

  it("400 → รัน 9 ตัวแปรแล้วหยุด exit 0 · เขียน diagnose จากตัวแรกที่ผ่าน · ไม่พิมพ์ body ดิบ", async () => {
    const t = run((p) => !p.getAll("fields[]").includes("reach") && !p.getAll("fields[]").includes("start_time") && !p.getAll("fields[]").includes("spend_micros") && p.getAll("fields[]").includes("campaign_id"));
    expect(await t.go()).toBe(0);
    expect(t.seen).toHaveLength(10); // main + 9
    expect(t.out.join("\n")).toMatch(/ตัวที่ผ่าน: F, G/);
    expect(t.out.join("\n")).toMatch(/A \(.*\) → ไม่ผ่าน \(400\) message=nope/);
    expect(t.out.join("\n")).not.toMatch(/CANARY|TEAMDEE|sk-secret/);
    expect(Object.keys(t.written)).not.toContain("events-total.json");
    const d = t.written["insights-diagnose.json"];
    expect(d._probe.variant).toBe("F");
    expect(d._probe.fields).not.toContain("reach");
    expect(JSON.stringify(d)).not.toMatch(/TEAMDEE|ad_real/);
  });

  it("ไม่มีตัวไหนผ่าน = ไม่เขียน insights-diagnose.json", async () => {
    const t = run(() => false);
    expect(await t.go()).toBe(0);
    expect(t.out.join("\n")).toMatch(/ตัวที่ผ่าน: \(ไม่มี\)/);
    expect(t.written["insights-diagnose.json"]).toBeUndefined();
  });

  it("400 ที่หน้าหลักแสดงเหตุผลจาก API ผ่าน safeErrorDetail", async () => {
    const t = run(() => false);
    await t.go();
    expect(t.out.join("\n")).toMatch(/เหตุผลจาก API: message=main broke; param=fields\[\]/);
  });
});

describe("parseArgs", () => {
  it("ค่าเริ่มต้น 7 · รับ --days N · เกิน 30 หรือไม่ใช่จำนวนเต็มบวก = error", () => {
    expect(parseArgs([])).toEqual({ days: 7 });
    expect(parseArgs(["--days", "30"])).toEqual({ days: 30 });
    expect(parseArgs(["--days", "31"]).error).toBeTruthy();
    expect(parseArgs(["--days", "0"]).error).toBeTruthy();
    expect(parseArgs(["--days", "abc"]).error).toBeTruthy();
    expect(parseArgs(["--days"]).error).toBeTruthy();
    expect(parseArgs(["--foo"]).error).toBeTruthy();
  });
});

describe("dateRange", () => {
  it("N วันเต็มจบเมื่อวานตาม timezone", () => {
    const now = new Date("2026-12-10T20:00:00Z"); // 11 ธ.ค. 03:00 ที่กรุงเทพ
    expect(dateRange({ days: 7, timezone: "Asia/Bangkok", now })).toEqual({ since: "2026-12-04", until: "2026-12-10", timezone: "Asia/Bangkok", days: 7 });
    expect(dateRange({ days: 1, timezone: "UTC", now })).toEqual({ since: "2026-12-09", until: "2026-12-09", timezone: "UTC", days: 1 });
  });
  it("timezone หาย = Asia/Bangkok", () => {
    const r = dateRange({ days: 2, timezone: undefined, now: new Date("2026-12-10T05:00:00Z") });
    expect(r.timezone).toBe("Asia/Bangkok");
    expect(r.until).toBe("2026-12-09");
  });
});

describe("eventTotal / collectAdIds", () => {
  it("รวม attributed_event_count ของ event_name ที่ตรง", () => {
    const payload = { data: [
      { attributed_events: [{ event_name: "lead_created", attributed_event_count: 3 }, { event_name: "other", attributed_event_count: 9 }] },
      { attributed_events: [{ event_name: "lead_created", attributed_event_count: 2 }] },
      { attributed_events: [] },
    ] };
    expect(eventTotal(payload, "lead_created")).toBe(5);
    expect(eventTotal({}, "lead_created")).toBe(0);
  });
  it("ad_id ไม่ซ้ำ", () => {
    expect(collectAdIds([{ ad_id: "a" }, { ad_id: "b" }, { ad_id: "a" }, {}])).toEqual(["a", "b"]);
  });
});

describe("gateChecks", () => {
  const account = { id: "i", name: "n", timezone: "Asia/Bangkok", currency_code: "THB" };
  const row = { ad_id: "a", campaign_id: "c", ad_group_id: "g", start_time: 1765000000, spend_micros: 1, impressions: 1, clicks: 0 };
  const ev = { entity_id: "a", date: "2026-12-07", attributed_events: [{ event_name: "lead_created", attributed_event_count: 1 }] };
  it("ผ่านทั้งหมด", () => {
    const g = gateChecks({ account, insightRows: [row], eventRows: [ev] });
    expect(g.map((x) => x.pass)).toEqual([true, true, true]);
  });
  it("ไม่ผ่านพร้อมเหตุผล", () => {
    const g = gateChecks({ account: { id: "i" }, insightRows: [{ ...row, start_time: "x", spend_micros: undefined }], eventRows: [{ ...ev, date: "07/12" }] });
    expect(g.map((x) => x.pass)).toEqual([false, false, false]);
    expect(g[0].reason).toMatch(/name/);
    expect(g[1].reason).toMatch(/start_time/);
    expect(g[2].reason).toMatch(/date/);
  });
  it("ไม่มีแถว insights = ไม่ผ่านและบอกให้รัน --days 30 · events ข้าม = ไม่ผ่านพร้อมเหตุผล", () => {
    const g = gateChecks({ account, insightRows: [], eventRows: null });
    expect(g[1].pass).toBe(false);
    expect(g[1].reason).toMatch(/--days 30/);
    expect(g[2].pass).toBe(false);
  });
});

describe("runProbe (fake fetch)", () => {
  const json = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
  function build(overrides = {}) {
    const calls = [];
    const fetch = async (url, init) => {
      calls.push({ url, init });
      if (url.endsWith("/ad_account")) return json({ id: "adacct_real", name: "TEAMDEE", timezone: "Asia/Bangkok", currency_code: "THB" });
      if (url.includes("/ad_account/insights")) return json({ data: [{ ad_id: "ad_real", campaign_id: "cmpn_real", ad_group_id: "grp_real", start_time: 1, spend_micros: 5, impressions: 1, clicks: 1 }] });
      const body = JSON.parse(init.body);
      if (overrides.eventStatus?.[body.event_names[0]]) return json({}, overrides.eventStatus[body.event_names[0]]);
      if (body.time_granularity === "daily") return json({ data: [{ entity_id: "ad_real", date: "2026-12-07", attributed_events: [{ event_name: "lead_created", attributed_event_count: 2 }] }] });
      return json({ data: [{ attributed_events: [{ event_name: body.event_names[0], attributed_event_count: 4 }] }] });
    };
    const written = {};
    const out = [];
    return { calls, written, out, deps: { apiKey: "sk-secret", fetch, sleep: async () => {}, write: (name, v) => { written[name] = v; }, log: (s) => out.push(s), now: new Date("2026-12-10T05:00:00Z") } };
  }

  it("เขียน 5 ไฟล์ที่ปิดรหัสแล้ว ไม่หลุดค่าจริง ไม่พิมพ์ key", async () => {
    const t = build();
    const code = await runProbe({ days: 7 }, t.deps);
    expect(code).toBe(0);
    expect(Object.keys(t.written).sort()).toEqual(["account.json", "events-ad-daily.json", "events-total.json", "insights-ad-daily.json", "meta.json"]);
    const all = JSON.stringify(t.written) + t.out.join("\n");
    expect(all).not.toMatch(/adacct_real|TEAMDEE|ad_real|cmpn_real|sk-secret/);
    expect(t.written["meta.json"]).toEqual({ since: "2026-12-03", until: "2026-12-09", timezone: "Asia/Bangkok", days: 7 });
  });

  it("400 ของบางชื่อ = บัญชีไม่รู้จัก แล้วไปต่อ", async () => {
    const t = build({ eventStatus: { contact_line_clicked: 400 } });
    const code = await runProbe({ days: 7 }, t.deps);
    expect(code).toBe(0);
    expect(t.out.join("\n")).toMatch(/contact_line_clicked.*บัญชีไม่รู้จัก/);
    expect(t.out.join("\n")).toMatch(/contact_phone_clicked.*4/);
  });

  it("ไม่มีโฆษณา = ข้ามและเขียน skipped", async () => {
    const t = build();
    const f = t.deps.fetch;
    t.deps.fetch = async (url, init) => (url.includes("/ad_account/insights") ? json({ data: [] }) : f(url, init));
    await runProbe({ days: 7 }, t.deps);
    expect(t.written["events-ad-daily.json"]).toEqual({ _probe: { skipped: "no ads" } });
  });

  it("insights แบ่งหน้าด้วย has_more/last_id · หน้า 2 ส่ง after=<last_id> · fixture เก็บ envelope + _probe.pages", async () => {
    const t = build();
    const f = t.deps.fetch;
    const row = (id) => ({ ad_id: id, campaign_id: "cmpn_x", ad_group_id: "grp_x", start_time: 1, spend_micros: 5, impressions: 1, clicks: 1 });
    t.deps.fetch = async (url, init) => {
      if (!url.includes("/ad_account/insights")) return f(url, init);
      t.calls.push({ url, init });
      if (!url.includes("after=")) return json({ object: "list", has_more: true, last_id: "row_p1", data: [row("ad_a")] });
      return json({ object: "list", has_more: false, last_id: "row_p2", data: [row("ad_b")] });
    };
    await runProbe({ days: 7 }, t.deps);
    const insightCalls = t.calls.filter((c) => c.url.includes("/ad_account/insights"));
    expect(insightCalls).toHaveLength(2);
    expect(new URL(insightCalls[1].url).searchParams.get("after")).toBe("row_p1");
    const fx = t.written["insights-ad-daily.json"];
    expect(fx.data).toHaveLength(2);
    expect(fx.object).toBe("list");
    expect(fx.has_more).toBe(true); // envelope ของหน้าแรก
    expect(fx._probe).toEqual({ pages: 2 });
  });

  it("has_more แต่ไม่มี last_id = หยุด พิมพ์เหตุผล และด่านข้อ ข ไม่ผ่าน", async () => {
    const t = build();
    const f = t.deps.fetch;
    t.deps.fetch = async (url, init) => (url.includes("/ad_account/insights") ? (t.calls.push({ url, init }), json({ has_more: true, data: [{ ad_id: "ad_a", campaign_id: "c", ad_group_id: "g", start_time: 1, spend_micros: 1, impressions: 1, clicks: 1 }] })) : f(url, init));
    const code = await runProbe({ days: 7 }, t.deps);
    expect(code).toBe(0);
    expect(t.calls.filter((c) => c.url.includes("/ad_account/insights"))).toHaveLength(1);
    const out = t.out.join("\n");
    expect(out).toMatch(/แบ่งหน้าไม่จบ: has_more แต่ไม่มี last_id/);
    expect(out).toMatch(/ข้อ ข: ไม่ผ่าน/);
  });

  it("timezone เสีย = ใช้ Asia/Bangkok พร้อมหมายเหตุ · has_more ของ events = เตือน · พิมพ์ชื่อฟิลด์ที่ปิดแบบกันไว้", async () => {
    const t = build();
    const f = t.deps.fetch;
    t.deps.fetch = async (url, init) => {
      if (url.endsWith("/ad_account")) return json({ id: "adacct_real", name: "TEAMDEE", timezone: "Mars/Base", currency_code: "THB", tagline: "TEAMDEE สุดยอด", linked_account_id: "teamdee_summer" });
      if (init?.body && JSON.parse(init.body).time_granularity === "none") return json({ has_more: true, data: [] });
      return f(url, init);
    };
    await runProbe({ days: 7 }, t.deps);
    const out = t.out.join("\n");
    expect(t.written["meta.json"].timezone).toBe("Asia/Bangkok");
    expect(out).toMatch(/timezone ของบัญชีใช้ไม่ได้/);
    expect(out).toMatch(/has_more=true/);
    expect(out).toMatch(/ฟิลด์ข้อความที่ถูกปิดแบบกันไว้ก่อน: tagline/);
    expect(out).toMatch(/รหัสที่ prefix ไม่รู้จัก: linked_account_id×1/);
    expect(out).not.toMatch(/TEAMDEE/i);
  });

  it("error ของ insights = exit 1 พิมพ์เฉพาะรหัส+status", async () => {
    const t = build();
    const f = t.deps.fetch;
    t.deps.fetch = async (url, init) => (url.includes("/ad_account/insights") ? json({}, 401) : f(url, init));
    const code = await runProbe({ days: 7 }, t.deps);
    expect(code).toBe(1);
    expect(t.out.join("\n")).toMatch(/OPENAI_KEY_INVALID.*401/);
    expect(t.out.join("\n")).not.toMatch(/sk-secret/);
  });
});
