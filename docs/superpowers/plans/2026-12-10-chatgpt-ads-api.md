# ChatGPT Ads ผ่าน Advertiser API — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ให้ provider `openai` ดึงยอด ChatGPT Ads รายวันระดับโฆษณาผ่าน OpenAI Advertiser API เข้า `ad_daily_facts` เองทุกเช้า แทนการอัปไฟล์ CSV ของบัญชีที่เชื่อมแล้ว

**Architecture:** โมดูลแปลงข้อมูลล้วน + ตัวรวมงาน (เทสออฟไลน์ด้วย fetch ปลอมและ fixture จากคำตอบจริง) → Edge Functions (`ads-key-connect` ใหม่ · `ads-connections` `ads-sync` `ads-cron` ขยาย) → RPC เดิมเพิ่ม flag เดียว → หน้าตั้งค่าเดิมรับ key และผูกแบรนด์ · key เข้ารหัสเก็บในตาราง authorization เดิม และถอดรหัสได้ผ่าน helper ที่บังคับระบุ provider เท่านั้น

**Tech Stack:** React 19 + Vite 8 · vitest 4 (`@testing-library/react` + jsdom สำหรับ component) · oxlint · Supabase Edge Functions (Deno 2 / TS ที่ import `_shared/*.js`) · Postgres plpgsql

**Spec:** `docs/superpowers/specs/2026-12-10-chatgpt-ads-api-design.md` — อ่านคู่กันเสมอ แผนนี้ไม่ทวนเหตุผล

## Global Constraints

- **อ่านอย่างเดียว:** ยิงได้แค่ `GET /ad_account` · `GET /ad_account/insights` · `POST /conversions/insights` บน `https://api.ads.openai.com/v1`
- เขียน `level = 'ad'` เท่านั้น · `attribution_window = "30d_click_1d_view"` · ส่งทุกคำขอ: `attribution_window_days=30` `view_through_attribution_window_days=1` `attribution_time_basis=ad_event_time`
- `leads` ห้ามเป็น `null` ในรอบปกติ (ไม่มีเหตุการณ์ = `0`) · `spend` `impressions` `clicks` `reach`: ไม่รู้ = `null` ห้ามเดาเป็น 0
- `REFRESH_DAYS` คง 3 · พฤติกรรม Meta/Google ไม่เปลี่ยน ยกเว้น Task 1 (ปิดรู token) และการส่ง `provider` ใน `saveConnections` (Task 9)
- ไม่มีตารางใหม่ ไม่มีคอลัมน์ใหม่
- **key:** ไม่ผ่านแชท ไม่อยู่ใน repo/log/response · ห้ามอ่านไฟล์ `.env*` · ห้าม scrape หน้า Ads Manager · agent ห้ามสร้าง key และห้ามรันสคริปต์ที่ใช้ key (อาร์ตรันเอง)
- **git:** ทุกขั้น "พร้อม commit" = รายงานพร้อมข้อความที่เสนอแล้วรอ · commit/push ต่อเมื่ออาร์ตสั่ง (สั่งล่วงหน้าทั้งเซสชันได้) · conventional commits
- **Supabase / Vercel:** apply migration · deploy function · อ่านฐาน · release เว็บ → บอก จะทำอะไร · กระทบอะไร · ทางเลือกอื่น แล้วรอคำตอบทุกครั้ง
- ทำใน worktree แยก (`superpowers:using-git-worktrees`) — working tree หลักมีงานค้างของเซสชันอื่นใน `apiClient.js` `adsFacts.js` `AdsControlCenter.jsx` `SyncStatusView.jsx` · Task 9–10 เริ่มหลังงานนั้น commit แล้ว rebase
- ข้อความบนจอเป็นไทย · ไอคอนใช้ `lucide-react` ที่มีอยู่ ไม่ใช้ emoji
- คำสั่ง: เทสไฟล์เดียว `npx vitest run tests/<ไฟล์>` · ทั้งชุด `npm test` · `npm run lint` · Edge Function `deno check supabase/functions/<ชื่อ>/index.ts`
- ก่อนเริ่ม Task 1 รัน `npm test` บันทึกจำนวนเทสที่ผ่าน — ทุก task จบต้องไม่น้อยกว่านั้นและไม่มีตัวแดง

## Review Focus

1. **วันเพี้ยนเพราะ timezone** — แถวที่ `start_time` เป็นเที่ยงคืน Bangkok (= 17:00Z วันก่อน) ต้องลงวันของ Bangkok · แถวนอกช่วงที่ขอ = รอบล้ม ไม่เขียน (เทสใน Task 4, 5)
2. **วาง key มีช่องว่าง/ขึ้นบรรทัดใหม่ติดมา หรือ key ผิด** — ต้องตัดขอบ · 401 ขึ้นข้อความไทย · ไม่มีอะไรถูกเก็บ · key ไม่โผล่ใน error (Task 2, 8, 10)
3. **บัญชีหยุดยิงทั้งช่วง** — ได้ 0 แถวต้องจบสำเร็จ ไม่พลิก connection เป็น error และไม่ยิงรายงานเหตุการณ์ (Task 5)
4. **แบ่งหน้าไม่จบ** — `has_more: true` แต่ไม่มี `last_id` หรือวนเกินเพดาน ต้องหยุดด้วย error ไม่วนตลอด (Task 5)
5. **วันที่ไฟล์มียอดแต่ API ไม่มีแถว** — แถวไฟล์วันนั้นต้องอยู่ต่อ ลบเฉพาะวันที่อยู่ใน `p_rows` (Task 7 + หลักฐาน Task 11)

---

### Task 1: ปิดรูเดิม — token ต้องตรง provider ก่อนถอดรหัส

แยก commit ของตัวเอง ปล่อยก่อนงานอื่นได้ (รูนี้กระทบ refresh token ของ Google อยู่แล้ววันนี้)

**Files:**
- Create: `supabase/functions/_shared/tokenProvider.js`
- Modify: `supabase/functions/_shared/adsOAuth.ts` (เพิ่ม `decryptTokenFor`) · `supabase/functions/_shared/adsAccountSnapshot.js` (`pickSnapshotAuthorization`)
- Modify: `supabase/functions/ads-cron/index.ts` (ช่วง snapshot) · `ads-snapshot/index.ts` · `ads-oauth-disconnect/index.ts` · `ads-sync/index.ts` · `ads-creatives/index.ts` · `ads-preview/index.ts` · `ads-reconcile/index.ts`
- Test: `tests/tokenProvider.test.js` (ใหม่) · `tests/tokenProviderContract.test.js` (ใหม่) · `tests/adsAccountSnapshot.test.js` (แก้)

**Interfaces:**
- Produces: `assertTokenProvider(authorization, provider): void` — โยน `Object.assign(new Error("TOKEN_PROVIDER_MISMATCH"), { code: "TOKEN_PROVIDER_MISMATCH" })` เมื่อไม่มี authorization หรือ `authorization.provider !== provider`
- Produces: `remoteRevokeKind(provider): "meta" | "google" | "none"`
- Produces (adsOAuth.ts): `decryptTokenFor(authorization: { provider: string; token_ciphertext: string; token_iv: string }, provider: string): Promise<string>` — เรียก `assertTokenProvider` ก่อน `decryptToken`

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน**

```js
// tests/tokenProvider.test.js
import { describe, expect, it } from "vitest";
import { assertTokenProvider, remoteRevokeKind } from "../supabase/functions/_shared/tokenProvider.js";

describe("assertTokenProvider", () => {
  it("provider ตรง = ผ่าน", () => expect(() => assertTokenProvider({ provider: "meta" }, "meta")).not.toThrow());
  it.each([[{ provider: "openai" }, "meta"], [{ provider: "google" }, "meta"], [{}, "meta"], [null, "openai"]])(
    "ไม่ตรงหรือไม่มี = TOKEN_PROVIDER_MISMATCH", (auth, want) => {
      expect(() => assertTokenProvider(auth, want)).toThrowError(expect.objectContaining({ code: "TOKEN_PROVIDER_MISMATCH" }));
    });
});
describe("remoteRevokeKind", () => {
  it("openai และ provider ที่ไม่รู้จักไม่ยิงออกนอก", () => {
    expect(["meta", "google", "openai", "tiktok", undefined].map(remoteRevokeKind)).toEqual(["meta", "google", "none", "none", "none"]);
  });
});
```

```js
// tests/tokenProviderContract.test.js — อ่านทุกไฟล์ .ts ใต้ supabase/functions แบบ recursive (node:fs) เป็น files = [[path, source]]
it("ไม่มีไฟล์ไหนนอก adsOAuth.ts ถอดรหัส token โดยไม่ระบุ provider", () => {
  const offenders = files.filter(([path]) => !path.endsWith("_shared/adsOAuth.ts")).filter(([, src]) => /\bdecryptToken\(/.test(src)).map(([path]) => path);
  expect(offenders).toEqual([]);
});
it("จุดถอดรหัสทั้ง 7 ไฟล์ใช้ decryptTokenFor (กันผ่านเพราะหาไม่เจอ)", () => {
  expect(files.filter(([, src]) => /\bdecryptTokenFor\(/.test(src)).length).toBeGreaterThanOrEqual(7);
});
```

ใน `tests/adsAccountSnapshot.test.js`: ให้ helper `auth()` ใส่ `provider: "meta"` เป็นค่าเริ่มต้น แล้วเพิ่ม

```js
it("ไม่หยิบ authorization ของช่องทางอื่น แม้มาก่อนและยังใช้ได้", () => {
  expect(pickSnapshotAuthorization([auth("o1", { provider: "openai" }), auth("g1", { provider: "google" }), auth("m1")], { activeUsers: active, now })?.id).toBe("m1");
  expect(pickSnapshotAuthorization([auth("o1", { provider: "openai" })], { activeUsers: active, now })).toBeNull();
  expect(pickSnapshotAuthorization([auth("x1", { provider: undefined })], { activeUsers: active, now })).toBeNull();
});
```

