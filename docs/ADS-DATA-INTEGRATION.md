# Ads data integration

## เป้าหมาย

หน้า Ads ต้องตอบได้ว่าเงินถูกใช้ที่ไหน ได้ผลธุรกิจเท่าไร ข้อมูลใหม่แค่ไหน และตัวเลขทุกตัวมาจากระบบใด โดยไม่รวมยอด attribution ของแพลตฟอร์มกับยอดขายจริงโดยไม่ติดป้ายกำกับ

## ลำดับเชื่อมต่อ

1. **Meta Ads** — แหล่งค่าแอดหลักในช่วงแรก เชื่อมบัญชีต่อแบรนด์และดึงรายวันระดับ account, campaign, ad set และ ad
2. **CRM / Sale** — นำ Lead, มัดจำ, ออเดอร์ และยอดขายจริงมาเป็นฐานคำนวณ ROAS ธุรกิจ
3. **Google Ads** — ดึงรายงานด้วย GAQL และ map conversion action ที่ทีมยืนยัน
4. **TikTok Ads** — ใช้ integrated report สำหรับชุดเล็ก และ async report สำหรับ backfill หรือรายงานขนาดใหญ่
5. **Shopee** — เชื่อม Orders/GMV ก่อน ส่วน Shopee Ads เปิดเมื่อบัญชีและสิทธิ์ API รองรับ พร้อม CSV fallback

## โครงข้อมูล

### `ad_connections`

- `provider`, `external_account_id`, `brand_id`
- `account_name`, `currency`, `timezone`
- `status`, `last_success_at`, `last_error_code`
- OAuth token เก็บแบบเข้ารหัสฝั่ง server เท่านั้น ห้ามส่ง token กลับมาที่ browser

### `ad_daily_facts`

- คีย์: `provider + account + date + campaign + ad_group + ad`
- ค่า: `spend`, `impressions`, `reach`, `clicks`, `leads`, `attributed_conversions`, `attributed_value`
- เก็บ `source_updated_at`, `ingested_at`, `currency`, `timezone`, `attribution_window`
- upsert ด้วยคีย์ต้นทางเพื่อให้รันซ้ำได้โดยยอดไม่บวกซ้ำ

### `ad_creatives`

- คีย์: `connection + external_creative_id + external_ad_id` และผูกกลับ `campaign_id`, `ad_group_id`, `creative_id` ใน daily facts
- เก็บชนิดสื่อ, ข้อความหลัก, headline, description, CTA, destination, permalink และรายการรูป/วิดีโอแบบ metadata
- เก็บ `source_spec` สำหรับ carousel และ dynamic creative เพื่อ audit แต่ไม่ส่ง raw spec ตรงเข้า UI
- ไม่เก็บไฟล์ภาพ/วิดีโอหรือ access token ในตาราง; worker ต่อ URL ใหม่และอัปเดต `media_refreshed_at`

### การอ่านภาพย้อนหลัง

- เมื่อโฆษณาเดียวมีหลาย Creative ให้เลือกตาม `media_refreshed_at` แล้วต่อภาพด้วยคีย์ทั้งสามส่วน แบรนด์ที่มีหลายโฆษณาอ้างโพสต์เดียวกันใช้ภาพล่าสุดในบัญชีเดิม
- หน้า Creative จะลองภาพย่อและภาพเต็มของรายการเดียวกันก่อน เมื่อไม่มีภาพหรือโหลดไม่ได้ และชิ้นงานอยู่ในพื้นที่ที่มองเห็น หัวหน้าทีมจึงเรียก `ads-creative-media` ได้ คิวรวมคำขอซ้ำ แยกบัญชี ครั้งละไม่เกิน 8 ชิ้น สูงสุดสองบัญชีพร้อมกัน และพักบัญชีหนึ่งนาทีเมื่อพบข้อจำกัดโควตาหรือสิทธิ์
- ฟังก์ชันตรวจสิทธิ์เหมือน `ads-preview` และยืนยันบัญชีจาก `ad_creatives` หรือยอดรายโฆษณาก่อนเรียก Meta คืนเฉพาะ URL ภาพและปกที่ตรวจแล้ว ไม่บันทึกไฟล์ ไม่แก้ยอดหรือโพสต์ ไม่ดึงประวัติทุกบัญชีเมื่อเปิดหน้า
- ถ้าโพสต์ถูกลบ สิทธิ์หมด หรือ Meta ไม่ส่งภาพกลับ ให้ตรวจการเชื่อมต่อและลิงก์ต้นทาง แล้วใช้ปุ่มลองโหลดภาพอีกครั้ง Google Ads และ ChatGPT Ads ที่มีเฉพาะตัวเลขไม่ใช้เส้นทางนี้
- หลังอัปเดต ทดสอบภาพปกเดือนปัจจุบันและอัลบั้มก่อนช่วงซิงก์ 30 วัน รวมถึงบัญชีที่ไม่ได้ยืนยันสิทธิ์หัวหน้าทีม หากต้องย้อนรุ่นให้คืนเวอร์ชันเว็บก่อน แล้วจึงยกเลิกฟังก์ชันใหม่ ไม่มีการเปลี่ยน schema

