# จังหวะ — รื้อ UI หน้าภาพรวม + sidebar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เปลี่ยนเว็บเป็นแอป "จังหวะ" ธีมมืดของตัวเอง: token สี/ฟอนต์ใหม่, sidebar แบ่งหมวดตามระบบ, หน้าปัดครึ่งวงกลมชุดใหม่, หน้าภาพรวมตาม mockup

**Architecture:** remap ตัวแปรสี Tailwind ใน `src/theme.css` (ทุกหน้าเปลี่ยนพร้อมกัน) · PaceGauge เขียนใหม่โดยคง props เดิม · Sidebar อ่าน nav จาก `routes.jsx` แบบหมวด · หน้าภาพรวมคง model/logic เดิม เปลี่ยนแค่โครง JSX + CSS

**Tech Stack:** React 19 · Vite 8 · Tailwind 4 · Vitest + Testing Library · @fontsource

**Spec:** `docs/superpowers/specs/2026-12-09-jangwa-redesign-design.md`

## Global Constraints
- ห้าม `git commit/push` เอง — จบแล้วรายงานว่าพร้อม commit (CLAUDE.md กฎข้อ 2)
- ห้ามแตะ Supabase/Vercel (กฎข้อ 3) — ตรวจบนเครื่องด้วย `pipeline-demo` (`--mode demo`)
- token ตามสเปกเท่านั้น · ตัวหนังสือ ≥ 4.5:1 บนพื้นที่วาง
- ธีมมืดอย่างเดียว · ไม่มี emoji เป็นไอคอน · ไม่มี ALL-CAPS label
- หน้าปัดเล็ก = ภาพเปล่า ไม่มีตัวเลข/คำสถานะซ้ำในตัวหน้าปัด (กติกาเดิมของอาร์ต)

## Review Focus
1. ผู้ใช้เคยเลือกธีมสว่างไว้ใน localStorage (`ssb.theme=light`) → ต้องเห็นธีมมืด ไม่ใช่สีครีมปนน้ำเงิน (เทสใน Task 1)
2. ผู้ใช้ role ไม่ใช่ team_lead → ไม่เห็นเมนูบิล (เทสใน Task 3)
3. เลือกแบรนด์ใน sidebar ตอนอยู่หน้า Sync → ไม่พัง ไปหน้าภาพรวมไม่ต้องเลือกใหม่ (เทสใน Task 3)
4. จังหวะไม่รู้ (`state: unknown`) / ทะลุ 200% บนหน้าปัดใหม่ → เทา ไม่มีส่วนโค้งค่า / ตัวเลขเต็ม + `»` (เทสใน Task 2)
5. ช่วงที่ไม่ใช่เดือนนี้ (RangeWorkspace) หลังเอารางแบรนด์ออก → ยังเลือกแบรนด์ได้จากตาราง (เทสใน Task 4)

---

### Task 1: Token สี ฟอนต์ ธีมมืดอย่างเดียว

**Files:** Modify `src/theme.css`, `src/modules/marketing/mktStyles.css:12-80`, `index.html`, `src/foundation/context/ThemeContext.jsx`, `package.json` · Test `tests/themeContext.test.jsx` (ใหม่)

**Interfaces:** Produces CSS vars `--color-plan-300/400/500/600`, `--color-plan-tint`, `--font-display`; `useTheme()` คืน `{ theme: "dark", toggle: noop }` เสมอ

- [ ] เทส `ThemeProvider ไม่สนค่า light ที่เคยจำไว้`: ตั้ง `localStorage["ssb.theme"]="light"` → render → `document.documentElement.classList.contains("light") === false` และ `useTheme().theme === "dark"`
- [ ] รันให้แดง: `npx vitest run tests/themeContext.test.jsx`
- [ ] ThemeProvider บังคับ dark + ลบ class `light`; ลบสคริปต์ bootstrap ใน `index.html` บรรทัด 16 และลิงก์ Google Fonts
- [ ] `npm i @fontsource/bai-jamjuree @fontsource/ibm-plex-sans-thai` · import น้ำหนัก 500/600/700 และ 400/500/600 ใน `src/main.jsx`
- [ ] `theme.css`: `:root` (นอก @theme) remap zinc 950→50 = `#141924 #1A1F2B #262D3D #3A4357 #6F788B #8A93A6 #AAB2C3 #C4CBD8 #DCE1EA #E9EDF5 #F4F6FA`; emerald 950→50 = `#0C2B27 #0F443B #115C4F #137866 #17967F #1FB59A #3CC9AA #5FD9BE #8FE8D2 #C3F3E7 #E6FBF6`; amber-400/500 = `#E8B65A/#C98D1F`; rose-400/500 = `#FF8E9A/#E8596B`; plan 300/400/500/600 = `#9CC0FF #7AA9FA #5B93F5 #3F78DB`; `--font-sans` = IBM Plex Sans Thai, `--font-display` = Bai Jamjuree, `--font-mono` = Bai Jamjuree + `font-variant-numeric: tabular-nums` บน `.mono`
- [ ] `mktStyles.css`: `--accent` = `var(--color-plan-600)`, `--accent-deep` = plan-500, `--link` = plan-400, `--bg`/`--surface` = zinc-950/900 ตรงๆ (เลิก mix ssb-blue)
- [ ] เขียว: `npx vitest run` ทั้งชุด + `npm run build`