- [ ] **Step 2: รันให้เห็นว่าแดง** — `npx vitest run tests/tokenProvider.test.js tests/tokenProviderContract.test.js tests/adsAccountSnapshot.test.js` → FAIL (ไม่มีโมดูล · offenders 7 ไฟล์ · หยิบ `o1`)
- [ ] **Step 3: เขียน `tokenProvider.js` + `decryptTokenFor` + แก้ `pickSnapshotAuthorization` ให้ข้าม `auth.provider !== "meta"`**
- [ ] **Step 4: แก้ผู้เรียกทั้ง 7 ไฟล์**
  - ทุก select ของ `ad_provider_authorizations` ที่เอา `token_ciphertext` ต้องเอา `provider` มาด้วย แล้วเรียก `decryptTokenFor(authorization, "<provider ที่ไฟล์นั้นตั้งใจ>")`
  - `ads-cron` (snapshot) และ `ads-snapshot`: เพิ่ม `.eq("provider", "meta")` ใน query
  - `ads-oauth-disconnect`: `switch (remoteRevokeKind(authorization.provider))` — `"none"` ไม่ถอดรหัสและไม่ยิงออกนอก ลบแถวอย่างเดียว · `revokeWarning` คงรหัสเดิมของ meta/google
  - `ads-sync`: ทาง google ใช้ `"google"` · ทาง meta เปลี่ยนจาก `else` เป็น `else if (connection.provider === "meta")` + `else throw syncError("PROVIDER_NOT_SUPPORTED")` · `authorization.provider !== connection.provider` → `syncError("AUTHORIZATION_NOT_READY")` ก่อนถอดรหัส
- [ ] **Step 5: รันให้เขียว** — เทส 3 ไฟล์ข้างบน PASS · `npm test` ไม่ต่ำกว่าเส้นฐาน · `deno check` ทั้ง 7 ฟังก์ชันผ่าน
- [ ] **Step 6: พร้อม commit** — `fix(ads): ถอดรหัส token ได้เฉพาะ provider ที่ตรง — snapshot/disconnect ไม่ส่ง token ช่องทางอื่นให้ Meta`

---

### Task 2: คำขอและตัวยิง OpenAI Ads (ออฟไลน์)

**Files:**
- Create: `supabase/functions/_shared/openaiAdsReports.js`
- Test: `tests/openaiAdsReports.test.js` · `tests/openaiReadOnlyContract.test.js`

**Interfaces:**
- Produces (ค่าคงที่):
  - `OPENAI_ADS_BASE = "https://api.ads.openai.com/v1"`
  - `OPENAI_ALLOWED = Object.freeze(["GET /ad_account", "GET /ad_account/insights", "POST /conversions/insights"])`
  - `OPENAI_LEAD_EVENTS = ["lead_created", "contact_line_clicked", "contact_phone_clicked"]` · `DEFAULT_OPENAI_LEAD_EVENT = "lead_created"`
  - `OPENAI_ATTRIBUTION = "30d_click_1d_view"`
  - `OPENAI_INSIGHT_FIELDS = ["campaign_id", "campaign_name", "ad_group_id", "ad_group_name", "ad_id", "ad_name", "start_time", "readable_time", "impressions", "clicks", "spend", "spend_micros", "reach"]`
- Produces (ฟังก์ชัน) — ทุก request เป็น `{ method, path, url, body? }`:
  - `accountRequest()`
  - `insightsRequest({ since, until, timezone, after = null, limit = 2000 })`
  - `eventsRequest({ since, until, timezone, eventName, adIds = null, daily = true })`
  - `openAiErrorCode(status: number, path: string): string`
  - `isRetryableOpenAiError(status: number): boolean` (429 หรือ ≥ 500)
  - `fetchOpenAi(request, { apiKey, fetch, sleep, maxRetries = 4, baseDelayMs = 2000, maxDelayMs = 60_000 }): Promise<{ payload, retries }>` — error ทุกตัวเป็น `Object.assign(new Error(code), { code, status })`

**ค่าที่ต้องตรง:**
- `insightsRequest` query: `aggregation_level=ad` · `time_granularity=daily` · `time_ranges[]` = JSON ของ `{ type: "date_range", since, until, timezone }` · `fields[]` ทีละตัวตามลำดับ `OPENAI_INSIGHT_FIELDS` · `limit` · attribution 3 ตัว · `after` เฉพาะเมื่อส่งมา · วันผิดรูป/`since > until` = throw
- `eventsRequest` body: `{ aggregation_level: "ad", time_granularity: daily ? "daily" : "none", time_ranges: [<JSON string เดียวกัน>], include: ["attributed_events"], event_names: [eventName], attribution_time_basis: "ad_event_time", attribution_window_days: 30, view_through_attribution_window_days: 1, group_by_entity: Boolean(adIds) }` + `entity_ids: adIds` เมื่อมี · `eventName` นอก `OPENAI_LEAD_EVENTS` หรือ `adIds` เป็นอาเรย์ว่าง = throw
- `openAiErrorCode`: 401 `OPENAI_KEY_INVALID` · 403 `OPENAI_NOT_PERMITTED` · 413 `OPENAI_REPORT_TOO_LARGE` · 429 `OPENAI_RATE_LIMIT` · 400 บน `/conversions/insights` `OPENAI_EVENT_UNKNOWN` · ≥ 500 `OPENAI_UNAVAILABLE` · อื่น `OPENAI_ERROR`
- `fetchOpenAi`: `${method} ${path}` ไม่อยู่ใน `OPENAI_ALLOWED` หรือ `url` ไม่ขึ้นต้นด้วย `OPENAI_ADS_BASE + path` → โยน `OPENAI_ENDPOINT_BLOCKED` **โดยไม่เรียก fetch** · header `Authorization: Bearer <apiKey>` · POST ใส่ `Content-Type: application/json` · ลองซ้ำแบบ `fetchSearchStream` ใน `googleAdsReports.js`
- ในไฟล์นี้ (รวมคอมเมนต์) ห้ามมีสตริง `"DELETE"` `"PATCH"` `"PUT"` `/activate` `/pause` `/archive` `/campaigns` `/api_keys` `/ads/` `/ad_groups`

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน**

```js
// tests/openaiAdsReports.test.js (ตัดมาเฉพาะ assertion หลัก)
const range = { since: "2026-12-01", until: "2026-12-07", timezone: "Asia/Bangkok" };
const q = (url) => new URL(url).searchParams;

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

it.each([[401, "/ad_account", "OPENAI_KEY_INVALID"], [403, "/ad_account", "OPENAI_NOT_PERMITTED"], [413, "/conversions/insights", "OPENAI_REPORT_TOO_LARGE"],
  [429, "/ad_account/insights", "OPENAI_RATE_LIMIT"], [400, "/conversions/insights", "OPENAI_EVENT_UNKNOWN"], [400, "/ad_account/insights", "OPENAI_ERROR"],
  [503, "/ad_account/insights", "OPENAI_UNAVAILABLE"]])("openAiErrorCode %i %s → %s", (status, path, code) => expect(openAiErrorCode(status, path)).toBe(code));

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

it("fetchOpenAi ปฏิเสธ endpoint นอกรายการและ host อื่น โดยไม่ยิง", async () => {
  const fetch = vi.fn();
  for (const request of [
    { method: "POST", path: "/ad_account/insights", url: `${OPENAI_ADS_BASE}/ad_account/insights` },
    { method: "GET", path: "/ad_account", url: "https://evil.test/v1/ad_account" },
    { method: "POST", path: "/x", url: `${OPENAI_ADS_BASE}/x` },
  ]) await expect(fetchOpenAi(request, { apiKey: "k", fetch, sleep: async () => {} })).rejects.toMatchObject({ code: "OPENAI_ENDPOINT_BLOCKED" });
  expect(fetch).not.toHaveBeenCalled();
});
```

```js
// tests/openaiReadOnlyContract.test.js
it("อนุญาต 3 endpoint เท่านั้น", () => expect([...OPENAI_ALLOWED]).toEqual(["GET /ad_account", "GET /ad_account/insights", "POST /conversions/insights"]));
it("โมดูลไม่มีคำสั่งเขียน", () => {
  for (const banned of ['"DELETE"', '"PATCH"', '"PUT"', "/activate", "/pause", "/archive", "/campaigns", "/api_keys", "/ads/", "/ad_groups"]) expect(source).not.toContain(banned);
});
it("ไม่มีไฟล์อื่นใต้ supabase/functions ยิง OpenAI Ads เอง", () => {
  expect(allFunctionFiles.filter(([, src]) => src.includes("api.ads.openai.com")).map(([path]) => path)).toEqual(["_shared/openaiAdsReports.js"]);
});
```

- [ ] **Step 2: รันให้แดง** — `npx vitest run tests/openaiAdsReports.test.js tests/openaiReadOnlyContract.test.js` → FAIL (ไม่มีโมดูล)
- [ ] **Step 3: เขียน `openaiAdsReports.js` ตาม Interfaces**
- [ ] **Step 4: รันให้เขียว** — 2 ไฟล์ PASS · `npx vitest run tests/adsLevelContract.test.js` PASS
- [ ] **Step 5: พร้อม commit** — `feat(ads): คำขอและตัวยิง OpenAI Advertiser API แบบอ่านอย่างเดียว`

---

### Task 3: ส่องคำตอบจริง — ด่านที่อาร์ตทำเอง

กติกาเดิมของ repo: ไม่เห็นคำตอบจริง ไม่เขียนตัวแปลง · Task 4 เริ่มไม่ได้จนกว่าด่านนี้ผ่าน

**Files:**
- Create: `scripts/openai-ads/redact.mjs` · `scripts/openai-ads/probe.mjs`
- Test: `tests/openaiProbeRedact.test.js`
- สร้างโดยสคริปต์: `tests/fixtures/openai-ads/{meta,account,insights-ad-daily,events-ad-daily,events-total}.json`

