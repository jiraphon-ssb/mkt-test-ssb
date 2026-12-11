# หน้า Optimize แอด — แผนลงมือ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** หน้า `/mkt/optimize` บอกต่อแคมเปญ Meta ว่าควร เพิ่มงบ / ลดงบ / ปิด / คงไว้ / รอข้อมูล พร้อมงบใหม่ต่อวัน โดยใช้งบจริงจาก Meta + ค่าแอดจริง และวัดผลหลังทีมปรับงบ

**Architecture:** `ads-sync` ดึงงบระดับแคมเปญ + ความถี่ 7 วัน + สถานะเรียนรู้ เก็บ snapshot (เฉพาะเมื่อเปลี่ยน) ลงตารางใหม่ `ad_campaign_budgets` · หน้าเว็บโหลด snapshot แล้วตัดสินด้วย pure function ที่ต่อยอดจาก `campaignDecision` เดิม (ตัวตัดสินชุดเดียวกับหน้าแคมเปญ) · เว็บอ่านอย่างเดียว ไม่เปลี่ยนอะไรใน Meta

**Tech Stack:** React 19 + Vite · vitest (jsdom สำหรับ component) · Supabase Postgres + Edge Functions (Deno) · Meta Graph API (`ads_read`)

**Spec:** `docs/superpowers/specs/2026-12-11-ads-optimize-design.md` (อนุมัติ 11 ธ.ค.) · คลังไอเดีย `docs/superpowers/specs/2026-12-11-ads-optimize-ideas.md`

## Global Constraints

- **git:** ไม่ commit / push เอง — ทุกขั้น "Commit" ในแผนนี้ = รายงานว่าพร้อม commit พร้อมข้อความ conventional commit แล้วรออาร์ตสั่ง
- **Supabase:** ก่อนแตะ migration / Edge Function (แม้แค่เขียนไฟล์ในเครื่อง) ต้องผ่าน Gate ที่ระบุ — บอก จะทำอะไร · กระทบอะไร · ทางเลือก แล้วรอคำตอบ · apply migration / deploy = อาร์ตทำเอง
- **เว็บไม่เปลี่ยนงบ/ปิดแอดใน Meta** — ไม่มีปุ่มใดยิงคำขอเขียนไป Meta · สิทธิ์คง `ads_read`
- **ภาษา UI:** ไทย · คำตัดสินใช้ `DECISION_LABEL` กลาง + คำใหม่ใน `glossary.js` เท่านั้น: `increase: "เพิ่มงบ"` · `decrease: "ลดงบ"` · `pause: "ปิด"` · `keep: "คงไว้"` · `wait: "รอข้อมูล"` (มีอยู่แล้ว) · `move: "ย้ายงบ"` · `learning: "กำลังเรียนรู้"`
- **เหตุผลเพิ่มงบจาก CPL ต้องมีคำว่า:** `ตัดสินจากต้นทุนต่อแชท — ยังไม่รู้ยอดขายของแคมเปญนี้`
- **UI:** ธีมมืดเดิม · `.mkt-root` scope · ใช้ `MktSelect` ไม่ใช้ `<select>` ดิบ · ไม่ใช้ emoji เป็นไอคอน (lucide-react) · เดสก์ท็อปก่อน แต่ 375px ไม่ล้นจอ
- **เงิน:** แสดงทศนิยม 2 ตำแหน่งแบบตัด (`fmtMoney`) · งบใหม่ปัดหลักสิบ (เพิ่ม = ปัดขึ้น · ลด = ปัดลง) · ไม่ต่ำกว่า `min_daily_budget` ของบัญชี (ค่าเริ่ม ฿34.16)
- **Meta หน่วยเงิน:** `daily_budget` / `lifetime_budget` / `budget_remaining` จาก Graph เป็นหน่วยย่อย → ÷ 100 สำหรับ THB (ใช้ `currency_offset` ถ้ามี ไม่มี = 100)
- **ข้อมูล join ด้วย `campaign_id`** ไม่ใช่ชื่อแคมเปญ (ชื่อเปลี่ยนได้)

## Review Focus