### Task 2: หน้าปัดครึ่งวงกลมชุดใหม่

**Files:** Modify `src/modules/marketing/ads/paceEngine.js`, `PaceGauge.jsx`, `paceGauge.css` · Test `tests/paceGauge.component.test.jsx`, `tests/paceEngine.test.js`

**Interfaces:** Produces `gaugeZones(kind: "higher"|"spend"|"rate_higher"|"rate_lower") → Array<[from:number, to:number, tone:"bad"|"warn"|"ok"|"none"]>` (ค่าเป็นอัตราส่วน 0–2) · PaceGauge props เดิมทั้งหมด + `prev?: number`

- [ ] เทส `gaugeZones`: higher/rate_higher = `[[0,.85,"bad"],[.85,1,"warn"],[1,2,"ok"]]` · rate_lower = `[[0,1,"ok"],[1,1.1,"warn"],[1.1,2,"bad"]]` · spend = `[[0,SPEND_UNDER,"none"],[SPEND_UNDER,SPEND_WARN,"ok"],[SPEND_WARN,2,"warn"]]` (ค่าคงที่เดิมในไฟล์)
- [ ] เทสหน้าปัด: มี `.pg-zone` 3 เส้น · `.pg-plan` (ขีด 100%) 1 เส้น · `.pg-cursor` เมื่อมีค่า · ไม่มี `.pg-cursor` เมื่อ unknown · หน้าปัดใหญ่มี `.pg-tick` ≥ 18 ขีด, mini ไม่มีขีดย่อย · `prev` ส่ง = มี `.pg-ghost` ไม่ส่ง = ไม่มี · ลบเทส "รางสองโทน" (แทนด้วยโซน) · เทสเดิมที่เหลือต้องผ่านโดยไม่แก้ (ตัวเลขตัดทศนิยม, aria-label, butt, 240.00% + », unknown เทา, คำของงบ/อัตรา)
- [ ] รันให้แดง
- [ ] เขียน PaceGauge ใหม่ตาม mockup (`renderGauge` ใน mockup เป็นต้นแบบเรขาคณิต: ใหญ่ R92 SW16, mini R46 SW10) คง class `.pg .pg-val .pg-value .pg-caption .pg-state .pg-pin-label .pg-over` และ tone class เดิม (`emerald/amber/rose/zinc`) · ป้ายหมุด: higher = "100%", rate_higher = "เป้า", rate_lower = "เพดาน", spend = "100%"
- [ ] เขียว: ไฟล์เทสสองไฟล์ + ทั้งชุด

### Task 3: Sidebar ใหม่ + ตัดของ platform ออกจาก shell

**Files:** Modify `src/shell/routes.jsx`, `Sidebar.jsx`, `AppShell.jsx`, `Topbar.jsx`, `src/modules/marketing/MarketingModule.jsx` · Create `src/shell/BrandScope.jsx`, `src/modules/marketing/ads/brandPulse.js` · Test `tests/sidebar.component.test.jsx` (ใหม่)

**Interfaces:** Produces `NAV_SECTIONS: Array<{id,label,items:Array<{id,path?,label,icon,soon?,leadOnly?}>}>` ใน routes.jsx · `brandPulse.publish(rows)` / `useBrandPulse() → Array<{id,name,paceValue,paceState}>|null` · Consumes `useReportFilters()` (brand)