**Interfaces:**
- Consumes: `accountRequest` `insightsRequest` `eventsRequest` `fetchOpenAi` `OPENAI_LEAD_EVENTS` จาก Task 2
- Produces: `createRedactor(): (value: unknown) => unknown` — ตัวเดียวใช้กับทุกไฟล์ ค่าเดิมได้ค่าแทนเดิมเสมอ
  - key ชื่อ `id` `entity_id` หรือลงท้าย `_id` → `<ส่วนก่อน _ ตัวแรก>_<ลำดับ>` (ไม่มี `_` ใช้ `id_<ลำดับ>`)
  - key ชื่อ `name` `ad_title` `ad_copy` หรือลงท้าย `_name` → `"<key> <ลำดับ>"`
  - key ที่มีคำว่า `url` หรือ `link` → `"https://example.test/<ลำดับ>"`
  - ตัวเลข · วันที่ · `event_name` · `timezone` · `currency_code` · `status` ไม่แตะ
- Produces: fixture + `meta.json` = `{ since, until, timezone, days }`

- [ ] **Step 1: เทส redactor ที่ยังไม่ผ่าน**

```js
const redact = createRedactor();
const out = redact({ id: "adacct_9f3kd", name: "TEAMDEE", data: [{ ad_id: "ad_77x", campaign_id: "cmpn_1a", ad_name: "เสื้อทีม A", spend_micros: 219870000, ad_link: "https://teamdee.example/p" }] });
expect(out).toEqual({ id: "adacct_1", name: "name 1", data: [{ ad_id: "ad_1", campaign_id: "cmpn_1", ad_name: "ad_name 1", spend_micros: 219870000, ad_link: "https://example.test/1" }] });
expect(redact({ entity_id: "ad_77x" })).toEqual({ entity_id: "ad_1" });           // ค่าเดิม = ค่าแทนเดิม ข้ามไฟล์
expect(JSON.stringify(redact({ event_name: "lead_created", date: "2026-12-07" }))).toBe('{"event_name":"lead_created","date":"2026-12-07"}');
```

- [ ] **Step 2: รันให้แดง → เขียน `redact.mjs` → รันให้เขียว** — `npx vitest run tests/openaiProbeRedact.test.js`
- [ ] **Step 3: เขียน `probe.mjs`**
  - อ่าน key จาก `process.env.OPENAI_ADS_API_KEY` เท่านั้น ไม่มี = จบด้วยรหัส 1 พร้อมวิธีตั้ง · ห้ามพิมพ์ key
  - รับ `--days N` (ค่าเริ่มต้น 7 · สูงสุด 30) ช่วง = N วันเต็มจบที่เมื่อวานตาม timezone ของบัญชี
  - ลำดับ: บัญชี → insights (ไล่หน้าจนหมด) → เหตุการณ์รายวันของ `lead_created` ด้วย `ad_id` ที่เจอ (ไม่มีโฆษณา = ข้าม) → เหตุการณ์รวม 30 วันทีละชื่อใน `OPENAI_LEAD_EVENTS` (`daily: false` ไม่ส่ง `adIds`)
  - เขียน fixture ที่ผ่าน redactor แล้ว · พิมพ์ตาราง `ชื่อเหตุการณ์ → ยอดรวม 30 วัน` (400 = "บัญชีไม่รู้จัก") · พิมพ์ผลด่านข้อ ก–ค ด้านล่างทีละข้อว่า ผ่าน/ไม่ผ่าน
  - HTTP error: พิมพ์รหัสจาก `openAiErrorCode` กับ status เท่านั้น
- [ ] **Step 4: พร้อม commit** — `chore(ads): สคริปต์ส่องคำตอบ OpenAI Ads + ตัวปิดรหัส`
- [ ] **Step 5: ⛔ ด่านอาร์ต** — อาร์ตสร้าง key ที่ Ads Manager → Settings → General → API Keys แล้วรันในเทอร์มินัลของตัวเอง (agent ไม่รัน):

```bash
read -s "OPENAI_ADS_API_KEY?วาง key แล้วกด Enter: " && export OPENAI_ADS_API_KEY
```

```bash
node scripts/openai-ads/probe.mjs
```

```bash
unset OPENAI_ADS_API_KEY
```

- [ ] **Step 6: ตรวจด่าน (agent อ่าน fixture ที่ปิดรหัสแล้วเท่านั้น)** — ไม่ผ่านข้อใด **หยุด รายงานอาร์ต ไม่เดา** แล้วแก้แผน/สเปกก่อนไปต่อ
  - ก. `account.json` มี `id` `name` `timezone` `currency_code`
  - ข. ทุกแถวใน `insights-ad-daily.json` มี `ad_id` `campaign_id` `ad_group_id` · `start_time` เป็นจำนวนเต็ม · มี `spend_micros` หรือ `spend` · มี `impressions` `clicks` (ไม่มีแถวเลย → ให้อาร์ตรันซ้ำด้วย `--days 30`)
  - ค. แถวใน `events-ad-daily.json` มี `entity_id` · `date` รูป `YYYY-MM-DD` · `attributed_events[]` ที่มี `event_name` กับ `attributed_event_count`
  - ง. อาร์ตดูตารางเหตุการณ์ 30 วันแล้วเคาะ `leadEvent` ของ TEAMDEE (ไม่เคาะ = `lead_created`)
  - จ. `grep -rn "sk-" tests/fixtures/openai-ads` ไม่เจออะไร และไม่มีชื่อแบรนด์จริงในไฟล์
- [ ] **Step 7: พร้อม commit fixture** — `test(ads): fixture คำตอบจริงของ OpenAI Ads (ปิดรหัสแล้ว)`

---

### Task 4: ตัวแปลงแถวและตัวนับเหตุการณ์

**Files:**
- Modify: `supabase/functions/_shared/openaiAdsReports.js`
- Test: `tests/openaiAdsNormalize.test.js`

**Interfaces:**
- Consumes: fixture จาก Task 3 · `todayInTimeZone(date, timeZone)` จาก `metaInsights.js`
- Produces:
  - `accountFromPayload(payload): { id: string, name: string, currency: string, timezone: string, status: string }` — ไม่มี `id` = โยน code `OPENAI_RESPONSE_INVALID` · `currency` = `currency_code` ถ้าเป็น 3 ตัวพิมพ์ใหญ่ ไม่งั้น `"THB"` · `timezone` ว่าง = `"Asia/Bangkok"` · `name` = `name ?? account_name ?? ""`
  - `normalizeOpenAiRow(row, { timezone = "Asia/Bangkok" } = {}): Fact` — `fact_date = todayInTimeZone(new Date(row.start_time * 1000), timezone)` · `spend` = `spend_micros / 1e6` ปัด 4 ตำแหน่ง (ไม่มี micros ใช้ `spend`) · `leads: 0` · ไม่มี `ad_id` หรือ `start_time` ไม่ใช่ตัวเลข = โยน code `OPENAI_ROW_INVALID`
  - `eventCounts(payload, eventName): Map<string, number>` — key `` `${entity_id}|${date}` `` รวม `attributed_event_count` ของชื่อที่ตรง
  - `applyEventCounts(facts, counts): Fact[]` — อาเรย์ใหม่ `leads = counts.get(`${ad_id}|${fact_date}`) ?? 0`

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน**

```js
const t = (iso) => Date.parse(iso) / 1000;
const row = (over = {}) => ({ campaign_id: "cmpn_1", campaign_name: "TD", ad_group_id: "adgrp_1", ad_group_name: "BKK", ad_id: "ad_1", ad_name: "A",
  start_time: t("2026-12-07T00:00:00+07:00"), impressions: 1831, clicks: 49, spend_micros: 219870000, spend: 219.87, reach: null, ...over });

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
it("นับเหตุการณ์: รวมชื่อเดียวกัน · ไม่มี = 0 ไม่ใช่ null", () => {
  const counts = eventCounts({ data: [
    { entity_id: "ad_1", date: "2026-12-07", attributed_events: [{ event_name: "lead_created", attributed_event_count: 2 }, { event_name: "contact_line_clicked", attributed_event_count: 9 }] },
    { entity_id: "ad_1", date: "2026-12-08", attributed_events: [] },
    { entity_id: "ad_2", date: "2026-12-07", attributed_events: [{ event_name: "lead_created", attributed_event_count: 1 }, { event_name: "lead_created", attributed_event_count: 3 }] },
  ] }, "lead_created");
  expect([counts.get("ad_1|2026-12-07"), counts.has("ad_1|2026-12-08"), counts.get("ad_2|2026-12-07")]).toEqual([2, false, 4]);
  const facts = [["ad_1", "2026-12-07"], ["ad_1", "2026-12-08"], ["ad_9", "2026-12-07"]].map(([ad_id, fact_date]) => ({ ad_id, fact_date, leads: 0 }));
  expect(applyEventCounts(facts, counts).map((f) => f.leads)).toEqual([2, 0, 0]);
  expect(eventCounts({}, "lead_created").size).toBe(0);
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
```

- [ ] **Step 2: รันให้แดง** — `npx vitest run tests/openaiAdsNormalize.test.js`
- [ ] **Step 3: เขียน 4 ฟังก์ชันตาม Interfaces**
- [ ] **Step 4: รันให้เขียว** + `npx vitest run tests/adsLevelContract.test.js` PASS (โมดูลมี `level: "ad"` อย่างเดียว)
- [ ] **Step 5: พร้อม commit** — `feat(ads): แปลงแถวและนับเหตุการณ์ pixel ของ OpenAI Ads`

---

### Task 5: ตัวรวมงาน `collectOpenAiFacts`

**Files:**
- Modify: `supabase/functions/_shared/adsSyncJob.js`
- Test: `tests/openaiAdsSync.test.js`

**Interfaces:**
- Consumes: Task 2 + Task 4 · `chunkRange` `dedupeFacts` `summarizeFacts` `syncError` จาก `metaInsights.js`
- Produces:
  - `collectOpenAiFacts({ apiKey, from, to, timezone = "Asia/Bangkok", config = {}, fetch, sleep, chunkDays = 7, maxPages = 50 }): Promise<{ facts, summary }>` — `summary = { ...summarizeFacts(rows), rowsRead, pages, retries, duplicates, leadEvent, coverage }` (`coverage` = ก้อน `coverage` ของคำตอบ insights ล่าสุด หรือ `null`)
  - `API_SYNC_PROVIDERS = ["meta", "google", "openai"]`
  - `emptyResultFilter(provider): string | null` — `"openai"` → `"level.eq.ad,spend.gt.0"` · อื่น `null`
  - `SYNC_PUBLIC_CODES` เพิ่ม: `OPENAI_KEY_INVALID` `OPENAI_NOT_PERMITTED` `OPENAI_RATE_LIMIT` `OPENAI_UNAVAILABLE` `OPENAI_REPORT_TOO_LARGE` `OPENAI_EVENT_UNKNOWN` `OPENAI_ROW_INVALID` `OPENAI_RESPONSE_INVALID` `OPENAI_ERROR` `OPENAI_ENDPOINT_BLOCKED` `TOKEN_PROVIDER_MISMATCH`
  - `syncFailureStatus("OPENAI_KEY_INVALID") === "expired"`

