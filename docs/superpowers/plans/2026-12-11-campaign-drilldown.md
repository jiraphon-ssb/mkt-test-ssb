# หน้าแคมเปญเจาะ 3 ชั้น — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** กดแคมเปญในรายการ → หน้าแคมเปญ → หน้าชุดโฆษณา → หน้าแอด พร้อมตัวเลข เทียบช่วงก่อน รายวัน และการตั้งค่าเท่าที่มี

**Architecture:**
- โมเดลล้วน `campaignTree.js` แตกการ์ดของแคมเปญเป็นชุดโฆษณาและแอด และสร้างแผนที่เงินกับรายการการตั้งค่า
- `CampaignsView` อ่าน `c/s/a` จากลิงก์ผ่าน `useReportFilters` แล้วเลือกแสดงรายการเดิมหรือหน้าชั้น (`CampaignLevel.jsx`)
- แผงด้านข้างเลิกใช้

**Tech Stack:** React 19, react-router (search params ผ่าน `useReportFilters`), CSS ธรรมดา, lucide-react, vitest + jsdom

**Spec:** `docs/superpowers/specs/2026-12-11-campaign-drilldown-design.md`

## Global Constraints

- **ห้ามแตะ:** Supabase, Edge Function และ migration · ไม่เขียนกลับ Meta
- **ไม่มีคำตัดสิน:** ห้ามใช้ ควรหยุด / สเกลได้ / ปิด / ลดงบ / เพิ่มงบ หรือปุ่มสั่งงาน
- **ตัวเลขบนหัวทุกชั้น:** ค่าแอด · {แชท} · ต้นทุนต่อ{แชท} · ความถี่ · CTR ลิงก์ (`resultNounOf`)
  - ROAS (Meta) อยู่ใน "ตัวเลขอื่น" เท่านั้น
- **ค่าที่ไม่มี:** แสดง "ยังไม่ได้ดึงจาก Meta" (แคมเปญ) หรือ "รอข้อมูล" (ชุดโฆษณา) ห้ามเดาค่า
- **ยอดต้องบวกกันได้:** ผลรวมชุด = แคมเปญ และผลรวมแอด = ชุด
  - ค่าแอดที่ระบุชุดไม่ได้ → "ไม่ระบุชุดโฆษณา"
  - ค่าแอดที่ระบุแอดไม่ได้ → "ไม่ระบุแอด"
- **คำเรียกชั้น:** Meta = "ชุดโฆษณา" · Google = "กลุ่มโฆษณา" · TikTok = "ad group" · อื่นๆ = "ชุดโฆษณา"
- **สไตล์:**
  - ใช้ token ใต้ `.op`: Bai Jamjuree สำหรับชื่อ/ตัวเลข, IBM Plex Sans Thai สำหรับเนื้อ
  - ห้ามการ์ดซ้อนการ์ด, กรอบสีซ้าย, ป้ายเล็กเหนือหัวข้อ และ emoji
  - ปุ่มต้องใส่ `.mkt-root` นำหน้า
- **คำสั่ง:** เทส `npx vitest run <file>` · lint `npx oxlint <dir>`
- **git:** ไม่ commit (อาร์ตสั่งเอง) แต่ละงานจบด้วยเทสเขียวแทน

## Review Focus

1. **เปลี่ยนช่วงวันขณะอยู่หน้าชุด/แอด แล้วชั้นนั้นไม่มีค่าแอด** → บอก "ไม่มีค่าแอดในช่วงนี้" พร้อมลิงก์กลับชั้นบน ห้ามหน้าว่าง (Task 4)
2. **ชื่อชุด/แอดมี `|` `&` `/` หรือภาษาไทย** → คีย์ในลิงก์ encode/decode ได้ตรงกลับ (Task 2)
3. **ข้อมูลจริงที่ `ad_group` ว่างทั้งแคมเปญ** (Shopee หรือไฟล์) → ข้ามชั้นชุด หน้าแคมเปญแสดงแอดตรงๆ และลิงก์ไม่มี `s` (Task 2, 4)
4. **ข้อมูลตัวอย่างหลังเพิ่มชุด** → ยอดหน้าภาพรวม / Optimize / Creative เท่าเดิม (Task 1)
5. **ลิงก์เดิม `?open=<ชื่อ>` จากหน้าต่างครีเอทีฟ** → เปิดหน้าแคมเปญนั้น (Task 4)