1. บัญชีแบบไฟล์ / ยังไม่เคย sync งบ → ต้องเห็น "ยังไม่มีงบจาก Meta — ดึงในรอบ sync ถัดไป" ไม่ใช่งบ ฿0 หรือคำแนะนำปิด → เทสใน Task 6
2. แคมเปญงบตลอดแคมเปญที่ไม่มีวันจบ → คำตัดสินอย่างเดียว ไม่มีตัวเลขงบ → เทสใน Task 4
3. แคมเปญที่ตั้งงบที่ชุดโฆษณา (`budget_level = adset`) → "งบตั้งที่ชุดโฆษณา — ยังไม่รองรับ" ไม่เดาตัวเลข → เทสใน Task 1 + Task 4
4. sync วันนี้ล้ม snapshot เก่า → หัวหน้าบอก "งบ ณ <วันเวลา>" ตามจริง ไม่ทำเหมือนสด → เทสใน Task 6
5. แคมเปญถูกเปลี่ยนชื่อใน Meta → ยังจับคู่ค่าแอดกับงบได้ (join ด้วย id) → เทสใน Task 3

---

## Gate S1 — ขออนุมัติเขียนโค้ดฝั่ง Supabase ในเครื่อง (ก่อน Task 1)

บอกอาร์ต: จะเขียน (ยังไม่ apply/deploy) `supabase/functions/_shared/metaBudgets.js` · migration `ad_campaign_budgets` + rollback · แก้ `supabase/functions/ads-sync/index.ts` · กระทบ: ไม่มีอะไรเปลี่ยนในฐานข้อมูลจริงจนกว่าจะ apply/deploy · ทางเลือก: ทำฝั่งเว็บก่อนด้วยข้อมูลจำลอง (Task 4–8) แล้วค่อยทำฝั่ง Supabase · **รอคำตอบ**

### Task 1: ตัวแปลงงบจาก Meta (pure · ใช้ทั้ง Deno และเว็บ)

**Files:**
- Create: `supabase/functions/_shared/metaBudgets.js`
- Create: `tests/metaBudgets.test.js`
- Create: `tests/fixtures/meta-budgets/campaigns.json` · `tests/fixtures/meta-budgets/adsets.json` (ตัวเลขจากสเปกข้อ 3 · id ปลอม)

**Interfaces:**
- Produces:
  - `buildCampaignBudgetUrl({ version, accountId }) -> URL` — fields: `id,name,status,effective_status,daily_budget,lifetime_budget,budget_remaining,start_time,stop_time,insights.date_preset(last_7d){reach,frequency}` · `effective_status=["ACTIVE","PAUSED"]` · `limit=200`
  - `buildAdsetLearningUrl({ version, accountId }) -> URL` — fields: `campaign_id,effective_status,learning_stage_info` · `effective_status=["ACTIVE"]` · `limit=200`
  - `normalizeCampaignBudgets({ campaigns, adsets, currencyOffset = 100, observedAt }) -> BudgetRow[]`
  - `BudgetRow = { campaign_id, campaign_name, status, effective_status, budget_level: "campaign"|"adset", daily_budget: number|null, lifetime_budget: number|null, budget_remaining: number|null, start_time, stop_time, reach_7d: number|null, frequency_7d: number|null, learning: boolean, observed_at }`
  - `budgetChanged(prev: BudgetRow|null, next: BudgetRow) -> boolean` — เทียบ `status, effective_status, budget_level, daily_budget, lifetime_budget, stop_time, learning` (ไม่เทียบ reach/frequency/budget_remaining เพราะเปลี่ยนทุกวัน)
  - `META_BUDGET_FIELDS_VERSION = 1`

- [ ] **Step 1: เขียนเทสที่ล้ม** — `tests/metaBudgets.test.js`
  - `"แปลงหน่วยย่อย ÷ 100 · งบระดับแคมเปญ"`: fixture แคมเปญ `daily_budget: "50000"` → `daily_budget === 500` · `budget_level === "campaign"`
  - `"ไม่มีงบทั้งสองแบบ = งบอยู่ที่ชุดโฆษณา"`: `daily_budget` และ `lifetime_budget` ไม่มี → `budget_level === "adset"` · `daily_budget === null`
  - `"ความถี่ 7 วันมาจาก insights ของแคมเปญ"`: `insights.data[0].frequency: "4.970872"` → `frequency_7d ≈ 4.97` · ไม่มี insights → `null`
  - `"learning = มีชุดโฆษณาที่เปิดอยู่ status LEARNING"`: adsets ของแคมเปญ A มี `learning_stage_info.status: "LEARNING"` → A `learning === true` · B (`"SUCCESS"`) → `false`
  - `"budgetChanged: งบเปลี่ยน = true · ความถี่เปลี่ยนอย่างเดียว = false · ไม่มีของเก่า = true"`
  - `"URL: fields ครบ · กรองสถานะ · version ผิดรูปแบบ = โยน GRAPH_VERSION_INVALID · accountId ไม่ใช่ตัวเลข = โยน ACCOUNT_ID_INVALID"`