**ลำดับในหนึ่งก้อน (ส่วนที่ลายเซ็นกับเทสไม่บอกเอง):**
1. ไล่หน้า insights: `has_more` จริงต้องมี `last_id` ไม่งั้นโยน `OPENAI_RESPONSE_INVALID` · เกิน `maxPages` โยนรหัสเดียวกัน
2. แปลงทุกแถว · `fact_date` นอกก้อน → `OPENAI_ROW_INVALID`
3. ไม่มีแถว → ไม่ขอเหตุการณ์
4. ขอเหตุการณ์ด้วย `ad_id` ไม่ซ้ำของก้อน · `leadEvent` = `config.leadEvent` ถ้าอยู่ใน `OPENAI_LEAD_EVENTS` ไม่งั้นค่าเริ่มต้น
5. เจอ `OPENAI_REPORT_TOO_LARGE`: ช่วงยาวกว่า 1 วัน → ผ่าครึ่งช่วงวันแล้วขอสองครั้ง · เหลือ 1 วันและ `ad_id` มากกว่า 1 → ผ่าครึ่งรายการ `ad_id` · เหลือ 1 วัน 1 โฆษณา → โยนต่อ
6. error อื่นทุกตัวโยนต่อทันที — ไม่มีการคืนผลครึ่งเดียว

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน** — fetch ปลอมแยกตาม URL (`/ad_account/insights` กับ `/conversions/insights`) · helper: `page(rows, more = false, last = null)` คืน `{ data, has_more, last_id, coverage: { settled_through_hour_utc: "2026-12-08T10" } }` · `events(rows)` · `fail(status)` · `r(date, adId, micros)` สร้างแถว insights ที่ `start_time` = เที่ยงคืน Bangkok ของ `date`

```js
const run = (fetch, over = {}) => collectOpenAiFacts({ apiKey: "K", from: "2026-12-01", to: "2026-12-07", timezone: "Asia/Bangkok", fetch, sleep: async () => {}, ...over });

it("สองหน้า + เหตุการณ์ → leads ลงถูกแถว", async () => {
  // insights: หน้า 1 [r("2026-12-01","ad_1",1e6), r("2026-12-02","ad_1",2e6)] has_more last "p1" → หน้า 2 [r("2026-12-02","ad_2",3e6)]
  // events: [{ entity_id: "ad_1", date: "2026-12-02", attributed_events: [{ event_name: "lead_created", attributed_event_count: 2 }] }]
  const { facts, summary } = await run(fetch);
  expect(facts.map((f) => [f.fact_date, f.ad_id, f.spend, f.leads])).toEqual([["2026-12-01", "ad_1", 1, 0], ["2026-12-02", "ad_1", 2, 2], ["2026-12-02", "ad_2", 3, 0]]);
  expect([summary.pages, summary.rowsRead, summary.leadEvent, summary.coverage]).toEqual([2, 3, "lead_created", { settled_through_hour_utc: "2026-12-08T10" }]);
  expect(new URL(insightCalls[1]).searchParams.get("after")).toBe("p1");
  expect(JSON.parse(eventCalls[0].body).entity_ids).toEqual(["ad_1", "ad_2"]);
});
it("10 วัน = 2 ก้อน (7 + 3)", async () => { /* from 2026-12-01 to 2026-12-10 → time_ranges ของ insights = [01..07], [08..10] */ });
it("บัญชีหยุดยิง: 0 แถว จบสำเร็จ ไม่ขอเหตุการณ์", async () => {
  const { facts, summary } = await run(fetch); expect([facts, summary.rowsRead, eventCalls.length]).toEqual([[], 0, 0]);
});
it("แถวนอกช่วง = รอบล้ม", async () => { /* r("2026-11-30", ...) */ await expect(run(fetch)).rejects.toMatchObject({ code: "OPENAI_ROW_INVALID" }); });
it("413 → ผ่าครึ่งช่วงวันแล้วรวมผล", async () => { /* events ครั้งแรก fail(413) · สองครั้งถัดไปสำเร็จ */ expect(eventCalls.length).toBe(3); });
it("413 จนเหลือ 1 วัน 1 โฆษณา = OPENAI_REPORT_TOO_LARGE", async () => { await expect(run(fetch, { from: "2026-12-07", to: "2026-12-07" })).rejects.toMatchObject({ code: "OPENAI_REPORT_TOO_LARGE" }); });
it("ชื่อเหตุการณ์ไม่ผ่าน = รอบล้ม ไม่คืนยอดครึ่งเดียว", async () => { /* events fail(400) */ await expect(run(fetch)).rejects.toMatchObject({ code: "OPENAI_EVENT_UNKNOWN" }); });
it("แบ่งหน้าไม่จบ = หยุด", async () => {
  await expect(run(noLastId)).rejects.toMatchObject({ code: "OPENAI_RESPONSE_INVALID" });       // has_more true, last_id null
  await expect(run(endless, { maxPages: 3 })).rejects.toMatchObject({ code: "OPENAI_RESPONSE_INVALID" });
  expect(endlessCalls).toBe(3);
});
it("leadEvent จาก config · ค่าแปลกกลับเป็นค่าเริ่มต้น", async () => {
  await run(fetch, { config: { leadEvent: "contact_line_clicked" } }); expect(JSON.parse(eventCalls[0].body).event_names).toEqual(["contact_line_clicked"]);
  await run(fetch2, { config: { leadEvent: "purchase" } });           expect(JSON.parse(eventCalls2[0].body).event_names).toEqual(["lead_created"]);
});
it("รหัสและค่าคงที่", () => {
  expect(API_SYNC_PROVIDERS).toEqual(["meta", "google", "openai"]);
  expect([emptyResultFilter("openai"), emptyResultFilter("meta"), emptyResultFilter("google")]).toEqual(["level.eq.ad,spend.gt.0", null, null]);
  for (const code of ["OPENAI_KEY_INVALID", "OPENAI_EVENT_UNKNOWN", "OPENAI_REPORT_TOO_LARGE", "OPENAI_ENDPOINT_BLOCKED", "TOKEN_PROVIDER_MISMATCH"]) expect(publicSyncCode({ code })).toBe(code);
  expect([syncFailureStatus("OPENAI_KEY_INVALID"), syncFailureStatus("OPENAI_UNAVAILABLE")]).toEqual(["expired", "error"]);
});
```

- [ ] **Step 2: รันให้แดง** — `npx vitest run tests/openaiAdsSync.test.js`
- [ ] **Step 3: เขียน `collectOpenAiFacts` + ค่าคงที่ ตาม Interfaces และลำดับ 6 ข้อ**
- [ ] **Step 4: รันให้เขียว** + `npx vitest run tests/adsSyncJob.test.js tests/googleAdsSync.test.js` PASS (ของเดิมไม่กระทบ)
- [ ] **Step 5: พร้อม commit** — `feat(ads): collectOpenAiFacts — ไล่หน้า · เหตุการณ์ pixel · แบ่งช่วงเมื่อรายงานใหญ่เกิน`

---

### Task 6: `planConnections` รองรับ `openai` และการเลื่อนขั้นจากไฟล์

**Files:**
- Modify: `supabase/functions/_shared/adsConnections.js`
- Test: `tests/adsConnections.test.js` (เพิ่ม describe ใหม่ ไม่แก้เคสเดิม)

**Interfaces:**
- Consumes: `OPENAI_LEAD_EVENTS` `DEFAULT_OPENAI_LEAD_EVENT` `OPENAI_ATTRIBUTION` จาก Task 2
- Produces: `planConnections({ provider, mappings, source, authorizedAccounts, existing, replace = {}, fileSince = {}, today = null }): { upserts, promotions, disable, errors }`
  - `existing[]` ต้องมี `id, provider, brand_id, external_account_id, status, config`
  - `replace`: `{ [brandId]: connectionId }` · `fileSince`: `{ [connectionId]: "YYYY-MM-DD" }` (วันแรกที่มีแถวไฟล์)
  - `promotions[]`: `{ id, ...ฟิลด์เดียวกับแถว upsert }` — ผู้เรียก update ตาม `id`
  - `errors[]`: `{ brandId, accountId, code, candidates? }`
  - Meta/Google: ผลเท่าเดิมทุกตัว + `promotions: []`

**กติกาของ `openai` (ตามลำดับ ต่อหนึ่ง mapping ที่เปิดใช้):**
1. รูปรหัส: `/^[A-Za-z0-9_-]{6,}$/` (รหัสมาจากคำตอบ API ไม่ได้พิมพ์เอง จึงไม่ล็อก prefix)
2. config = `{ leadEvent: <อยู่ใน OPENAI_LEAD_EVENTS ไม่งั้นค่าเริ่มต้น>, attribution: "30d_click_1d_view", backfillDays: <1–180 ไม่งั้น 30> }`
3. มีแถว `openai` รหัสเดียวกันอยู่แล้ว (`same`):
   - `same.config.source === "file"` และ `same.brand_id !== brandId` → error `ACCOUNT_ON_OTHER_BRAND`
   - นอกนั้น → `upserts` (แถวไฟล์จะถูกเลื่อนขั้นเพราะ config ใหม่ไม่มี `source`)
4. ไม่มี `same` และแบรนด์นี้มีแถวไฟล์ `openai` ที่ไม่ disabled (`candidates`):
   - ไม่มี `replace[brandId]` → error `FILE_CONNECTION_EXISTS` พร้อม `candidates: [id...]`
   - `replace[brandId]` ไม่อยู่ใน `candidates` → error `REPLACE_TARGET_INVALID`
   - อยู่ → `promotions`