### `business_daily_facts`

- คีย์: `brand + date + order_id`
- ค่า: `lead`, `deposit`, `order`, `net_revenue`, `refund`, `cancelled`
- แหล่งหลักคือ CRM, POS หรือ Marketplace Orders

### `ads_targets` และ `ads_rules`

- เป้าต่อแบรนด์และเดือน: ยอดขาย, งบ, ROAS ขั้นต่ำ, %Ads สูงสุด, CPL สูงสุด
- กฎกลาง: pace tolerance, overspend limit, low ROAS window, stale threshold, missing-data threshold
- ทุกการแก้ไขเก็บผู้แก้ เวลา และค่าก่อน/หลัง

## นิยามกลาง

| KPI | สูตรหรือแหล่งหลัก | หมายเหตุ |
|---|---|---|
| ค่าแอด | `sum(ad_daily_facts.spend)` | แปลงสกุลเงินก่อนรวม |
| ยอดขาย | `sum(business_daily_facts.net_revenue)` | หักยกเลิกและคืนเงิน |
| ROAS ธุรกิจ | ยอดขายจริง ÷ ค่าแอด | KPI หลักของหน้า Overview |
| ROAS Attribution | attributed value ÷ ค่าแอด | แสดงชื่อแยกและ attribution window |
| %Ads | ค่าแอด ÷ ยอดขายจริง | ยอดขายเป็นศูนย์ให้แสดง `—` |
| CPL | ค่าแอด ÷ Lead ที่ผ่านนิยามกลาง | ห้ามรวม messaging start กับ qualified lead |
| Pace งบ | ใช้จริง ÷ งบ เทียบกับวันผ่านไป ÷ วันในเดือน | ใช้ timezone ของบัญชี |

## งานดึงข้อมูล

- Incremental sync ทุก 1 ชั่วโมงสำหรับ 7 วันล่าสุด เพื่อรองรับข้อมูล conversion ที่เปลี่ยนย้อนหลัง
- Daily reconciliation หลังเที่ยงคืนตาม timezone ของบัญชี
- Backfill 90 วันเมื่อเชื่อมบัญชีครั้งแรก โดยแบ่งช่วงและ retry แบบ exponential backoff
- เก็บ raw response แบบจำกัดอายุสำหรับ audit และ debugging แต่หน้าเว็บอ่านจาก normalized facts เท่านั้น
- แสดง `last_success_at`, data freshness และช่องว่างของวันที่บน UI เสมอ
- หลัง incremental facts สำเร็จ ให้ดึง Ads พร้อม Creative เฉพาะรายการที่เปลี่ยน แล้ว upsert ลง `ad_creatives`
- ส่งข้อมูลให้หน้าแคมเปญผ่าน `creative_data` ที่ normalize แล้ว; หากยังไม่มี Creative API ให้เว้นฟิลด์นี้และแสดง `รอ Creative API`
- URL รูป, thumbnail และ preview เป็นข้อมูลชั่วคราว: refresh เป็นรอบและ retry เมื่อได้ 403/404 ห้ามถือเป็น URL ถาวร
- Ad Preview ต้องสร้างฝั่ง backend และส่งเฉพาะ URL ที่ตรวจสอบแล้ว ห้ามนำ HTML จาก API มา `innerHTML` ในหน้าเว็บ