- [ ] **Step 2:** `npx vitest run tests/metaBudgets.test.js` → FAIL (module not found)
- [ ] **Step 3:** เขียน `metaBudgets.js` ตาม Interfaces · ใช้ `syncError` จาก `./metaInsights.js` แบบเดียวกับ `buildAdPreviewUrl` ใน `metaCreative.js` · accountId รับทั้ง `act_123` และ `123`
- [ ] **Step 4:** รันเทส → PASS
- [ ] **Step 5:** รายงานพร้อม commit: `feat(ads): ตัวแปลงงบแคมเปญจาก Meta (งบ · ความถี่ 7 วัน · สถานะเรียนรู้)`

### Task 2: migration `ad_campaign_budgets`

**Files:**
- Create: `supabase/migrations/20261211090000_ad_campaign_budgets.sql`
- Create: `src/supabase/migrations/0019_ad_campaign_budgets.sql` (สำเนาเดียวกันทุกไบต์ — ตามแบบ 0018) — ⚠ เช็กก่อนว่าเลข 0019 ว่าง (สรุปงานก่อนหน้าพูดถึง "migration history repair 0018/0019") ถ้าไม่ว่างใช้เลขถัดไป
- Create: `src/supabase/migrations/rollback/0019_down.sql`
- Create: `tests/adCampaignBudgetsMigration.test.js` (อ่านไฟล์เป็นข้อความ แบบ `tests/openaiAdsMigration.test.js`)

**Interfaces:**
- Produces: ตาราง `public.ad_campaign_budgets` — คอลัมน์ตาม `BudgetRow` (Task 1) + `id uuid pk default gen_random_uuid()` · `connection_id uuid not null references ad_connections(id) on delete cascade` · `campaign_id text not null` · `daily_budget / lifetime_budget / budget_remaining numeric(14,2)` · `reach_7d bigint` · `frequency_7d numeric(8,4)` · `learning boolean not null default false` · `budget_level text not null check (budget_level in ('campaign','adset'))` · `observed_at timestamptz not null default now()` · unique (`connection_id`, `campaign_id`, `observed_at`) · index (`connection_id`, `campaign_id`, `observed_at desc`)
- RLS: `enable row level security` · `create policy ad_campaign_budgets_read on ... for select to authenticated using (true)` (เท่ากับ `ads_facts_read`) · `grant select ... to authenticated` · `grant select, insert ... to service_role` · ไม่มี grant insert/update/delete ให้ authenticated/anon

- [ ] **Step 1: เทสที่ล้ม** — `"สองสำเนาเหมือนกันทุกไบต์"` · `"มี unique (connection_id, campaign_id, observed_at)"` · `"RLS เปิด + policy อ่านอย่างเดียวของ authenticated"` · `"ไม่ grant เขียนให้ authenticated/anon"` (regex `/grant[^;]*(insert|update|delete)[^;]*to (anon|authenticated)/` ต้องไม่เจอ) · `"rollback drop table if exists public.ad_campaign_budgets"`
- [ ] **Step 2:** รัน → FAIL (ไฟล์ไม่มี)
- [ ] **Step 3:** เขียน migration + rollback (ใช้ skill `supabase-postgres-best-practices` ตรวจ index FK)
- [ ] **Step 4:** รัน → PASS
- [ ] **Step 5:** รายงานพร้อม commit: `feat(db): ตาราง ad_campaign_budgets เก็บประวัติงบแคมเปญจาก Meta (ยังไม่ apply)`

### Task 3: `ads-sync` เก็บ snapshot งบ

**Files:**
- Create: `supabase/functions/_shared/adsBudgetSync.js` (ตรรกะที่เทสได้ แยกจาก index.ts)
- Modify: `supabase/functions/ads-sync/index.ts` (กิ่ง `connection.provider === "meta"` ราวบรรทัด 86–124 — เรียกหลังเขียนค่าแอดสำเร็จ)
- Create: `tests/adsBudgetSync.test.js`

**Interfaces:**
- Consumes: Task 1 ทั้งหมด · `fetchAllPages`, `fetchGraphJson` จาก `_shared/metaInsights.js`
- Produces: `syncCampaignBudgets({ db, connection, token, version, fetch, sleep, now }) -> { written: number, unchanged: number, error: string|null }`
  - ดึง 2 URL (ไล่หน้า) → normalize → อ่านแถวล่าสุดต่อ `campaign_id` ของ connection นี้ → insert เฉพาะที่ `budgetChanged` (หรือยังไม่เคยมี) · แถวที่ไม่เปลี่ยนไม่เขียน แต่ **อัปเดตความถี่ล่าสุด** ไม่ได้ → ตัดสินใจ: แถวไม่เปลี่ยน + ความถี่ต่างจากแถวล่าสุด ≥ 0.05 → insert แถวใหม่ (ความถี่ต้องสดทุกวันสำหรับ ข2/ก5)
  - error ใดๆ → คืน `error: publicSyncCode(e, "BUDGET_SYNC_FAILED")` · **ห้ามโยน** (sync ค่าแอดต้องสำเร็จต่อ)