- [ ] เทส: หมวดเรียง "โฆษณา, การตลาด, เว็บไซต์, ข้อมูลและบัญชี" · รายการ `soon` มี `aria-disabled="true"` และคำ "เร็วๆ นี้" ไม่ใช่ลิงก์ · role `staff` ไม่เห็น "บิลและกระทบยอด" / `team_lead` เห็น · ไม่มีคำ FINANCE/OEM/HR · กดเลือกแบรนด์ "TEAMDEE" → URL มี `brand=b_td` (ใช้ MemoryRouter ที่ `/mkt/ads/sync` แล้วเช็ค location) · pulse ว่าง = ไม่มีชิป % · pulse มี = ชิป `▲ 112%` มีไอคอนและคำ
- [ ] รันให้แดง
- [ ] ทำตามเทส: Sidebar ใหม่ (โลโก้ SVG แถบ+ขีด, BrandScope popover ปิดด้วย Esc/คลิกนอก, nav ตามหมวด, ท้าย: ความสดข้อมูล + ผู้ใช้ + กระดิ่ง + ออกจากระบบ) · Topbar เหลือเฉพาะมือถือ (`md:hidden`) · เอา `AdsSectionTabs` ออกจาก MarketingModule · AdsView เรียก `brandPulse.publish` จาก `v.brands`
- [ ] เขียว + ทั้งชุด

### Task 4: หน้าภาพรวมตาม mockup

**Files:** Modify `src/modules/marketing/ads/AdsWorkspace.jsx`, `AdsView.jsx` (SalePipeline gauge mode), `adsWorkspace.css`, `WorkspaceTrends.jsx` (class เท่านั้น) · Test `tests/adsWorkspace.component.test.jsx`, `tests/salePipeline.component.test.jsx`

**Interfaces:** Consumes PaceGauge (Task 2) · ไม่มี export ใหม่

- [ ] แก้เทส: ลบเทสรางแบรนด์ 3 ข้อ (`.aw-brand` การ์ดเตี้ย · % ของเป้าเดือน · เรียงตามความด่วนในราง) ย้ายเจตนาไปที่ตาราง: ตารางยังเรียงตามความด่วน (มีอยู่แล้ว) · เทสใหม่ `ไม่มีรางแบรนด์ในหน้า` (`.aw-brands` = null) · `hero มีหน้าปัดใหญ่ 1 อันฝั่งขวา + ประโยคเหนือ/ช้ากว่าแผนอยู่ข้างหน้าปัด` · `แถบประสิทธิภาพ 3 ช่อง (ROAS · %Ads · งบ) แต่ละช่องมีหน้าปัด mini 1 อัน` · `funnel: อัตราไปต่อขั้นแสดงเป็นป้าย .ads-stage-conv บนขั้นที่ 2–4 · ขั้นคอขวดมีคำ "คอขวด"` · RangeWorkspace: `กดแถวตารางเลือกแบรนด์ได้ (onSelect ถูกเรียกด้วย b_ta)` · เทส "หน้าปัดหลัก 2 อันขนาดเท่ากัน" เปลี่ยนเป็น "หน้าปัดใหญ่ 1 อัน (ยอด) · งบเป็น mini ในแถบ" เพราะ mockup ย้ายงบเข้าแถบ
- [ ] รันให้แดง
- [ ] ปรับ JSX ตาม mockup: header (h1 = ชื่อแบรนด์ที่เลือก/ภาพรวมทุกแบรนด์ + ช่วงวัน) · Digest อยู่ใต้ header · hero 2 คอลัมน์ · แถบ 3 ช่อง (Metric ROAS, Metric %Ads, งบ) · CashPanel คงเดิม · funnel · ตาราง · แนวโน้ม · หมายเหตุพับ
- [ ] CSS ทั้งหน้าใช้ token Task 1 · ตัวเลขใช้ `--font-display`
- [ ] เขียว + ทั้งชุด + lint + build

### Task 5: ตรวจ UI ก่อนบอกเสร็จ
- [ ] เปิด `pipeline-demo` → screenshot 1440 / 768 / 375 ทั้งหน้าภาพรวมและ sidebar (เปิด popover แบรนด์)
- [ ] เช็ค console ไม่มี error · ไม่มีเลื่อนแนวนอน · คอนทราสต์ด้วยสคริปต์
- [ ] รัน better-interface + impeccable audit + accessibility → แก้ข้อที่ร้ายแรง รายงานข้อที่ไม่แก้
- [ ] เปิดหน้าแคมเปญ/Creative/Sync/บิล ดูว่าสีใหม่ไม่ทำให้อ่านไม่ออก