## กฎคุณภาพข้อมูล

- ผลรวมราย campaign ต้องเท่ากับ account total ภายใน tolerance ที่กำหนด
- ค่า spend ติดลบหรือสกุลเงินไม่ตรงต้องเข้า quarantine
- วันที่ไม่มีแถวไม่ถือเป็นศูนย์จนกว่าจะยืนยันว่า sync สำเร็จ
- Conversion ที่ยังไม่มี mapping ไม่รวมใน KPI หลักและแสดงในคิวให้ผู้ดูแลจัดประเภท
- การเปลี่ยน attribution window ต้องขึ้น revision ใหม่ ห้ามนำค่าคนละหน้าต่างมาเปรียบเทียบตรง ๆ

## Data Health และด่านเปิดใช้

หน้าเว็บอ่านสถานะจากหลักฐานของ backend เท่านั้น และห้ามอนุมานว่าเชื่อมสำเร็จจากการมี Account ID โดย mapping ของแต่ละบัญชีรองรับฟิลด์ต่อไปนี้:

- `connectionId`, `oauthStatus` — ยืนยัน OAuth ที่สร้างโดย backend
- `syncStatus`, `lastSuccessAt`, `lastErrorCode`, `missingDays` หรือ `coverageStatus` — ใช้แยกกำลังดึง, ปกติ, ล่าช้า, ช่วงวันที่ขาด และผิดพลาด
- `reconciliation.windows.7d` และ `reconciliation.windows.30d` — เก็บ `localSpend` กับ `remoteSpend` จากรอบตรวจเดียวกัน

เปิดใช้ข้อมูลจริงได้เมื่อบัญชีที่เปิดใช้งานทุกบัญชีผ่านครบทุกข้อ:

1. mapping ถูกต้องและ OAuth ยังใช้งานได้
2. sync สำเร็จล่าสุดไม่เกิน freshness threshold
3. ยอดค่าแอด 7 วันและ 30 วันต่างจากต้นทางไม่เกิน reconciliation tolerance
4. ไม่มี error หรือช่วงวันที่ขาดในบัญชีใด

หากยังไม่มีหลักฐาน ระบบต้องแสดง `ข้อมูลจำลอง`, `รอเชื่อมบัญชี` หรือ `ยังตรวจไม่ได้` และห้ามแสดงสถานะพร้อมใช้

## เอกสารต้นทาง