---

### Task 1: ข้อมูลตัวอย่างมีชุดโฆษณา + id ชุดในการ์ดข้อมูลจริง

**Files:**
- Modify: `src/modules/marketing/data/seedBackfill.js` (`cards.push` ใน `emit`)
- Modify: `src/modules/marketing/ads/adsFacts.js:110` เพิ่ม `ad_group_id: f.ad_group_id ?? ""`
- Test: `tests/seedAdsets.test.js` (ใหม่)

**Interfaces:**
- Produces:
  - การ์ดตัวอย่างมี `ad_group` (ชื่อ)
  - การ์ดจริงมี `ad_group_id` (string)

- [ ] **Step 1 — เทส** `tests/seedAdsets.test.js`:
  - `ทุกการ์ดแคมเปญตัวอย่างมี ad_group`
    - ทุกการ์ดที่มี `campaign` มี `ad_group` เป็น string ไม่ว่าง
    - แต่ละแคมเปญ (แบรนด์ × ช่องทาง × ชื่อ) มีชุดอย่างน้อย 2 ชุด
    - อย่างน้อยหนึ่งชุดมีมากกว่า 1 ครีเอทีฟ
  - `ยอดรวมค่าแอดเท่าเดิม` — ผลรวม `metrics.spend` ทั้งก้อนเท่ากับค่าที่จดไว้ก่อนแก้ (รันครั้งแรกเพื่อจดตัวเลข)
- [ ] **Step 2 — รัน:** `npx vitest run tests/seedAdsets.test.js` → FAIL (ไม่มี ad_group)
- [ ] **Step 3 — ทำ:** ประกาศ `CAMPAIGN_ADSETS` ใต้ `CAMPAIGN_META` แล้วใส่ `ad_group: CAMPAIGN_ADSETS[campaign][(i + k) % CREATIVES.length % sets.length]` ในการ์ด
  - Always-on: "ทักแชท 25–44 กรุงเทพฯ", "Advantage+ กว้าง"
  - Prospecting: "สนใจตกแต่งบ้าน", "Lookalike 1% ลูกค้าเก่า", "กว้าง 25–54"
  - Remarketing: "ดูวิดีโอ 50% · 30 วัน", "ทักแล้วไม่ซื้อ · 60 วัน"
- [ ] **Step 4 — รัน:** เทสนี้ + `npx vitest run` ทั้งชุด → PASS ทั้งหมด (ยอดหน้าอื่นไม่เปลี่ยน)

### Task 2: โมเดลต้นไม้ `campaignTree.js`

**Files:**
- Create: `src/modules/marketing/campaigns/campaignTree.js`
- Modify: `src/modules/marketing/adsCampaigns.js` — export `rollup`, `campaignOf`
- Test: `tests/campaignTree.test.js`

**Interfaces:**
- Consumes:
  - `adFactRows`, `adPlatformOf`, `deliveryOf`, `adsDailySeries`, `fillDailySeries`, `share`, `change` (adsOverview)
  - `rollup`, `campaignKeyOf` (adsCampaigns)
  - `creativeAssetOf` (adsOverview — ถ้ายังไม่ export ให้ export)