5. นอกนั้น → `upserts`
6. แถวที่เลื่อนขั้น (ข้อ 3 จากไฟล์ หรือข้อ 4) และมี `fileSince[id]` กับ `today`: `backfillDays = min(180, max(backfillDays, จำนวนวันจาก fileSince ถึง today นับรวมสองปลาย))`

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน**

```js
const oa = [{ authorization_id: "auth-o", external_account_id: "adacct_abc123", account_name: "TEAMDEE ChatGPT", currency: "THB", timezone: "Asia/Bangkok", account_status: null }];
const fileRow = (over = {}) => ({ id: "c-file", provider: "openai", brand_id: "b_td", external_account_id: "adacct_abc123", status: "connected", config: { source: "file" }, ...over });
const plan = (over = {}) => planConnections({ provider: "openai", mappings: { b_td: { accountId: "adacct_abc123", enabled: true } },
  source: { leadEvent: "contact_line_clicked", backfillDays: 30 }, authorizedAccounts: oa, existing: [], today: "2026-12-10", ...over });
const row = { provider: "openai", brand_id: "b_td", external_account_id: "adacct_abc123", account_name: "TEAMDEE ChatGPT", currency: "THB", timezone: "Asia/Bangkok",
  status: "connected", authorization_id: "auth-o", config: { leadEvent: "contact_line_clicked", attribution: "30d_click_1d_view", backfillDays: 30 } };

it("ผูกใหม่", () => expect(plan()).toEqual({ upserts: [row], promotions: [], disable: [], errors: [] }));
it("leadEvent แปลก = ค่าเริ่มต้น", () => expect(plan({ source: { leadEvent: "lead" } }).upserts[0].config.leadEvent).toBe("lead_created"));
it("รหัสตรงแถวไฟล์แบรนด์เดียวกัน = เลื่อนขั้นแถวเดิม ดึงย้อนถึงวันแรกของไฟล์", () => {
  const out = plan({ existing: [fileRow()], fileSince: { "c-file": "2026-10-06" } });
  expect(out.upserts).toEqual([{ ...row, config: { ...row.config, backfillDays: 66 } }]);          // 6 ต.ค. → 10 ธ.ค. นับรวม = 66 วัน
  expect("source" in out.upserts[0].config).toBe(false);
  expect(plan({ existing: [fileRow()], fileSince: { "c-file": "2026-01-01" } }).upserts[0].config.backfillDays).toBe(180);
});
it("รหัสตรงแต่แถวไฟล์อยู่แบรนด์อื่น = หยุด", () => {
  expect(plan({ existing: [fileRow({ brand_id: "b_jk" })] })).toMatchObject({ upserts: [], promotions: [], errors: [{ brandId: "b_td", accountId: "adacct_abc123", code: "ACCOUNT_ON_OTHER_BRAND" }] });
});
it("แบรนด์มีแถวไฟล์รหัสไม่ตรง = หยุดถาม", () => {
  const typo = fileRow({ id: "c-typo", external_account_id: "adacct_typo99" });
  expect(plan({ existing: [typo] }).errors).toEqual([{ brandId: "b_td", accountId: "adacct_abc123", code: "FILE_CONNECTION_EXISTS", candidates: ["c-typo"] }]);
  expect(plan({ existing: [typo], replace: { b_td: "c-typo" }, fileSince: { "c-typo": "2026-11-20" } })).toMatchObject({ upserts: [], errors: [], promotions: [{ id: "c-typo", ...row }] });
  expect(plan({ existing: [typo], replace: { b_td: "c-other" } }).errors[0].code).toBe("REPLACE_TARGET_INVALID");
});
it("แถวไฟล์ไม่ถูกปิดแม้ไม่มี mapping", () => expect(plan({ mappings: {}, existing: [fileRow()] }).disable).toEqual([]));
it("Meta เดิมได้ promotions ว่าง", () => expect(planConnections({ mappings: {}, authorizedAccounts: [], existing: [] }).promotions).toEqual([]));
```

- [ ] **Step 2: รันให้แดง** — `npx vitest run tests/adsConnections.test.js`
- [ ] **Step 3: แก้ `planConnections` ตามกติกา 6 ข้อ** (แยก config ต่อ provider — ของ Meta/Google ไม่แตะ)
- [ ] **Step 4: รันให้เขียว** — ทั้งไฟล์ PASS รวมเคสเดิมทุกตัว
- [ ] **Step 5: พร้อม commit** — `feat(ads): ผูกบัญชี ChatGPT Ads กับแบรนด์ + กติกาเลื่อนขั้นจากบัญชีแบบไฟล์`

---

### Task 7: Migration + rollback (เขียนไฟล์เท่านั้น ยังไม่ apply)

**Files:**
- Create: `supabase/migrations/20261210090000_openai_ads_api.sql` · `src/supabase/migrations/0018_openai_ads_api.sql` (เนื้อหาเหมือนกันทุกไบต์) · `src/supabase/migrations/rollback/0018_down.sql`
- Test: `tests/openaiAdsMigration.test.js`

**เนื้อหา (3 ส่วน เรียงตามนี้):**
1. `ad_provider_authorizations.provider` ยอม `'openai'` — ใช้ท่า DO block เดียวกับที่ `20261008090000_ads_file_import.sql` ทำกับ `ad_connections` (หา check ที่นิยามมีคำว่า provider แล้ว drop) จากนั้น `add constraint ad_provider_authorizations_provider_check check (provider in ('meta','google','tiktok','shopee','openai'))`
2. `ads_replace_daily_facts`:
   - `drop function if exists public.ads_replace_daily_facts(uuid, uuid, text, date, date, jsonb, jsonb);` — ไม่ drop ตัวเก่า PostgREST จะเจอ 2 overload แล้วเลือกไม่ได้
   - สร้างใหม่ 8 พารามิเตอร์: ของเดิม 7 ตัว + `p_supersede_file boolean default false` · body ยกจาก `20260914163737_ads_sync_worker.sql` ทั้งก้อน (`security invoker` · `set search_path = ''`) แล้วแทรกหลัง `insert`:

```sql
  if p_supersede_file then
    with gone as (
      delete from public.ad_daily_facts f
      where f.connection_id = p_connection_id and f.level = 'account' and f.import_batch_id is not null
        and f.fact_date in (select distinct (e->>'fact_date')::date from jsonb_array_elements(p_rows) e)
      returning f.spend
    )
    select count(*), coalesce(sum(spend), 0) into v_gone_rows, v_gone_spend from gone;
  end if;
```

   - `summary` ที่เขียนลง `ad_sync_runs` = `coalesce(p_summary, '{}'::jsonb) || case when p_supersede_file then jsonb_build_object('superseded', jsonb_build_object('rows', v_gone_rows, 'spend', v_gone_spend)) else '{}'::jsonb end`
   - `revoke execute ... from public, anon, authenticated` + `grant execute ... to service_role` บนลายเซ็น 8 ตัว
3. `mkt_ads_import_facts`: `create or replace` body เดิมจาก `20261008090000_ads_file_import.sql` + ต่อจากเช็ค team lead:

```sql
  if not exists (select 1 from public.ad_connections c where c.id = v_connection and c.config->>'source' = 'file') then
    raise exception 'บัญชีนี้ดึงค่าแอดผ่าน API แล้ว นำเข้าไฟล์ไม่ได้' using errcode = '22023';
  end if;
```

Rollback: คืน check เดิม (หมายเหตุหัวไฟล์: ต้องไม่มีแถว `provider = 'openai'` เหลือ) · drop ตัว 8 พารามิเตอร์แล้วสร้างตัว 7 พารามิเตอร์เดิม + grant เดิม · คืน `mkt_ads_import_facts` ไม่มีตัวกัน

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน** (อ่านไฟล์เป็นข้อความ แบบ `adsLevelContract.test.js`)

```js
it("สองสำเนาเหมือนกันทุกไบต์", () => expect(numbered).toBe(timestamped));
it("authorization รับ openai", () => expect(sql).toMatch(/ad_provider_authorizations_provider_check\s+check \(provider in \('meta','google','tiktok','shopee','openai'\)\)/));
it("RPC เขียนยอด: ทิ้งตัวเก่า · flag ปิดเป็นค่าเริ่มต้น · ลบเฉพาะแถวไฟล์ของวันที่มีใน p_rows", () => {
  expect(sql).toContain("drop function if exists public.ads_replace_daily_facts(uuid, uuid, text, date, date, jsonb, jsonb)");
  expect(sql).toContain("p_supersede_file boolean default false");
  expect(sql).toMatch(/f\.level = 'account' and f\.import_batch_id is not null\s+and f\.fact_date in \(select distinct \(e->>'fact_date'\)::date from jsonb_array_elements\(p_rows\) e\)/);
  expect(sql).toContain("jsonb_build_object('superseded'");
  expect(sql).toMatch(/grant execute on function public\.ads_replace_daily_facts\(uuid, uuid, text, date, date, jsonb, jsonb, boolean\) to service_role/);
  expect(sql).not.toMatch(/grant execute on function public\.ads_replace_daily_facts[^;]*to (anon|authenticated)/);
});
it("นำเข้าไฟล์รับเฉพาะบัญชีแบบไฟล์", () => expect(sql).toContain("c.config->>'source' = 'file'"));
it("มี rollback ที่คืนลายเซ็น 7 ตัว", () => expect(down).toContain("drop function if exists public.ads_replace_daily_facts(uuid, uuid, text, date, date, jsonb, jsonb, boolean)"));
```

- [ ] **Step 2: รันให้แดง → เขียน 3 ไฟล์ → รันให้เขียว** — `npx vitest run tests/openaiAdsMigration.test.js tests/adsLevelContract.test.js`
- [ ] **Step 3: พร้อม commit** — `feat(db): migration 0018 — authorization ของ openai · RPC แทนแถวไฟล์ · นำเข้าไฟล์เฉพาะบัญชีแบบไฟล์`
- [ ] **Step 4: ⛔ ห้าม apply** — apply อยู่ใน Task 11 หลังอาร์ตอนุมัติ (ฟังก์ชันเก่าเรียกด้วย 7 ค่ายังทำงานได้กับตัวใหม่ จึง apply ก่อน deploy ฟังก์ชันได้)