- `ads-sync` ใส่ผลลง summary ของรอบ: `summary.budgets = { written, unchanged, error }`

- [ ] **Step 1: เทสที่ล้ม** (db ปลอม + fetch ปลอม)
  - `"แคมเปญใหม่ = เขียน · งบเท่าเดิมความถี่เท่าเดิม = ไม่เขียน · งบเปลี่ยน = เขียน"`
  - `"ความถี่ขยับ ≥ 0.05 = เขียนแถวใหม่"`
  - `"Meta ตอบ error = คืน error code ไม่โยน และไม่เขียนอะไร"`
  - `"แคมเปญเปลี่ยนชื่อ id เดิม = ถือเป็นแคมเปญเดิม"` (Review Focus 5)
- [ ] **Step 2:** รัน → FAIL
- [ ] **Step 3:** เขียน `adsBudgetSync.js` + เรียกใน `ads-sync/index.ts` · เพิ่ม `BUDGET_SYNC_FAILED` ใน `SYNC_PUBLIC_CODES`
- [ ] **Step 4:** รัน `npx vitest run tests/adsBudgetSync.test.js tests/adsSync*.test.js` → PASS · `deno check supabase/functions/ads-sync/index.ts` (ถ้ามี deno) ไม่มี error
- [ ] **Step 5:** รายงานพร้อม commit: `feat(ads-sync): เก็บ snapshot งบแคมเปญ Meta ทุกรอบ sync (ล้มไม่กระทบค่าแอด)`

### Task 4: ตัวตัดสิน Optimize + หน้าแคมเปญใช้ตัวเดียวกัน

**Files:**
- Create: `src/modules/marketing/optimize/optimizeModel.js`
- Create: `tests/optimizeModel.test.js` (fixture = สเปกข้อ 3: 4 แคมเปญ JK1 เป็นการ์ดรายวัน 7 วัน + snapshot)
- Modify: `src/modules/marketing/adsCampaigns.js` — `decideCampaign` กิ่ง `!roasFromMeta` (บรรทัด "CPL อยู่ในเกณฑ์ · ยังไม่มียอดขายรายแคมเปญ จึงยังไม่แนะนำสเกล" และกิ่ง `good`) ให้ `cplRatio <= rules.optimize.increaseBelow` (0.7) → `scale` พร้อม why ตาม Global Constraints
- Modify: `src/modules/marketing/ads/glossary.js` — คำใหม่ตาม Global Constraints
- Modify: tests ของหน้าแคมเปญที่ล็อกพฤติกรรมเดิม (`tests/campaignsModel.test.js` · `tests/actionGroups.test.js` ถ้าเจอ) — แก้แบบตั้งใจ ใส่ comment อ้างสเปก

**Interfaces:**
- Consumes: `campaignRows(...)` และ `campaignDecision(row, targets, rules, opts)` จาก `adsCampaigns.js` · `budgetPace` จาก `adsOverview.js` · `BudgetRow` (Task 1)
- Produces:
  - `OPTIMIZE_RULES = { windowDays: 7, increaseBelow: 0.7, decreaseAbove: 1.5, pauseAbove: 2.5, increaseStep: 0.2, decreaseStep: 0.4, minUtilization: 0.9, roasRiseMin: 0.1, roasRiseMinPurchases: 2, confidentResults: 30, minDailyBudget: 34.16, freshFrequencyShare: 0.8 }`
  - `latestBudgets(snapshots: BudgetRow[]) -> Map<campaign_id, BudgetRow>`
  - `optimizeDecision(row, { budget: BudgetRow|null, pace, rules, roasTrend }) -> Decision`
  - `Decision = { action: "increase"|"decrease"|"pause"|"keep"|"wait"|"learning"|"unsupported"|"nobudget", label, budgetNow: number|null, budgetNext: number|null, why: string[], note: string|null, confidence: "high"|"ok"|"low", roasUp: boolean, base: <campaignDecision tag> }`
  - `optimizeRows(cards, range, { brands, adBudgets, snapshots, today, dataThrough, rules }) -> OptimizeRow[]` (row จาก `campaignRows` + `campaignId` + `decision`) — เรียงตาม ปิด → ลด → เพิ่ม (ROAS ขึ้นก่อน) → คงไว้/กำลังเรียนรู้ → รอข้อมูล/ไม่มีงบ · ในกลุ่มเรียงค่าแอดมาก→น้อย