- Produces:
  - `levelLabel(platform) -> string`
  - `NO_ADSET = "ไม่ระบุชุดโฆษณา"`, `NO_AD = "ไม่ระบุแอด"`
  - `adsetKeyOf(card) -> string` = `ad_group_id || ad_group || NO_ADSET`
  - `adKeyOf(card) -> string` = `ad_id || creative || NO_AD`
  - `nodeRows(cards, range, prevRange, keyOf, nameOf) -> Node[]`, เรียงค่าแอดมากก่อน
    - `Node = { key, name, spend, leads, cpl, roas, revenue, impressions, reach, frequency, linkCtr, ctr, cpm, cpc, linkClicks, share, delta:{spend,leads,cpl,frequency}, series:{days,spend,leads,cpl}, firstDay, lastDay, cards, asset }`
    - `share` = ค่าแอดของ node ÷ ค่าแอดรวมของ cards
  - `campaignTree(campaignCards, range, prevRange) -> { adsets: Node[], ads: Node[], hasAdsets: boolean }`
    - `hasAdsets` = มีอย่างน้อยหนึ่งการ์ดที่ `ad_group` ไม่ว่าง
  - `moneyMap(campaignCards, range) -> [{ key, name, spend, share, cells:[{ key, name, spend, share, cpl, tone }] }]`
    - `tone` = 0–4 ตาม `cpl ÷ cplของแคมเปญ`: ≤0.6→0, ≤0.9→1, ≤1.1→2, ≤1.5→3, >1.5→4
    - cpl null → `tone: null`
  - `campaignSettings(row, budget) -> [[label, value|null]]` และ `ADSET_SETTING_GROUPS`
  - `encodeKey(s)` / `decodeKey(s)` — ใช้ `encodeURIComponent` เมื่อทำลิงก์ (searchParams จัดการอยู่แล้ว จึงเป็น identity ที่เทสยืนยัน)

- [ ] **Step 1 — เทส** `tests/campaignTree.test.js`, fixture การ์ด 2 ชุด × 3 แอด + 1 การ์ดไม่มีชุด:
  - `ผลรวมชุด = ผลรวมแคมเปญ` — Σ adsets.spend และ Σ leads เท่ารวมการ์ด
  - `ค่าแอดที่ไม่ระบุชุดอยู่ในแถว ไม่ระบุชุดโฆษณา`
  - `แคมเปญไม่มี ad_group เลย = hasAdsets false`
  - `แอดแยกตาม ad_id แม้ชื่อซ้ำ` — 2 การ์ดชื่อเดียวกันต่าง `ad_id` → 2 แถว
  - `delta เทียบช่วงก่อน` — prevRange spend 100 → now 125 → `delta.spend` = 25
  - `moneyMap: ช่องรวมกัน = ชุด และ tone ตามต้นทุนต่อแชท`
  - `levelLabel` — Meta → "ชุดโฆษณา", Google → "กลุ่มโฆษณา", TikTok → "ad group"
  - `campaignSettings ไม่เดาค่า`
    - budget null → งบรายวันและวันเริ่มเป็น null
    - ROAS ไม่อยู่ในรายการ
  - `ADSET_SETTING_GROUPS มี 3 กลุ่ม กลุ่มเป้าหมาย · การส่งโฆษณา · ตำแหน่ง`
  - `คีย์ภาษาไทยมี | & / ไปกลับผ่าน URLSearchParams ได้ตรง`
- [ ] **Step 2 — รัน** → FAIL (ไม่มีโมดูล)
- [ ] **Step 3 — ทำ** ตาม Interfaces
  - `asset` = `creativeAssetOf(c.creative_data ?? c.ad_creative)` ตัวแรกที่ไม่ null
  - `campaignSettings` ให้คู่เหล่านี้:
    - เป้าหมายแคมเปญ (`row.objective`)
    - เหตุการณ์ผลลัพธ์ (`row.resultLabel`)
    - สถานะ
    - ระดับงบ ("งบที่แคมเปญ (CBO)" / "งบที่ชุดโฆษณา (ABO)")
    - งบรายวัน
    - งบตลอดแคมเปญ
    - งบคงเหลือ
    - วันเริ่ม
    - วันจบ
    - ชุดที่กำลังเรียนรู้ ("มี" / "ไม่มี")
    - งบเดือน (`row.budget`)
    - id แคมเปญ (`campaign_id` ของการ์ดแรก)
  - `ADSET_SETTING_GROUPS`:
    - กลุ่มเป้าหมาย: อายุ, เพศ, พื้นที่, ความสนใจ, กลุ่มที่กำหนดเอง, กลุ่มที่ยกเว้น
    - การส่งโฆษณา: เป้าหมายการปรับ, วิธีประมูล, งบชุดโฆษณา, ตารางเวลา, ปลายทาง, attribution
    - ตำแหน่ง: แพลตฟอร์ม, ตำแหน่งที่แสดง
- [ ] **Step 4 — รัน** → PASS