---

### Task 8: Edge Functions

**Files:**
- Create: `supabase/functions/_shared/openaiKeyConnect.js` · `supabase/functions/ads-key-connect/index.ts`
- Modify: `supabase/functions/ads-connections/index.ts` · `ads-sync/index.ts` · `ads-cron/index.ts`
- Test: `tests/openaiKeyConnect.test.js` · แก้ `tests/tokenProviderContract.test.js` (เพดานเป็น ≥ 8)

**Interfaces:**
- Consumes: Task 1 (`decryptTokenFor`) · Task 2 · Task 4 (`accountFromPayload`) · Task 5 · Task 6 · `encryptToken` `requireTeamLead` `json` `corsHeaders` จาก `adsOAuth.ts`
- Produces (pure ใน `openaiKeyConnect.js`):
  - `cleanApiKey(raw): string` — ตัดช่องว่างหัวท้าย · ไม่ใช่สตริง / สั้นกว่า 20 / ยาวกว่า 400 / มีช่องว่างข้างใน → โยน code `API_KEY_INVALID`
  - `keyAuthorizationRow({ userId, account, encrypted, now })` → `{ provider: "openai", user_id, provider_user_id: account.id, provider_user_name: account.name, token_ciphertext: encrypted.ciphertext, token_iv: encrypted.iv, scopes: [], expires_at: null, status: "connected", last_verified_at: now }`
  - `keyAuthorizedAccountRow({ authorizationId, account })` → `{ authorization_id, external_account_id: account.id, account_name: account.name, account_status: null, currency: account.currency, timezone: account.timezone }`
- Produces (HTTP): `POST ads-key-connect` body `{ provider: "openai", apiKey }` → 200 `{ account: { id, name, currency, timezone, status }, authorizationId }` · error `{ error: code }`
- Produces (HTTP): `POST ads-connections` รับ `provider: "openai"` และ `replace: { [brandId]: uuid }`

- [ ] **Step 1: เทส pure ที่ยังไม่ผ่าน**

```js
it("cleanApiKey ตัดขอบ และปฏิเสธของที่ไม่ใช่ key", () => {
  expect(cleanApiKey("  abcdefghijklmnopqrstuvwxyz\n")).toBe("abcdefghijklmnopqrstuvwxyz");
  for (const bad of [null, 123, "", "short", "has space inside the key value", "x".repeat(401)])
    expect(() => cleanApiKey(bad)).toThrowError(expect.objectContaining({ code: "API_KEY_INVALID" }));
});
it("แถวที่เก็บไม่มี key ดิบ และบัญชีหยุดอยู่ยังผูกได้", () => {
  const account = { id: "adacct_1", name: "TD", currency: "THB", timezone: "Asia/Bangkok", status: "paused" };
  const auth = keyAuthorizationRow({ userId: "u1", account, encrypted: { ciphertext: "CT", iv: "IV" }, now: "2026-12-10T03:00:00.000Z" });
  expect(auth).toEqual({ provider: "openai", user_id: "u1", provider_user_id: "adacct_1", provider_user_name: "TD", token_ciphertext: "CT", token_iv: "IV",
    scopes: [], expires_at: null, status: "connected", last_verified_at: "2026-12-10T03:00:00.000Z" });
  expect(keyAuthorizedAccountRow({ authorizationId: "a1", account })).toEqual({ authorization_id: "a1", external_account_id: "adacct_1", account_name: "TD", account_status: null, currency: "THB", timezone: "Asia/Bangkok" });
});
```

- [ ] **Step 2: รันให้แดง → เขียน `openaiKeyConnect.js` → รันให้เขียว** — `npx vitest run tests/openaiKeyConnect.test.js`
- [ ] **Step 3: เขียน `ads-key-connect/index.ts`** (โครง handler ตาม `ads-connections/index.ts`)
  - POST เท่านั้น · `requireTeamLead` · `provider !== "openai"` → 400 `PROVIDER_NOT_SUPPORTED`
  - `cleanApiKey` → `fetchOpenAi(accountRequest(), …)` → `accountFromPayload` → `encryptToken` → upsert `ad_provider_authorizations` (`onConflict: "provider,user_id,provider_user_id"` แล้ว select `id`) → upsert `ad_authorized_accounts` (`onConflict: "authorization_id,external_account_id"`)
  - status: `AUTH_REQUIRED` 401 · `TEAM_LEAD_REQUIRED` 403 · `API_KEY_INVALID` `OPENAI_KEY_INVALID` `OPENAI_NOT_PERMITTED` 400 · อื่น 502 (code ที่ไม่อยู่ในรายการ → `KEY_CONNECT_FAILED`)
  - `console.error` พิมพ์ได้แค่รหัส — ห้ามพิมพ์ body ของคำขอ ตัวแปร key หรือ header
- [ ] **Step 4: แก้ `ads-connections/index.ts`**
  - `provider` = `"google"` | `"openai"` | ค่าเริ่มต้น `"meta"`
  - เฉพาะ `openai`: `replace` จาก body (ค่าต้องเป็น UUID) · `fileSince` = วัน `fact_date` แรกสุดใน `ad_daily_facts` ของ connection `openai` แบบไฟล์แต่ละตัว · `today = todayInTimeZone(new Date(), "Asia/Bangkok")`
  - **ตรวจเหตุการณ์ก่อนเขียน** (เฉพาะ `openai`): ต่อหนึ่ง `authorization_id` ในแผน → `decryptTokenFor(auth, "openai")` → `fetchOpenAi(eventsRequest({ since: เมื่อวาน, until: เมื่อวาน, timezone, eventName: config.leadEvent, daily: false }))` · `OPENAI_EVENT_UNKNOWN` → ย้ายแถวของ authorization นั้นไป `errors` ด้วยรหัสนี้ ไม่เขียน · error อื่น → ตอบ 502 ด้วยรหัสนั้น ไม่เขียนอะไรเลย
  - เขียน `promotions` ด้วย `.update(fields).eq("id", id)` ก่อน `upserts`
- [ ] **Step 5: แก้ `ads-sync/index.ts`**
  - provider ที่รับ = `API_SYNC_PROVIDERS` · ทาง `openai`: `collectOpenAiFacts({ apiKey: await decryptTokenFor(authorization, "openai"), from: range.from, to: range.to, timezone: connection.timezone, config, fetch, sleep })`
  - ตัวกันผลว่าง: `const filter = emptyResultFilter(connection.provider)` มีค่า → ต่อ `.or(filter)` เข้ากับ query นับแถวเดิม
  - RPC: เพิ่ม `p_supersede_file: connection.provider === "openai"`
  - ใน `catch`: เงื่อนไขอัปเดตสถานะ connection เพิ่ม `|| code === "OPENAI_KEY_INVALID"`
- [ ] **Step 6: แก้ `ads-cron/index.ts`** — `.in("provider", API_SYNC_PROVIDERS)` (งาน reconcile / creative / snapshot ยังใช้ `metaConnections` เดิม)
- [ ] **Step 7: ตรวจ** — `npm test` ไม่ต่ำกว่าเส้นฐาน + เทสใหม่ทั้งหมดเขียว · `deno check` ผ่านทั้ง `ads-key-connect` `ads-connections` `ads-sync` `ads-cron` · `npx vitest run tests/tokenProviderContract.test.js tests/openaiReadOnlyContract.test.js` PASS
- [ ] **Step 8: พร้อม commit** — `feat(ads): รับ API key ของ ChatGPT Ads · ดึงและเขียนยอดผ่าน ads-sync / ads-cron`
- [ ] **Step 9: ⛔ ห้าม deploy** — deploy อยู่ใน Task 11

---

### Task 9: โมเดลฝั่งหน้าเว็บ

เริ่มหลังงานค้างของเซสชันอื่นใน `apiClient.js` `adsFacts.js` commit แล้ว

**Files:**
- Modify: `src/modules/marketing/ads/adsConnectorContract.js` · `src/modules/marketing/ads/adsFacts.js` · `src/modules/marketing/adsOverview.js` · `src/modules/marketing/ads/adsSyncMessages.js` · `src/modules/marketing/ads/syncOverview.js` · `src/foundation/data/apiClient.js`
- Test: `tests/openaiAdsFrontModel.test.js` (ใหม่) · `tests/adsSyncMessages.test.js` (เพิ่มเคส)

**Interfaces:**
- Produces (`adsConnectorContract.js`):
  - รายการ `openai`: `{ id: "openai", name: "ChatGPT Ads", color: "#10A37F", phase: 2, accountPrefix: "", accountLabel: "Advertiser ID", metrics: ["spend", "impressions", "clicks", "leads"], leadEvents: ["lead_created", "contact_line_clicked", "contact_phone_clicked"], connect: "api_key", doc: "https://developers.openai.com/ads" }` + แก้คอมเมนต์ที่บอกว่าไม่มี API
  - `OPENAI_RESULT_EVENTS = [["lead_created", "Lead (pixel)"], ["contact_line_clicked", "กด LINE"], ["contact_phone_clicked", "กดโทร"]]`
  - `openAiResultLabel(event): string` — ไม่รู้จัก = `"ผลลัพธ์ pixel"`
  - `resultLabelFor(providerId, event): string` — `meta` → `metaResultLabel` · `openai` → `openAiResultLabel` · อื่น → `"ผลลัพธ์"`