ลำดับในตัวตัดสิน (ต่อจาก `campaignDecision` = แหล่งเดียวของ ดี/แย่):
1. ไม่มี snapshot → `nobudget` · `budget_level === "adset"` → `unsupported`
2. base `wait` → `wait` · base `stop` → `pause` (budgetNext 0)
3. base `fix`/`stop` ที่มาจาก `cplRatio >= decreaseAbove` (basis `"average"`) → `decrease` · base `sells` → `keep` + note "แพงแต่ขายได้"
4. base `scale` → ถ้า `budget.learning` → `learning` · ถ้า utilization (ค่าแอดเฉลี่ย/วัน ÷ daily_budget) < `minUtilization` → `keep` + note "งบยังใช้ไม่หมด เพิ่มงบไม่ช่วย" · ถ้า `frequency_7d >= rules.fatigueFreq` → `keep` + note เตรียมชิ้นงาน · ถ้า pace ของแบรนด์ warn/bad → `keep` + note "งบเดือนใช้เร็วกว่าแผน" (Task 5 เปลี่ยนเป็นย้ายงบ) · อื่น → `increase`
5. `decrease` ก็โดน `learning` กัน (ปิดไม่โดน)
6. lifetime budget: daily = `budget_remaining ÷ วันที่เหลือถึง stop_time` · ไม่มี `stop_time` → budgetNow/Next = null (Review Focus 2)

- [ ] **Step 1: เทสที่ล้ม** — `tests/optimizeModel.test.js`
  - `"fixture JK1: VDO หว่าน = เพิ่ม ฿500→฿600 · RE VDO = คงไว้ (เตือนเห็นซ้ำ) · PIC หว่าน = ลด ฿500→฿300 · RE PIC = ปิด"` (ค่าเฉลี่ยคำนวณจาก fixture เอง)
  - `"เพิ่มงบจาก CPL ต้องมีข้อความ 'ตัดสินจากต้นทุนต่อแชท — ยังไม่รู้ยอดขายของแคมเปญนี้'"`
  - `"ROAS ขึ้น ≥10% + ซื้อ ≥2 = roasUp true และขึ้นก่อนในกลุ่มเพิ่ม · ซื้อ 1 ครั้ง = false"`
  - `"ROAS ≥ fixRoas = ไม่ลด/ไม่ปิด (แพงแต่ขายได้)"`
  - `"ใช้งบ 60% = คงไว้ ไม่ใช่เพิ่ม"` · `"learning = ไม่เพิ่มไม่ลด แต่ปิดได้"`
  - `"ลดแล้วไม่ต่ำกว่า minDailyBudget · ปัดหลักสิบ (เพิ่มขึ้น ลดลง)"`
  - `"lifetime ไม่มีวันจบ = ไม่มีตัวเลขงบ"` · `"budget_level adset = unsupported"` · `"ไม่มี snapshot = nobudget"`
  - `"confidence: ผลลัพธ์ 228 = high · 18 = ok · 3 = low"`
  - `"หน้าแคมเปญ: ข้อมูลจริง cplRatio 0.55 = scale (เดิม good)"` ใน `tests/campaignsModel.test.js`
- [ ] **Step 2:** รัน → FAIL
- [ ] **Step 3:** เขียน `optimizeModel.js` + แก้ `decideCampaign` + glossary
- [ ] **Step 4:** `npx vitest run tests/optimizeModel.test.js tests/campaignsModel.test.js tests/actionGroups.test.js tests/campaignsView.component.test.jsx` → PASS
- [ ] **Step 5:** รายงานพร้อม commit: `feat(optimize): ตัวตัดสิน เพิ่ม/ลด/ปิด/คงไว้ พร้อมงบใหม่ · หน้าแคมเปญใช้เกณฑ์เดียวกัน`

### Task 5: ฟีเจอร์เสริมจากตัวตัดสิน (ก2 ก3 ก6 ก7 ข1 ข2 ค1 จ3)

**Files:**
- Create: `src/modules/marketing/optimize/optimizeExtras.js`
- Create: `tests/optimizeExtras.test.js`
- Modify: `src/modules/marketing/optimize/optimizeModel.js` (ข้อ 4 ของลำดับ: pace warn/bad → ใช้ `pairMoves`)