### Task 3: โมเดลหน้าส่งการ์ดและการตั้งค่าออกมา

**Files:**
- Modify: `src/modules/marketing/campaigns/campaignsModel.js`
- Test: `tests/campaignsModel.test.js` (ต่อท้าย)

**Interfaces:**
- Produces: `buildCampaignsModel` คืนค่าเพิ่ม
  - `cards` — การ์ดที่กรองช่องทาง/แบรนด์แล้ว (scoped)
  - `prevRange` — ช่วงเทียบ
  - `budgets: Map<campaignId|campaignKey, snapshot>`
    - ข้อมูลจริง: `latestBudgets(ads.metaBudgets ?? [])`
    - ข้อมูลตัวอย่าง: `latestBudgets(demoMetaBudgets(scoped, range, todayLocal))`
  - `budgetFor(row) -> snapshot|null` — หา `campaign_id` ของการ์ดแรกในแคมเปญก่อน แล้วค่อย `row.key`

- [ ] **Step 1 — เทส**
  - `model ส่งการ์ดและงบ Meta ของแคมเปญให้หน้าชั้น`
    - ข้อมูลตัวอย่าง: `budgetFor(rows[0])` มี `daily_budget` > 0
    - `cards.length` > 0
  - `ข้อมูลจริงไม่มี metaBudgets = budgetFor คืน null`
- [ ] **Step 2 — รัน** → FAIL
- [ ] **Step 3 — ทำ**
- [ ] **Step 4 — รัน** `npx vitest run tests/campaignsModel.test.js` → PASS
- [ ] **Step 5 — เพิ่ม `metaBudgets`** ในรายการ dependency ของ `useMemo` ใน `CampaignsView`

### Task 4: นำทางด้วยลิงก์ — `c/s/a` + แถบนำทาง + พี่น้อง

**Files:**
- Modify: `src/modules/marketing/campaigns/CampaignsView.jsx`
  - `CAMPAIGN_FILTERS` เพิ่ม `c`, `s`, `a` (default "")
  - `open` → แปลงเป็น `c` ครั้งเดียว
- Modify: `src/modules/marketing/campaigns/CampaignsTable.jsx` — ถอดแผง
  - แถวกลายเป็นลิงก์/ปุ่มเรียก `onOpen(row.key)`
  - ลบ `renderDetail`, `openKey`, ส่วน drawer และ `initialOpenName`
- Create: `src/modules/marketing/campaigns/CampaignLevel.jsx` — `CampaignLevel({ v, filters, setFilters, canPreview })`
  - เลือกชั้นจาก `c/s/a` และเรนเดอร์ `Crumbs`, `Stepper`
  - เนื้อของแต่ละชั้นมาจาก Task 5
- Delete: `src/modules/marketing/campaigns/CampaignDetail.jsx`, `tests/campaignDetail.component.test.jsx`
  - เนื้อย้ายไป Task 5 · เทสของ DailyChart / ตัวเลขอื่นย้ายตามไป
- Test: `tests/campaignLevel.component.test.jsx` (ใหม่) + แก้ `tests/campaignsTable.component.test.jsx` และ `tests/campaignsView.component.test.jsx`

**Interfaces:**
- Consumes: `campaignTree`, `levelLabel`, `NO_ADSET`, `NO_AD` (Task 2) · `v.cards`, `v.prevRange`, `v.budgetFor` (Task 3)
- Produces:
  - `CampaignsTable` prop ใหม่ `onOpen(key)` แทน `renderDetail` / `initialOpenName` / `onOpenHandled`
  - `CampaignLevel` คืนหน้า หรือ `null` เมื่อ `c` ว่าง