- Produces (`adsFacts.js`): การ์ดของ provider `openai` ที่ `level !== "account"` ได้ `resultEvent = connection.config?.leadEvent ?? "lead_created"` และ `resultLabel = openAiResultLabel(resultEvent)` ลงช่องเดียวกับที่ Meta ใช้ · แถวไฟล์ (ระดับบัญชี) เป็น `null` ตามเดิม
- Produces (`adsOverview.js`): `resultLabelOf("ChatGPT Ads")` → `"ผลลัพธ์ pixel"`
- Produces (`syncOverview.js`): `openAiSourceRow({ accounts = [], ready = true, now = Date.now() }): Row | null` — `null` เมื่อไม่มีบัญชี `openai` ที่เชื่อม API · `key: "openai"` · `name: "ค่าแอด ChatGPT Ads"` · `icon: "meta"` · สถานะและคำใช้ชุดเดียวกับ `metaSourceRow` (ไม่มีส่วนตรวจยอด) · บัญชีที่ `errorCode === "OPENAI_KEY_INVALID"` → `hint: "วาง API key ใหม่ในหน้าตั้งค่า"`
- Produces (`apiClient.ads`):
  - `saveConnections(mappings, source, provider = "meta", options = {})` → body `{ mappings, source, provider }` + `replace` เมื่อ `options.replace` มีค่า — **แก้บั๊กเดิม:** ตัวเดิมทิ้งอาร์กิวเมนต์ที่สามที่ `AdsControlCenter` ส่งมา ทำให้ Google ถูกบันทึกเป็น meta
  - `connectKey(provider, apiKey): Promise<{ account, authorizationId }>` → `functions.invoke("ads-key-connect", { body: { provider, apiKey } })` · error สำรอง `KEY_CONNECT_FAILED`
- Produces (`adsSyncMessages.js` — คำตายตัว):

| รหัส | ข้อความ |
|---|---|
| `API_KEY_INVALID` | `key ที่วางไม่ใช่รูปแบบของ API key ตรวจว่าคัดลอกมาครบและไม่มีช่องว่าง` |
| `OPENAI_KEY_INVALID` | `OpenAI ไม่รับ key นี้ (ถูกลบหรือคัดลอกไม่ครบ) สร้าง key ใหม่ใน Ads Manager แล้ววางอีกครั้ง` |
| `OPENAI_NOT_PERMITTED` | `key นี้ไม่มีสิทธิ์อ่านรายงานของบัญชีโฆษณา` |
| `OPENAI_RATE_LIMIT` | `OpenAI จำกัดจำนวนคำขอชั่วคราว ระบบจะลองใหม่ให้เอง` |
| `OPENAI_UNAVAILABLE` | `OpenAI ขัดข้องชั่วคราว ลองใหม่ภายหลัง` |
| `OPENAI_REPORT_TOO_LARGE` | `รายงานช่วงนี้ใหญ่เกินที่ OpenAI ส่งให้ได้ ยอดเดิมยังอยู่ครบ` |
| `OPENAI_EVENT_UNKNOWN` | `OpenAI ไม่รู้จักเหตุการณ์ที่เลือกเป็นผลลัพธ์ เลือกเหตุการณ์อื่นในหน้าตั้งค่า` |
| `OPENAI_ROW_INVALID` `OPENAI_RESPONSE_INVALID` | `ข้อมูลจาก OpenAI ผิดรูป ยังไม่ได้บันทึกยอด` |
| `OPENAI_ERROR` `OPENAI_ENDPOINT_BLOCKED` | `OpenAI ปฏิเสธคำขอ ยังไม่ได้บันทึกยอด` |
| `KEY_CONNECT_FAILED` | `เชื่อมด้วย API key ไม่สำเร็จ ลองใหม่อีกครั้ง` |
| `FILE_CONNECTION_EXISTS` | `แบรนด์นี้มีบัญชีแบบไฟล์อยู่แล้ว เลือกว่าจะใช้ key นี้แทนบัญชีนั้นหรือไม่` |
| `ACCOUNT_ON_OTHER_BRAND` | `บัญชีนี้ผูกอยู่กับแบรนด์อื่นในแบบไฟล์ ตรวจแบรนด์ที่เลือกอีกครั้ง` |
| `REPLACE_TARGET_INVALID` | `บัญชีที่เลือกให้แทนไม่ใช่บัญชีแบบไฟล์ของแบรนด์นี้` |
| `TOKEN_PROVIDER_MISMATCH` | `การเชื่อมต่อไม่ตรงกับช่องทางของบัญชี ต้องเชื่อมใหม่` |

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน**

```js
it("รายการ openai ตรงกับฝั่ง server", () => {
  const openai = ADS_PROVIDERS.find((p) => p.id === "openai");
  expect(openai.leadEvents).toEqual(OPENAI_LEAD_EVENTS);                       // จาก supabase/functions/_shared/openaiAdsReports.js
  expect(openai.metrics).toEqual(["spend", "impressions", "clicks", "leads"]);
  expect(openai.connect).toBe("api_key");
  expect(OPENAI_RESULT_EVENTS.map(([key]) => key)).toEqual(OPENAI_LEAD_EVENTS);
});
it("ป้ายผลลัพธ์", () => {
  expect(["lead_created", "contact_line_clicked", "contact_phone_clicked", "x"].map(openAiResultLabel)).toEqual(["Lead (pixel)", "กด LINE", "กดโทร", "ผลลัพธ์ pixel"]);
  expect(resultLabelFor("openai", "contact_line_clicked")).toBe("กด LINE");
  expect(resultLabelFor("meta", "lead")).toBe(metaResultLabel("lead"));
  expect(resultLabelFor("google", "x")).toBe("ผลลัพธ์");
});
it("saveConnections ส่ง provider และ replace", async () => { /* stub functions.invoke แบบที่เทส apiClient เดิมทำ */
  expect(body).toEqual({ mappings: { b_td: {} }, source: {}, provider: "openai", replace: { b_td: "c-typo" } });
  expect(bodyDefault.provider).toBe("meta"); expect("replace" in bodyDefault).toBe(false);
});
it("openAiSourceRow: ไม่มีบัญชี = null · key ใช้ไม่ได้ = บอกให้วางใหม่", () => {
  expect(openAiSourceRow({ accounts: [] })).toBeNull();
  expect(openAiSourceRow({ accounts: [{ providerId: "meta", connected: true }] })).toBeNull();
  const row = openAiSourceRow({ accounts: [{ providerId: "openai", connected: true, state: "error", errorCode: "OPENAI_KEY_INVALID" }] });
  expect([row.key, row.name, row.state, row.hint]).toEqual(["openai", "ค่าแอด ChatGPT Ads", "bad", "วาง API key ใหม่ในหน้าตั้งค่า"]);
});
```

ใน `tests/adsSyncMessages.test.js`: ทุกรหัสในตารางข้างบน `adsErrorText(code)` ได้ข้อความตรงตัวอักษร
เคสการ์ดจาก `adsFacts`: connection `{ provider: "openai", config: { leadEvent: "contact_line_clicked" } }` + แถว `level: "ad"` → การ์ดมีป้าย `"กด LINE"` · แถว `level: "account"` → ป้ายเป็น `null`

- [ ] **Step 2: รันให้แดง → แก้ 6 ไฟล์ → รันให้เขียว** — `npx vitest run tests/openaiAdsFrontModel.test.js tests/adsSyncMessages.test.js tests/adsConnections.test.js` แล้ว `npm test` + `npm run lint`
- [ ] **Step 3: พร้อม commit** — `feat(ads): โมเดลหน้าเว็บของ ChatGPT Ads API + saveConnections ส่ง provider (แก้ Google ถูกบันทึกเป็น meta)`

---

### Task 10: หน้าจอ

เริ่มหลังงานค้างของเซสชันอื่นใน `AdsControlCenter.jsx` `SyncStatusView.jsx` commit แล้ว
**Skill ที่ต้องใช้ตอนทำ (กติกาของอาร์ต):** ก่อนเขียน `design-with-claude:form-designer` + `design-with-claude:interaction-designer` แล้ว `impeccable` · ข้อความ `design-with-claude:content-strategist` · ก่อนบอกเสร็จ: screenshot 3 ขนาด → `better-interface` → `impeccable` (audit) + `accessibility` → `design-review`

**Files:**
- Create: `src/modules/marketing/ads/ApiKeyDialog.jsx`
- Modify: `src/modules/marketing/ads/AdsControlCenter.jsx` (`Connections` + ลูปบันทึกใน `AdsControlCenter`) · `src/modules/marketing/ads/SyncStatusView.jsx`
- Test: `tests/apiKeyDialog.component.test.jsx` (ใหม่) · `tests/adsControlCenter.component.test.jsx` (เพิ่มเคส)

**Interfaces:**
- Consumes: Task 9 ทั้งหมด
- Produces: `ApiKeyDialog({ providerName, onClose, onConnected, connectFn })` — `connectFn(apiKey) → Promise<{ account }>` · โครง dialog / focus / Escape ตาม `FileAccountDialog.jsx`

**พฤติกรรมที่ต้องได้:**
- `ApiKeyDialog`: ช่องเดียว `type="password"` `autoComplete="off"` `spellCheck={false}` ป้าย "API key" · ปุ่ม "ตรวจและเชื่อม" กดไม่ได้เมื่อช่องว่างหรือกำลังส่ง · สำเร็จ → **ล้างค่าในช่องทันที** แล้วโชว์ `ชื่อบัญชี · สกุลเงิน · timezone` พร้อมปุ่ม "ใช้บัญชีนี้" (`onConnected(account)`) · ไม่สำเร็จ → `adsErrorText(error)` ใน `role="alert"` ค่าในช่องยังอยู่ให้แก้ · ไม่มีที่ไหนแสดง key กลับ
- คำตายตัว: หัวเรื่อง `เชื่อม ChatGPT Ads ด้วย API key` · คำอธิบาย `สร้าง key ได้ที่ Ads Manager → Settings → General → API Keys · key นี้สั่งหยุดแคมเปญได้ ระบบจึงเก็บแบบเข้ารหัสและใช้อ่านรายงานอย่างเดียว`
- `AdsControlCenter.jsx`:
  - `READY_SOURCES` เพิ่ม `"openai"` · `SOURCE_DETAILS.openai = "ค่าแอด · การแสดงผล · คลิก · ผลลัพธ์ pixel"`
  - `KEY_PROVIDERS = new Set(["openai"])` · `LINKED_PROVIDERS = new Set([...OAUTH_PROVIDERS, ...KEY_PROVIDERS])` ใช้แทน `OAUTH_PROVIDERS` ใน 3 ที่: effect โหลดสถานะ · ตัวแปร `oauthSource` (ตัวเลือกบัญชี) · ลูปบันทึก — ปุ่มเชื่อมของ key provider เปิด `ApiKeyDialog` แทนการ redirect (`connectFn={(key) => apiClient.ads.connectKey("openai", key)}`) แล้ว `loadOAuth("openai")` หลังสำเร็จ
  - ช่อง "ผลลัพธ์ที่ใช้วัด" ใช้ `resultLabelFor(sourceId, event)` · ช่อง Attribution ของ `openai` เป็นข้อความอ่านอย่างเดียว `คลิก 30 วัน + เห็น 1 วัน`
  - ลูปบันทึก: `saveConnections(rows, source, providerId, { replace })` · แถวที่ได้ `FILE_CONNECTION_EXISTS` แสดงปุ่ม `ใช้ key นี้แทนบัญชีแบบไฟล์เดิม` → ใส่ `replace[brandId] = candidates[0]` (มีหลายตัวให้เลือกจากรายการ) แล้วบันทึกซ้ำ
  - กล่องยืนยันตัดการเชื่อมของ `openai`: `ระบบจะลบ key ที่เก็บไว้และหยุดดึงค่าแอดของบัญชีนี้ · ถ้าไม่ใช้ key นี้แล้วให้ลบใน Ads Manager ด้วย` · เรียก `disconnectOAuth(id, false)`