**Interfaces:**
- Consumes: `OptimizeRow`, `Decision`, `BudgetRow`, `OPTIMIZE_RULES` (Task 4) · `creativeFormatOf` (`creatives/creativeLibrary.js`) · `adsCreativeRows` · `budgetPace`
- Produces:
  - `pairMoves(rows) -> Move[]` · `Move = { brandId, from: campaignId, to: campaignId, amount }` — จับคู่ในแบรนด์×ช่องทางเดียวกัน ตัวลด/ปิดที่ปล่อยเงินมากสุด → ตัวเพิ่มที่ต้นทุนถูกสุด · amount ≤ เงินที่ปล่อยได้ ≤ ส่วนที่ตัวเพิ่มต้องการ
  - `projectOutcome(rows) -> { resultsPerDay: [low, high], costPerResult: [before, after], budgetDelta }` — เชิงเส้น · ช่วง = ±20%
  - `budgetEvents(snapshots) -> Event[]` · `Event = { campaignId, at: ISO, from: number|null, to: number|null, kind: "budget"|"status" }`
  - `measureEvent(event, dailySeries, days: 3|7) -> { before: cpl|null, after: cpl|null, status: "pending"|"better"|"worse"|"same" }` — ช่วงก่อน/หลังยาวเท่ากัน · ยังไม่ครบ = pending · ต่างกัน < 10% = same
  - `staleDays(cards, snapshots, campaignId, decisionAt: (dayISO) => Decision) -> { days: number, wasted: number|null }` — ย้อนสูงสุด 7 วัน · นับวันติดกันที่ action เดิมและงบไม่เปลี่ยน · wasted เฉพาะ pause = ค่าแอดตั้งแต่วันแรก
  - `formatWinner(creativeRows, rules) -> { winner: "video"|"image", ratio, video: cpl, image: cpl }|null` — ต้องมีผลลัพธ์ ≥ `confidentResults` ทั้งคู่ · ต่าง ≥ 1.5 เท่า
  - `refreshList(rows, snapshots, rules) -> { campaignId, name, frequency }[]` — `frequency_7d >= fatigueFreq × freshFrequencyShare`
  - `dailyPlan({ monthBudget, monthSpend, today, activeDailyBudgets }) -> { perDay, setNow, gap }|null` — ไม่มีงบเดือน = null
  - `adsManagerUrl({ accountId, campaignId }) -> string` — `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act={accountId ไม่มี act_}&selected_campaign_ids={campaignId}`

- [ ] **Step 1: เทสที่ล้ม** — 1–2 เทสต่อฟังก์ชัน ใช้ตัวเลข JK1: `pairMoves` ย้าย ฿100 จาก RE PIC (ปิด · ปล่อย ฿200) → VDO หว่าน (ต้องการ +฿100) · เงินที่เหลือไม่ถูกบังคับย้าย · ปล่อยเท่ากัน = ตัวปิดก่อนตัวลด · `measureEvent` ครบ 3 วัน/ยังไม่ครบ · `formatWinner` JK วิดีโอชนะ (ratio ≈ 3) · `adsManagerUrl` ตัด `act_` · `dailyPlan` ไม่มีงบเดือน = null
- [ ] **Step 2:** รัน → FAIL
- [ ] **Step 3:** เขียน `optimizeExtras.js` + ต่อ `pairMoves` เข้ากิ่ง pace ใน `optimizeDecision` (action `move` สำหรับตัวรับ · ตัวให้ยังเป็น decrease/pause)
- [ ] **Step 4:** รัน `npx vitest run tests/optimizeExtras.test.js tests/optimizeModel.test.js` → PASS
- [ ] **Step 5:** รายงานพร้อม commit: `feat(optimize): ย้ายงบ · คาดผล · วัดผลหลังปรับงบ · คำแนะนำค้าง · รูปแบบที่ชนะ · แผนงบรายวัน`

### Task 6: โหลดข้อมูลงบเข้าหน้าเว็บ + demo

**Files:**
- Modify: `src/foundation/data/apiClient.js` — เพิ่ม `ads.campaignBudgets({ since })` ใกล้ `ads.facts` (~บรรทัด 2480)
- Modify: `src/modules/marketing/ads/useAdsData.js` — โหลดพร้อมชุดใน `Promise.all` (~บรรทัด 115) เฉพาะ `meta_pilot` · พังแล้ว `budgetsFailed = true` ไม่ล้มทั้งหน้า · คืน `metaBudgets` + `budgetsFailed` + `budgetsAt` (observed_at ล่าสุด)
- Create: `src/modules/marketing/optimize/demoBudgets.js` — `demoMetaBudgets(cards, today) -> BudgetRow[]` สร้างงบจำลองจากค่าแอดเฉลี่ย (โหมดตัวอย่าง)
- Test: `tests/optimizeData.test.js`