- [Meta Marketing API — Insights](https://developers.facebook.com/docs/marketing-api/insights)
- [Google Ads API — Reporting](https://developers.google.com/google-ads/api/docs/reporting/overview)
- [Google Ads API — Conversion reporting](https://developers.google.com/google-ads/api/docs/conversions/reporting)
- [TikTok API for Business](https://business-api.tiktok.com/portal/docs)
- [Shopee Open Platform](https://open.shopee.com/)

## ขอบเขตรุ่นแรก

รุ่นแรกเปิด Meta Ads เพียง provider เดียว ใช้ข้อมูลจำลองสำหรับ provider อื่น และยังไม่เปิดการแก้ campaign หรือ budget ที่บัญชีจริง หน้าเว็บอ่านอย่างเดียวจนกว่าจะมี audit log, permission และขั้นยืนยันคำสั่งครบ

## ข้อตกลงกับ SSB PLATFORM (8 ต.ค. 2569)

ท่อ `ads-sync` ฝั่ง platform อ่าน `ad_daily_facts` ตรง (ต้องใช้ชื่อบัญชีแอดรายบัญชี) โดยกรอง `level in ('ad','account')`
และกันนับซ้ำเอง: บัญชี×วันที่มีระดับ `account` ใช้ระดับนั้น

- **ก่อนให้ provider ใดเขียนเฉพาะระดับ `campaign` หรือ `ad_group` ต้องแจ้งฝั่ง platform ก่อน** ไม่งั้นค่าแอดของ provider นั้นหายฝั่งเขาโดยไม่ error — มีเทสกันไว้ที่ `tests/adsLevelContract.test.js`
- แมปแบรนด์ฝั่ง platform: `b_td` = TD · `b_jk` = JD (JK Design) · `b_ta` = TA · `b_jt` = JK (JUNTAKARN) — รหัส `JK` ฝั่งเขาคือ JUNTAKARN ไม่ใช่ `b_jk`
- view `ad_spend_daily` ใช้กติกากันซ้ำเดียวกัน (account > campaign > ad_group > ad) สำหรับผู้ใช้ที่ไม่ต้องการรายบัญชี

## ChatGPT Ads ผ่าน API (10 ธ.ค. 2569)

- provider `openai` ดึงจาก OpenAI Advertiser API แบบอ่านอย่างเดียว (3 endpoint: ข้อมูลบัญชี · insights · events) ด้วย API key ต่อบัญชีที่เก็บเข้ารหัสฝั่ง server · เชื่อมที่หน้าตั้งค่า → ChatGPT Ads → "เชื่อมด้วย API key"
- เขียน `ad_daily_facts` ระดับ **`ad`** (campaign · ad group · ad ครบ) ไม่ใช่ `account` แบบไฟล์อีกแล้ว
- **บัญชีหนึ่งป้อนทางเดียว**: บัญชีที่เลื่อนจากไฟล์เป็น API — รอบดึงจะลบแถวไฟล์ (`level = 'account'`, `import_batch_id is not null`) เฉพาะวันที่ API ส่งแถวมา แล้วบันทึกจำนวนแถวและยอดที่ถูกแทนไว้ใน `ad_sync_runs.summary.superseded` · วันที่ไฟล์มีแต่ API ไม่มี แถวไฟล์อยู่ต่อ · ตัวนำเข้าไฟล์รับเฉพาะบัญชีที่ `config.source = 'file'`
- `leads` ของ `openai` = จำนวนเหตุการณ์ pixel ที่เลือกต่อบัญชี (`config.leadEvent`) ดู **ChatGPT result** ใน `CONTEXT.md` · attribution ล็อก `30d_click_1d_view`
- TEAMDEE ใช้ `conversions` ตั้งแต่ 10 ธ.ค. 2569 17:27 (v0.20.0) · ดึงย้อนหลัง 90 วันใหม่แล้ว · เดิมบ่ายวันเดียวกันใช้ `contact_line_clicked`
- `conversions` = `lead_created` + `contact_line_clicked` + `contact_phone_clicked` ขอใน `/conversions/insights` คำขอเดียว · ตรงคอลัมน์ Conversions ของ Ads Manager (page view ไม่นับ)
- เทียบ Ads Manager หลังดึงใหม่: ต.ค. 0 = 0 · พ.ย. 5 = 5 · 3–9 ธ.ค. 10 = 10 (LINE 9 + Lead 1) · ค่าแอด 3–9 ธ.ค. ฿1,210.41 = ฿1,210.41
- เปลี่ยน `leadEvent` แล้ว ประวัติการดึงที่ใช้เหตุการณ์อื่น (`ad_sync_runs.summary.leadEvent`) ไม่นับว่าครอบคลุม → กด "ดึงค่าแอด" ในหน้า Sync ระบบดึงช่วงนั้นใหม่เอง (v0.19.2)
- key หมดอายุหรือถูกเพิกถอน → authorization เป็น `expired` · วาง key ใหม่แล้วบัญชีกลับมาดึงต่อเอง

ผลเลื่อนขั้นบัญชี TEAMDEE (10 ธ.ค. 2569): API แทนแถวไฟล์ ต.ค.–20 พ.ย. ทั้งหมด ไม่เหลือแถว `account` ของบัญชีนี้ · ยอดไฟล์เทียบ API ช่วงเดียวกัน: 6–10 ต.ค. 728.27 / 728.26 · 22–31 ต.ค. 1,536.55 / 1,536.56 · 1–10 พ.ย. 2,103.89 / 2,111.96 (บาท)

ผลต่อ SSB PLATFORM: แถว `openai` เปลี่ยนจาก `account` เป็น `ad` ยังอยู่ในข้อตกลง `level in ('ad','account')` ยอดรวมรายวันเท่าเดิม · ข้อความแจ้ง: `docs/handoff/2026-12-10-chatgpt-ads-to-ssb-platform.md` (อาร์ตส่งแล้ว 10 ธ.ค. 2569 · platform ตอบว่าผ่าน อ่านถึงเมื่อวาน: `docs/handoff/2026-12-10-chatgpt-ads-reply-from-platform.md`)

## ข้อตกลงกับ SSB PLATFORM: ยอดขาย JUNTAKARN (10 พ.ย. 2569)

อาร์ตเคาะ 10 พ.ย.: นับเฉพาะออเดอร์ช่อง **Facebook + LINE** · ยอดลงวันออเดอร์ · ใช้ฐานเดียวกันทั้งหน้า ads ของ pipeline และ SSB PLATFORM · ฝั่ง platform ดึงผ่านท่อ `ads-sync` เดิม (ไม่เรียกระบบ TMK ตรง)

ท่อ `ads-sync` ฝั่ง platform อ่าน `business_daily_facts` ตรงด้วยกุญแจชุดเดิม (`PIPELINE_SERVICE_KEY`) กรอง `brand_id = 'b_jt'` และ `source = 'tmk'`

| คอลัมน์ | ความหมาย |
|---|---|
| `fact_date` | วันออเดอร์ (order_date ของ TMK) ไม่ใช่วันโอนงวดแรกแบบ OEM |
| `inquiries` · `inquiry_filled` | คนทักช่อง Facebook + LINE · `inquiry_filled = false` = วันนั้นยังไม่ได้กรอกคนทัก ค่า 0 แปลว่าไม่รู้ ไม่ใช่ไม่มีคนทัก |
| `orders` · `orders_new` | ออเดอร์ Facebook + LINE ที่ไม่ยกเลิก · ของลูกค้าใหม่ |
| `gross_revenue` · `revenue_new` | ยอดขายออเดอร์ Facebook + LINE ที่ไม่ยกเลิก · ของลูกค้าใหม่ (บาท) |
| `cancelled` · `cancelled_value` | ออเดอร์ที่ยกเลิก แยกไว้ ไม่อยู่ในยอดขาย |
| `source_updated_at` | เวลาที่รอบดึงเขียนแถวนี้ล่าสุด ใช้ดูว่าข้อมูลสดไหม |

- นับเฉพาะ `source = 'shipnity'` และ `channel in ('Facebook','LINE')` (RPC `jk_ads_daily_facts` ฝั่ง TMK ไฟล์ `20261110-jk-facebook-line.sql` · เดิม 21 ก.ย. Facebook ช่องเดียว)
- เป้ายอดของ JK: RPC รวมเป้าช่อง Facebook + LINE แต่ทีม TMK ไม่ได้ตั้งเป้าช่อง LINE (อาร์ตเคาะ 10 พ.ย.: ไม่ตั้ง) → เป้าที่ได้ = เป้าช่อง Facebook อย่างเดียว ขณะที่ยอดนับ Facebook + LINE · หน้า ads มีเชิงอรรถบอกไว้ · งบแอดยังเป็น Facebook + Instagram = ค่าแอด Meta
- รอบดึงยอด JK อยู่ใน `ads-cron` 07:30–08:20 ดึงถึงวันนี้ → **แถววันนี้ยังไม่ครบวัน ฝั่ง platform ต้องอ่านถึงเมื่อวานเท่านั้น**
- รอบที่ดึงสำเร็จเขียนครบทุกวันในช่วง (วันไม่มีออเดอร์ = 0) · รอบที่ล้มไม่เขียนอะไร แถวเดิมค้างไว้ → ไม่มีแถวของเมื่อวาน หรือ `source_updated_at` เก่ากว่าเช้าวันนี้ = ข้อมูลไม่สด
- `qualified_leads` · `leads_new` · `deposits` · `deposit_value` · `cash_received` · `refunds` ของ JK เป็น 0 ที่ใส่ไว้แทนที่ว่าง ระบบ TMK ไม่มีขั้นเหล่านี้ **ห้ามอ่านเป็นศูนย์** ต้องขึ้น "—"
- คอลัมน์ชุดนี้ล็อกด้วย `tests/jkSalesContract.test.js` · จะเปลี่ยนชื่อหรือความหมาย ต้องแจ้งฝั่ง platform ก่อน