- `SyncStatusView.jsx`:
  - `syncable` = บัญชีที่เชื่อมแล้วของ `meta` และ `openai` · ขั้น Creative วนเฉพาะ `meta`
  - `rows.openai = openAiSourceRow(...)` แสดงในกลุ่ม "ค่าโฆษณา" เมื่อไม่เป็น `null`
  - การ์ดนำเข้าไฟล์: คำรอง `สำหรับบัญชีที่ยังไม่ได้เชื่อม API — อัปไฟล์รายงานจาก Ads Manager` · ลบคอมเมนต์ที่บอกว่า ChatGPT ไม่มี API

- [ ] **Step 1: เขียนเทสที่ยังไม่ผ่าน**

```jsx
// tests/apiKeyDialog.component.test.jsx
const open = (connectFn) => render(<ApiKeyDialog providerName="ChatGPT Ads" onClose={vi.fn()} onConnected={onConnected} connectFn={connectFn} />);
const input = () => screen.getByLabelText("API key");

it("ช่องเป็นแบบรหัสผ่าน และปุ่มกดไม่ได้ตอนว่าง", () => {
  open(vi.fn()); expect(input().type).toBe("password"); expect(input().autocomplete).toBe("off");
  expect(screen.getByRole("button", { name: "ตรวจและเชื่อม" }).disabled).toBe(true);
});
it("สำเร็จ: ล้างช่อง โชว์บัญชี ไม่แสดง key ที่ไหน", async () => {
  const connectFn = vi.fn(async () => ({ account: { id: "adacct_1", name: "TEAMDEE", currency: "THB", timezone: "Asia/Bangkok", status: "active" } }));
  open(connectFn); fireEvent.change(input(), { target: { value: "  KEY-SECRET-0123456789  " } });
  fireEvent.click(screen.getByRole("button", { name: "ตรวจและเชื่อม" }));
  await screen.findByText(/TEAMDEE/);
  expect(connectFn).toHaveBeenCalledWith("KEY-SECRET-0123456789");
  expect(document.body.innerHTML).not.toContain("KEY-SECRET");
  fireEvent.click(screen.getByRole("button", { name: "ใช้บัญชีนี้" }));
  expect(onConnected).toHaveBeenCalledWith(expect.objectContaining({ id: "adacct_1" }));
});
it("key ผิด: ข้อความไทยใน alert ช่องยังแก้ได้", async () => {
  open(vi.fn(async () => { throw Object.assign(new Error("OPENAI_KEY_INVALID"), { code: "OPENAI_KEY_INVALID" }); }));
  fireEvent.change(input(), { target: { value: "KEY-SECRET-0123456789" } });
  fireEvent.click(screen.getByRole("button", { name: "ตรวจและเชื่อม" }));
  expect((await screen.findByRole("alert")).textContent).toContain("OpenAI ไม่รับ key นี้");
  expect(input().value).toBe("KEY-SECRET-0123456789");
});
it("Escape ปิด", () => { open(vi.fn()); fireEvent.keyDown(document, { key: "Escape" }); expect(onClose).toHaveBeenCalled(); });
```

ใน `tests/adsControlCenter.component.test.jsx`: การ์ด ChatGPT Ads อยู่ในกลุ่ม "เชื่อมได้แล้ว" · เลือกแล้วเห็นปุ่มที่เปิด dialog หัวเรื่อง `เชื่อม ChatGPT Ads ด้วย API key` · บันทึกแล้ว stub `saveConnections` ถูกเรียกด้วยอาร์กิวเมนต์ที่สาม `"openai"`

- [ ] **Step 2: รันให้แดง → เขียน component และแก้ 2 หน้า → รันให้เขียว** — `npx vitest run tests/apiKeyDialog.component.test.jsx tests/adsControlCenter.component.test.jsx tests/syncStatusView.component.test.jsx` แล้ว `npm test` + `npm run lint`
- [ ] **Step 3: ตรวจ UI ตาม skill** — เปิด dev server (preview tool · โหมดเดโม) ถ่ายหน้าตั้งค่าตอนเปิด dialog ที่ 375 / 768 / 1280 px → รัน skill ตรวจตามหัว task → แก้ที่เจอ → แนบภาพในรายงาน
- [ ] **Step 4: พร้อม commit** — `feat(ads): เชื่อม ChatGPT Ads ด้วย API key จากหน้าตั้งค่า + สถานะและปุ่มดึงในหน้า Sync`

---

### Task 11: ขึ้นของจริง · หลักฐาน · เอกสาร

ทุกข้อที่มี ⛔ = ถามอาร์ตก่อนลงมือ (จะทำอะไร · กระทบอะไร · ทางเลือกอื่น) แล้วรอคำตอบ

- [ ] **Step 1:** `/code-review` ทั้ง branch + `/security-review` (แตะที่เก็บ credential) → แก้ที่เจอ → `npm test` `npm run lint` `deno check` ทุกฟังก์ชันที่แตะ
- [ ] **Step 2: ⛔ apply migration 0018** — กระทบ: RPC เขียนยอดของ Meta/Google ถูกสร้างใหม่ (พฤติกรรมเดิมเมื่อไม่ส่ง flag) · ถอยได้ด้วย `0018_down.sql` · ทางเลือก: อาร์ตรันเองใน SQL Editor
- [ ] **Step 3: ⛔ deploy Edge Functions** — ใหม่ `ads-key-connect` · แก้ `ads-connections` `ads-sync` `ads-cron` `ads-snapshot` `ads-oauth-disconnect` `ads-creatives` `ads-preview` `ads-reconcile` · ตั้งค่า JWT เหมือน `ads-connections`
- [ ] **Step 4: ⛔ ปล่อยหน้าเว็บ** — ใช้ skill `/release`
- [ ] **Step 5: อาร์ตเชื่อมจริง** — หน้าตั้งค่า → ChatGPT Ads → วาง key → เลือกบัญชีให้ TEAMDEE + เหตุการณ์ที่เคาะไว้ → บันทึก (ระบบถามเรื่องแทนบัญชีไฟล์ก็ตอบตรงนั้น) → หน้า Sync กด "ดึงค่าแอด"
- [ ] **Step 6: เก็บหลักฐาน** (ไม่มีครบ 4 ข้อ = ยังไม่เสร็จ)
  - ก. ประวัติในหน้า Sync: รอบของบัญชี ChatGPT Ads สำเร็จ ไม่มีวันขาด
  - ข. ยอดค่าแอด 7 วันเต็มล่าสุดในหน้าแคมเปญ = ยอดใน Ads Manager ช่วงเดียวกัน ตรงถึงหลักบาท (อาร์ตอ่านฝั่ง Ads Manager)
  - ค. หน้าแคมเปญเห็นแคมเปญ / ad group / โฆษณาของ ChatGPT Ads พร้อม impressions · clicks · ป้ายผลลัพธ์ตามเหตุการณ์ที่เลือก
  - ง. ⛔ (ต้องอ่านฐาน) `summary.superseded` ของรอบเลื่อนขั้น: จำนวนแถวไฟล์ที่ถูกแทนและยอดรวม เทียบกับยอด API ของวันเดียวกัน · วันที่ไฟล์มียอดแต่ API ไม่มีแถว แถวไฟล์ยังอยู่
- [ ] **Step 7: เอกสาร**
  - `docs/ADS-DATA-INTEGRATION.md`: ChatGPT Ads เข้าทาง API (ระดับ `ad`) · บัญชีหนึ่งป้อนทางเดียว · `leads` ของ `openai` คือเหตุการณ์ pixel
  - `CONTEXT.md`: เพิ่มคำ **ChatGPT result** — จำนวนเหตุการณ์ pixel ที่เลือกต่อบัญชี ตาม attribution คลิก 30 วัน + เห็น 1 วัน ไม่ใช่ Lead ที่เซลล์คัด
  - ท้าย `docs/superpowers/specs/2026-10-08-ads-multi-provider-import-design.md`: หมายเหตุ "เปลี่ยนทิศ 10 ธ.ค." ชี้มาสเปกใหม่
  - ร่างข้อความถึง SSB PLATFORM ให้อาร์ตส่ง: `provider openai ใน ad_daily_facts เปลี่ยนจากแถว level='account' (นำเข้าไฟล์) เป็น level='ad' (ดึงจาก API) ตั้งแต่ <วันที่> · ยังอยู่ในข้อตกลง level in ('ad','account') · วันที่ API มีข้อมูลจะไม่มีแถว account ของ connection เดียวกันอีก ยอดรวมรายวันเท่าเดิม`
- [ ] **Step 8:** ถ้า key ที่ใช้ส่องใน Task 3 เป็นคนละตัวกับที่วางในระบบ → อาร์ตลบตัวส่องใน Ads Manager ให้เหลือ key ใช้งานตัวเดียว
- [ ] **Step 9: พร้อม commit** — `docs(ads): ChatGPT Ads ดึงผ่าน API — สัญญาข้อมูล · คำศัพท์ · หมายเหตุสเปกเดิม`