**Interfaces:**
- Produces: `useAdsData()` คืนเพิ่ม `metaBudgets: BudgetRow[]`, `budgetsFailed: boolean`, `budgetsAt: string|null` · `apiClient.ads.campaignBudgets({ since: "YYYY-MM-DD" }) -> BudgetRow[]` (select ทุกคอลัมน์ `observed_at >= since` เรียง `observed_at`) · ชื่อ `metaBudgets` (ห้ามใช้ `campaignBudgets` — ชนกับพารามิเตอร์สัดส่วนงบเดือนใน `campaignRows`)

- [ ] **Step 1: เทสที่ล้ม** — `"demoMetaBudgets: ทุกแคมเปญ Meta ใน demo มีงบ · งบ ≥ ค่าแอดเฉลี่ย/วัน"` · `"budgetsAt = observed_at ล่าสุด"` · `"โหลดงบพัง = budgetsFailed true ค่าแอดยังมา"` (Review Focus 1 และ 4: ส่วนแสดงผลใน Task 7)
- [ ] **Step 2:** รัน → FAIL
- [ ] **Step 3:** เขียนตาม Interfaces · อ่านเฉพาะช่วง `today − 21 วัน` (พอสำหรับ ก6 7 วัน + ก7 7 วัน + ช่วงก่อน)
- [ ] **Step 4:** รัน `npx vitest run tests/optimizeData.test.js tests/adsDataLoad.test.js` → PASS
- [ ] **Step 5:** รายงานพร้อม commit: `feat(optimize): โหลดประวัติงบแคมเปญ + งบจำลองในโหมดตัวอย่าง`

### Task 7: หน้า Optimize แอด

**Files:**
- Create: `src/modules/marketing/optimize/OptimizeView.jsx` · `src/modules/marketing/optimize/optimize.css`
- Modify: `src/shell/routes.jsx` (บรรทัด 20: เอา `soon` ออก · `path: "/mkt/optimize"` · `perm: PERM` · `view: "optimize"`)
- Modify: `src/modules/marketing/MarketingModule.jsx` (บรรทัด 24: `view === "optimize" ? <OptimizeView />`)
- Test: `tests/optimizeView.component.test.jsx` · แก้ `tests/navIsland.component.test.jsx` ถ้าล็อกว่า Optimize อยู่ใต้ "เร็วๆ นี้"

**Interfaces:**
- Consumes: `useAdsData`, ตัวเลือกแบรนด์กลาง (แบบ `CampaignsView`), `optimizeRows`, Task 5 ทั้งหมด, `CampaignDetail` (เปิดตอนกดแถว)

โครงหน้า (สเปกข้อ 7 + 7.1):
```
ต้องทำวันนี้                      งบ ณ 11 ธ.ค. 08:12 · ข้อมูลถึง 10 ธ.ค.
ปิด 1 · ลด 1 · เพิ่ม 1 · งบรวม −฿300/วัน
ถ้าทำตามทั้งหมด: แชทเพิ่มประมาณ 8–12/วัน · ต้นทุนเฉลี่ย ฿27 → ฿22 (ประมาณ — เพิ่มงบแล้วต้นทุนมักขึ้น)
แผนงบเดือน: เหลือ 20 วัน ใช้ได้ ฿3,000/วัน · ตั้งรวมอยู่ ฿1,700/วัน
[ย้ายงบ] ย้าย ฿100/วัน จาก RE · PIC → NEW · หว่าน · VDO
รายการ (แถวละแคมเปญ): ป้ายคำตัดสิน · ชื่อ · งบตอนนี้ → งบใหม่ · เหตุผล 1 บรรทัด · ความมั่นใจ · ค้าง N วัน · ลิงก์ Ads Manager
ข้าง: รูปแบบที่ชนะ (ต่อแบรนด์) · ชิ้นงานใหม่ที่ต้องเตรียม (คัดลอกได้)
ท้าย: ที่ปรับไปแล้ว — วัน · จาก→เป็น · ผล 3 วัน / 7 วัน
```

- [ ] **Step 1: เทสที่ล้ม**
  - `"เรียงกลุ่ม ปิด → ลด → เพิ่ม → คงไว้ → รอข้อมูล"`
  - `"ไม่มีปุ่มใดที่เปลี่ยนงบ — มีแค่ลิงก์ไป adsmanager.facebook.com"` (`queryAllByRole("button")` ไม่มีชื่อ เพิ่มงบ/ลดงบ/ปิด · ลิงก์ `target="_blank"`)
  - `"ไม่มีงบจาก Meta = ข้อความ 'ยังไม่มีงบจาก Meta — ดึงในรอบ sync ถัดไป' ไม่มีตัวเลขงบ"` (Review Focus 1)
  - `"budgetsAt เก่ากว่าวันนี้ = หัวหน้าบอก 'งบ ณ <วันเวลา>' ตามจริง"` (Review Focus 4)
  - `"กดแถว = เปิด CampaignDetail"`
  - `"เมนู: Optimize แอด อยู่หมวดโฆษณา ไม่อยู่ใต้เร็วๆ นี้ · ลิงก์ /mkt/optimize"`