- [ ] **Step 1 — เทส** (MemoryRouter + `initialEntries`):
  - `กดแถวแคมเปญ = ลิงก์มี c= และขึ้นหัวชื่อแคมเปญ ไม่มี role=dialog`
  - `?c=&s= เปิดหน้าชุด · แถบนำทางมี แคมเปญ / ชื่อแคมเปญ / ชื่อชุด`
    - กด "แคมเปญ" แล้วกลับรายการ
    - กดชื่อแคมเปญแล้วลิงก์ไม่มี `s`
  - `?c=&s=&a= เปิดหน้าแอด`
  - `ปุ่มถัดไปในชั้นชุด ไปชุดถัดไป และบอก 2 / N`
  - `c ที่ไม่มีในช่วงนี้ = "ไม่มีค่าแอดของแคมเปญนี้ในช่วงที่เลือก" + ลิงก์กลับรายการ` (Review Focus 1)
  - `แคมเปญไม่มีชุดโฆษณา = หน้าแคมเปญแสดงแอดตรงๆ ไม่มีตารางชุด` (Review Focus 3)
  - `?open=<ชื่อ> เปิดหน้าแคมเปญนั้น` (Review Focus 5)
  - `ไม่มีคำตัดสินในทุกชั้น` — textContent ไม่ match `/ควรหยุด|สเกลได้|ลดงบ|เพิ่มงบ|ควรแก้/` นอกการ์ดครีเอทีฟ
- [ ] **Step 2 — รัน** → FAIL
- [ ] **Step 3 — ทำ** — `setFilters({ c, s: "", a: "" })` เป็น push history เพื่อให้ Back ย้อนทีละชั้น
  - ตรวจ `useReportFilters` ว่าใช้ `replace` หรือไม่
  - ถ้า replace ให้เพิ่มตัวเลือก `{ push: true }`
- [ ] **Step 4 — รัน** `npx vitest run tests/campaign*` → PASS

### Task 5: หน้าตาทั้ง 3 ชั้น

**Files:**
- Create: `src/modules/marketing/campaigns/levelParts.jsx`
  - `LevelHeader`, `MoneyMap`, `NodeTable`, `SettingsList`, `PendingSettings`, `MoreNumbers`
- Modify: `CampaignLevel.jsx` — ประกอบชั้นแคมเปญ / ชุด / แอด ตามสเปก
- Create: `src/modules/marketing/campaigns/campaignLevel.css`
- Test: `tests/campaignLevel.component.test.jsx` (ต่อ)

**Interfaces:**
- Consumes: `DailyChart` (optimizeUi), `dailyBars` (optimizeDrawer), `CreativeCard`, `CreativeMedia`, `Node` (Task 2)
- Produces: ไม่มี (ชั้นสุดท้าย)

- [ ] **Step 1 — เทส:**
  - `หัวมี 5 ตัวเลข ค่าแอด แชท ต้นทุนต่อแชท ความถี่ CTR ลิงก์ ไม่มี ROAS`
  - `แผนที่เงิน: แถวละชุด ช่องเป็นลิงก์ไปหน้าแอด มี aria-label ชื่อ+ค่าแอด`
  - `ตารางชุดเรียงได้ด้วยหัวคอลัมน์ (aria-pressed)`
  - `การตั้งค่าแคมเปญ: ค่าที่ไม่มีแสดง ยังไม่ได้ดึงจาก Meta`
  - `การตั้งค่าชุด: 3 กลุ่ม ทุกช่องเป็น รอข้อมูล` — ไม่มีตัวเลขปลอม
  - `หน้าแอด: ข้อความโฆษณา หัวข้อ ลิงก์ปลายทาง จาก asset` — ไม่มีค่าแสดง "—"
  - `ตัวเลขอื่นพับไว้ มี ROAS (Meta)`
- [ ] **Step 2 — รัน** → FAIL
- [ ] **Step 3 — ทำ UI ตามสเปก**
  - `impeccable` craft-floor ก่อนแก้ UI
  - ใช้ภาษาภาพของ `.op`
- [ ] **Step 4 — รัน** → PASS · `npx oxlint src/modules/marketing/campaigns` → 0 error

### Task 6: ตรวจของจริง

- [ ] ดูหน้าใน built-in browser ทั้ง 3 ชั้นที่ 1440 / 1024 / 375
  - ไม่ล้นจอ
  - console ไม่มี error
  - กด Back ย้อนทีละชั้น
- [ ] รัน `npx vitest run`, `npm run lint`, `npm run build` ผ่านทั้งหมด
- [ ] เก็บกวาด: ปิดแท็บ, viewport กลับ desktop, `pgrep -fl remote-debugging-port`