- [ ] **Step 2:** รัน → FAIL
- [ ] **Step 3:** สร้างหน้าตามโครง · ก่อนลงมือใช้ skill `frontend-design` → `impeccable` (ตามกติกาอาร์ต) · ข้อความรองผ่าน `content-strategist`
- [ ] **Step 4:** รัน `npx vitest run tests/optimizeView.component.test.jsx tests/navIsland.component.test.jsx` → PASS
- [ ] **Step 5:** รายงานพร้อม commit: `feat(optimize): หน้า Optimize แอด — ต้องทำวันนี้ · ย้ายงบ · คาดผล · ที่ปรับไปแล้ว`

### Task 8: เกณฑ์ Optimize ในแท็บกฎ

**Files:**
- Modify: `src/modules/marketing/ads/AdsControlCenter.jsx` — `Rules` (~บรรทัด 340) เพิ่มกลุ่ม "เกณฑ์ Optimize" · `save` (~บรรทัด 461) เก็บ `optimizeRules` ใน settings blob เดียวกับ `rules`/`creativeRules` (ไม่ต้อง migration)
- Modify: `src/modules/marketing/optimize/optimizeModel.js` — `normalizeOptimizeRules(raw) -> typeof OPTIMIZE_RULES` (ค่าว่าง/ผิด = ค่าเริ่ม · ขอบเขต: increaseBelow 0.3–1 · decreaseAbove 1.1–5 · pauseAbove > decreaseAbove · step 0.05–0.5 · minUtilization 0.5–1)
- Test: `tests/optimizeRules.test.js` · `tests/adsControlCenter.component.test.jsx`

- [ ] **Step 1: เทสที่ล้ม** — `"ค่าเกินขอบ = ตัดเข้าขอบ"` · `"pauseAbove ≤ decreaseAbove = ใช้ค่าเริ่ม"` · `"แท็บกฎมีช่อง 7 ช่อง หน่วยอยู่ในกล่อง · ไม่ใช่หัวหน้าทีม = แก้ไม่ได้"` · `"บันทึกแล้ว blob มี optimizeRules"`
- [ ] **Step 2:** รัน → FAIL
- [ ] **Step 3:** เขียนตาม Files (ใช้ `acc-input-unit` เดิม)
- [ ] **Step 4:** รัน → PASS
- [ ] **Step 5:** รายงานพร้อม commit: `feat(optimize): ปรับเกณฑ์ Optimize ได้ในแท็บกฎ`

### Task 9: ตรวจทั้งระบบ

- [ ] **Step 1:** `npx vitest run --testTimeout=30000` → ทุกไฟล์ผ่าน · `npm run lint` exit 0 · `npm run build` สำเร็จ
- [ ] **Step 2:** preview `chatgpt-ads-wt` (`--mode demo`) → `/mkt/optimize` screenshot 1440 / 1024 / 375 · วัด `scrollWidth <= innerWidth` ที่ 375 · ปิด preview + `pgrep -fl remote-debugging-port` ว่าง
- [ ] **Step 3:** `better-interface` → `impeccable audit` + `accessibility` บนหน้าใหม่ · แก้ HIGH ทั้งหมด
- [ ] **Step 4:** `/code-review` + `/security-review` (แตะ migration/RLS/Edge Function)
- [ ] **Step 5:** รายงานอาร์ตเป็นตาราง ผ่าน/ไม่ผ่าน + หลักฐาน · พร้อม commit

## Gate S2 — apply + deploy (อาร์ตทำเอง)

บอกอาร์ต: apply `20261211090000_ad_campaign_budgets.sql` · deploy `ads-sync` · กระทบ: รอบ sync ถัดไปเริ่มเก็บงบ (Meta +2 คำขอต่อบัญชีต่อรอบ) · ถอยกลับ: `0019_down.sql` + deploy `ads-sync` เวอร์ชันก่อน · หลัง deploy: กด "ดึงข้อมูลใหม่" ในหน้า Sync 1 ครั้ง แล้วเทียบงบในหน้า Optimize กับ Ads Manager ของ JK1 (4 แคมเปญ ฿500/฿500/฿500/฿200)
