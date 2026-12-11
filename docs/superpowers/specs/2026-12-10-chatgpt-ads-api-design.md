# ChatGPT Ads: เลิกนำเข้าไฟล์ → ดึงผ่าน Advertiser API (provider `openai`)

วันที่ 10 ธ.ค. 2569 · สถานะ: **อาร์ตอนุมัติแล้ว 10 ธ.ค.** · แผนลงมือ: `docs/superpowers/plans/2026-12-10-chatgpt-ads-api.md` · ต่อจาก `2026-10-08-ads-multi-provider-import-design.md`
ฉบับนี้ผ่านการตรวจหาช่องโหว่ 1 รอบแล้ว (7 ข้อ แก้ครบในเอกสาร)

## ทำไม

spec 8 ต.ค. เขียนว่า "OpenAI ไม่มี API ให้ดึงยอดค่าโฆษณา ไฟล์คือทางเดียว" — **วันนี้ไม่จริงแล้ว**
ตรวจเอง 10 ธ.ค. ในบัญชี ChatGPT Ads ของ TEAMDEE: มี Advertiser API ทางการ และบัญชีไทยสร้าง key เองได้
(Ads Manager → Settings → General → API Keys) · เอกสาร: https://developers.openai.com/ads

ผลของการอยู่กับไฟล์: ต้องมีคน export + อัปทุกครั้ง ได้แค่ยอดเงินรายวันระดับบัญชี
ไม่เห็นแคมเปญ / ad group / คลิก → เทียบไม่ได้ว่าชุดไหนได้ผล (OpenAI ไม่มีรายงานบทสนทนา การเทียบระดับ ad group คือทางเดียว)

## เป้าหมาย

- `ads-cron` รอบเช้าดึงยอด ChatGPT Ads **รายวัน ระดับโฆษณา** เข้า `ad_daily_facts` เอง เหมือน Meta / Google
- หน้าแคมเปญและภาพรวมเห็น ChatGPT Ads ครบ: ค่าแอด · impressions · clicks · ผลลัพธ์จาก pixel
- บัญชีที่เคยป้อนด้วยไฟล์ **เลื่อนขั้นเป็น API ได้โดยประวัติไม่หายและไม่นับซ้ำ**
- โค้ดฝั่งเรา **อ่านอย่างเดียว** แม้ key จะมีสิทธิ์เขียน และ key **ไม่ถูกส่งไปที่อื่นนอกจาก OpenAI**

## ไม่ทำในรอบนี้

- ไม่ส่ง Lead จริงกลับเข้า OpenAI (Conversions API) · ไม่สร้าง/แก้/หยุดแคมเปญผ่าน API
- ไม่แยก country / device / product · ไม่ดึงรายชั่วโมง · ไม่ดึงภาพครีเอทีฟเข้า `ad_creatives`
- ไม่ต่อ `ads-reconcile` (ตรวจยอดกับบิลเป็นของ Meta) · ไม่แก้หน้าบิล
- ไม่เปลี่ยนวิธีรวมยอดผลลัพธ์ข้ามช่องทางของหน้าภาพรวม · ไม่เปลี่ยนข้อตกลงระดับข้อมูลกับ SSB PLATFORM
- ไม่มีทางสลับบัญชีที่เชื่อม API แล้วกลับไปเป็นไฟล์ · ไม่เปลี่ยนพฤติกรรมของ Meta / Google ยกเว้น 2 ข้อ: "ปิดรูเดิม" และการส่ง `provider` ตอนบันทึกการผูกบัญชี (ดูหัวข้อหน้าจอ)
- ไม่ใช้ connector คนกลาง (Supermetrics ฯลฯ): เสียเงิน เพิ่มทอด และอยู่ในโซนเทาของ Advertising Terms §1.4

## ข้อเท็จจริงของ API ที่งานนี้พึ่ง (จากเอกสารทางการ + OpenAPI v2.3.0)

| เรื่อง | ค่า |
|---|---|
| ฐาน | `https://api.ads.openai.com/v1` · header `Authorization: Bearer <key>` |
| key | 1 key = 1 บัญชีแอด · **ไม่มี scope อ่านอย่างเดียว** (key เดียวกันหยุดแคมเปญ/บัญชีได้) · ไม่มีวันหมดอายุในเอกสาร |
| ตรวจ key | `GET /ad_account` → `id, name, status, timezone, currency_code` |
| ยอดรายวัน | `GET /ad_account/insights` · `aggregation_level=ad` · `time_granularity=daily` · `time_ranges[]` (JSON, `date_range`, ปลาย `until` นับรวม) · `fields[]` · `limit` สูงสุด 2000 · หน้าถัดไปใช้ `after` = `last_id` จนกว่า `has_more` เป็น false |
| เหตุการณ์ pixel | `POST /conversions/insights` · `include:["attributed_events"]` · `event_names` · `aggregation_level:"ad"` · `time_granularity:"daily"` · `group_by_entity:true` + `entity_ids` · เกิน 2,000 แถว = HTTP 413 (ไม่แบ่งหน้าให้) · ชื่อเหตุการณ์ที่บัญชีไม่รู้จัก = HTTP 400 |
| ความสด | impressions/clicks ภายในนาที · spend ตามหลังหลายชั่วโมง · conversion อย่างน้อย 1 วัน และยังขยับย้อนหลังได้ · คำตอบมีก้อน `coverage` บอกว่ายอดนิ่งถึงชั่วโมงไหน |
| ย้อนหลัง | รายวัน 365 วัน |
| โควตา | 600 คำขอ/นาที ต่อ endpoint — งานนี้ใช้ไม่ถึง 1% |
| ค่าว่าง | `null` = ไม่รู้ ไม่ใช่ศูนย์ (ตรงกับกติกาเดิมของเรา) |
| attribution | ค่าเริ่มต้นเปลี่ยนเมื่อ 30 ก.ย. เป็น คลิก 30 วัน + เห็น 1 วัน นับตามวันที่เห็น/คลิกแอด |

**สิ่งที่ยังไม่เคยเห็นของจริง:** รูปคำตอบจริงของบัญชีเรา — ชื่อฟิลด์วันที่ · `id` จาก `GET /ad_account` ตรงกับรหัส `adacct_…` ที่หน้าเพิ่มบัญชีแบบไฟล์ให้กรอกไหม (`FileAccountDialog.jsx`) · `reach` รายวันมีไหม · เหตุการณ์ pixel ชื่อไหนมียอด
→ กติกาเดิมของ repo ใช้ต่อ: **ไม่เห็นคำตอบจริง ไม่เขียนตัวแปลง** (ขั้น 0)

## ปิดรูเดิมก่อน — ต้องเสร็จก่อนเก็บ key ตัวแรก

ตรวจโค้ด 10 ธ.ค. เจอ 3 จุดที่หยิบ token จาก `ad_provider_authorizations` **โดยไม่ดู provider** แล้วยิงไป Meta:

| จุด | ทำอะไรอยู่ |
|---|---|
| `ads-cron/index.ts` (ช่วงเก็บ snapshot) | เลือก authorization ทุก provider → `pickSnapshotAuthorization` หยิบตัวแรกที่ยังใช้ได้ → ส่งเป็น token ไป Graph API |
| `ads-snapshot/index.ts` | แบบเดียวกัน |
| `ads-oauth-disconnect/index.ts` | provider ที่ไม่ใช่ google ตกไปเรียก `DELETE /me/permissions` ของ Meta ด้วย token นั้น |

ถ้าเก็บ key ของ OpenAI ลงตารางนี้โดยไม่แก้ → key ที่หยุดบัญชีแอดได้จะถูกส่งให้ Meta
**เป็นรูที่มีอยู่แล้ววันนี้กับ refresh token ของ Google** (แถว Google มีสิทธิ์ถูกหยิบเหมือนกัน) — ควรแก้ไม่ว่างานนี้จะไปต่อหรือไม่

วิธีปิด (แก้ที่โครง ไม่ใช่ไล่อุดทีละจุด):
- helper เดียว `decryptTokenFor(authorization, provider)` โยน error ถ้า provider ไม่ตรง · ทุกจุดเรียกผ่านตัวนี้
- สองจุด snapshot กรอง `provider = 'meta'` ตั้งแต่ query และ `pickSnapshotAuthorization` ตรวจซ้ำ
- `ads-oauth-disconnect` แยกทางตาม provider ชัดเจน: `meta` · `google` · `openai` (ไม่มีขั้นถอนสิทธิ์ที่ปลายทาง) · ไม่รู้จัก = ไม่ยิงออกนอก
- `ads-sync` แยก 3 ทางชัดเจน ไม่มี `else` ที่ตกไป Meta · provider ไม่รู้จัก = หยุดก่อนถอดรหัส
- **เทสสัญญา:** ไม่มีไฟล์ไหนนอก `adsOAuth.ts` เรียก `decryptToken(` ตรง
- จุดที่ตรวจแล้วว่ากันไว้อยู่: `ads-creatives` · `ads-preview` · `ads-reconcile` (ทั้งสามเช็ค `provider = 'meta'`)

## ทางเลือกที่ตัดสินแล้ว

### เก็บ key ที่ไหน
1. **เข้ารหัสเก็บในฐาน ทางเดียวกับ token ของ Meta/Google (เลือก)** — อาร์ตวาง key ในหน้า Sync เอง
   Edge Function ตรวจ key กับ OpenAI แล้วเข้ารหัสด้วย `encryptToken` เดิม เก็บใน `ad_provider_authorizations`
   ดี: หลายแบรนด์ได้ · เปลี่ยน key ได้จากหน้าจอ · ใช้ท่อเดิมทั้งเส้น (`authorization_id` → `ads-sync`) · key ไม่ผ่านแชทและไม่ผ่านมือคนที่สาม
2. Edge Function secret — งานน้อยกว่า แต่ได้บัญชีเดียว เปลี่ยน key ต้องเข้า Supabase และ `ads-sync` ต้องมีทางพิเศษเพราะ connection ไม่มี authorization → ไม่เลือก

### ไฟล์กับ API — ใครชนะ (คำถามที่ spec 8 ต.ค. ค้างไว้)
**บัญชีหนึ่งป้อนได้ทางเดียว: ไฟล์ หรือ API ไม่ปนกัน และเลื่อนขั้นได้ทางเดียว (ไฟล์ → API)**

ทำไม: view `ad_spend_daily` และ SSB PLATFORM ให้ระดับ account ชนะ ad แต่หน้าเว็บนี้ (`adsFacts.js`) ให้ ad ชนะ account — ปล่อยอยู่คู่กัน สองระบบโชว์คนละเลข

- ตัวตนของบัญชี = `(provider, external_account_id)` ตามเดิม · เชื่อม key แล้ว **รหัสจาก API ตรงกับแถวแบบไฟล์** → upsert ลงแถวเดิม (ตามที่ `FileAccountDialog` ตั้งใจไว้) `config.source` หายไป = กลายเป็นบัญชี API ประวัติอยู่ใต้ connection เดียว
- **ไม่ตรง = หยุด ไม่เดา** (ผิดแล้วสองแถวถูกบวกกัน):
  - แบรนด์เดียวกันมีแถวไฟล์ของ `openai` ที่รหัสไม่ตรงกับ API → `FILE_CONNECTION_EXISTS` หน้าจอให้อาร์ตเลือกเองว่า "แทนแถวนี้" (ส่ง `replaceConnectionId`) — แทนแล้วแถวนั้นถูกแก้รหัสเป็นของ API
  - รหัสตรงแต่แถวอยู่คนละแบรนด์กับที่เลือก → `ACCOUNT_ON_OTHER_BRAND` ไม่ย้ายแบรนด์ให้เอง
  - แบรนด์มีแถวไฟล์มากกว่า 1 → ต้องเลือกแถวเดียว แถวที่เหลือไม่แตะ
- วันไหน API เขียนสำเร็จ → แถวจากไฟล์ (`level='account'` ที่มี `import_batch_id`) ของ**วันนั้น**ถูกลบใน transaction เดียวกัน · วันที่ API ไม่มีข้อมูล แถวไฟล์อยู่ต่อ
- ตอนเลื่อนขั้น ตั้ง `backfillDays` ให้ครอบถึงวันแรกที่มีแถวไฟล์ (เพดาน 180 วันเดิม) เพื่อให้ประวัติทั้งหมดได้รายละเอียดระดับโฆษณา
- RPC นำเข้าไฟล์รับเฉพาะ connection ที่ `config.source = 'file'` → บัญชี API รับไฟล์ไม่ได้ **แม้ key จะถูกถอดไปแล้ว**
- key ถูกถอด / คนวางออกจากทีม → connection ยังเป็นบัญชี API สถานะ "ต้องวาง key ใหม่" ไม่มีข้อมูลใหม่เข้าจนกว่าจะวาง · ประวัติอยู่ครบ
- หลักฐานตอนเลื่อนขั้น: `summary.superseded` ของแต่ละรอบบอกว่าลบแถวไฟล์กี่แถว รวมกี่บาท เทียบกับยอด API ของวันเดียวกัน

### ระดับข้อมูล
เขียน `level = 'ad'` — อยู่ในข้อตกลงกับ platform (`'ad','account'`) เทส `adsLevelContract` ไม่ต้องแก้
ฝั่ง platform จะเห็น provider `openai` เปลี่ยนจากแถวระดับบัญชีเป็นระดับโฆษณา (ยอดรวมเท่าเดิม) → แจ้งให้ทราบ ไม่ต้องรออนุมัติ

## กติกาตัวเลข

| ช่องใน `ad_daily_facts` | มาจาก | หมายเหตุ |
|---|---|---|
| `fact_date` | วันของแถวตาม timezone บัญชี | ขอช่วงวันด้วย timezone ของ connection · แถวนอกช่วงที่ขอ = รอบนั้นล้ม ไม่เขียน |
| `campaign_id/name` `ad_group_id/name` `ad_id/name` | ฟิลด์ชื่อเดียวกัน | `ad_id` ว่าง = รอบนั้นล้ม |
| `spend` | `spend_micros ÷ 1,000,000` ถ้าไม่มีใช้ `spend` | หารที่เดียว ปัด 4 ตำแหน่ง แบบ Google |
| `impressions` `clicks` | ตรงตัว | |
| `reach` | `reach` ถ้า API ให้รายวันระดับโฆษณา | ไม่ให้ = `null` ห้ามเอาค่าอื่นมาแทน |
| `link_clicks` | — | `null` เสมอ (OpenAI ไม่แยก) |
| `leads` | จำนวนเหตุการณ์ pixel ที่เลือก (`attributed_event_count`) | ดูข้างล่าง |
| `attributed_conversions` `attributed_value` | — | `null` (TD ไม่ได้ส่ง `order_created`) |
| `attribution_window` | `"30d_click_1d_view"` | ส่งค่า attribution **ชัดทุกคำขอ** (คลิก 30 · เห็น 1 · นับตามวันแอด) ไม่พึ่งค่าเริ่มต้นของบัญชี — ตรงกับที่ Ads Manager โชว์ และ OpenAI เปลี่ยนค่าเริ่มต้นอีกก็ไม่กระทบ |

**`leads` คืออะไร:** เหตุการณ์ที่ pixel บนเว็บนับ **ไม่ใช่ Lead ที่เซลล์คัดแล้ว**
- เลือกได้ต่อบัญชี (`config.leadEvent`) · ค่าเริ่มต้น `lead_created` · ตัวเลือกอื่นที่ pixel ของ TD ส่งอยู่: `contact_line_clicked` `contact_phone_clicked`
- รายงานเหตุการณ์ตอบมาแล้ว = ใส่จำนวน ไม่มีเหตุการณ์ = `0` (แบบเดียวกับที่ Meta/Google เขียนยอด "ณ ตอนนี้" แล้วรอบถัดไปทับ)
  **ห้ามเขียน `null` ในรอบปกติ** — `completeSum` ใน `adsOverview.js` และ `rollup` ใน `adsCampaigns.js` ทำให้ `null` แถวเดียวล้มตัวเลขผลลัพธ์ของทั้งแบรนด์
- ชื่อเหตุการณ์ต้อง**ผ่านการตรวจกับ OpenAI ตอนบันทึกการผูก** (ยิงรายงานเหตุการณ์ 1 ครั้ง) ไม่ผ่าน = ไม่บันทึก
- ถ้าภายหลัง OpenAI ตอบ 400 ว่าไม่รู้จักชื่อ → รอบนั้นล้มด้วย `OPENAI_EVENT_UNKNOWN` ไม่เขียนอะไร (ของเดิมอยู่ครบ) ข้อความบอกให้เลือกเหตุการณ์ใหม่ — ดังและแก้ได้ในขั้นเดียว ดีกว่าเขียนค่าว่างแล้วตัวเลขแบรนด์หายเงียบ
- ความผิดพลาดอื่น (5xx หลังลองซ้ำ · 413 ที่แบ่งแล้วยังเกิน) = รอบนั้นล้ม ไม่เขียนอะไร

**รวมกับช่องทางอื่นยังไง:** ตามแบบที่ Google เป็นอยู่วันนี้ — ยอด `leads` เข้าตัวเลข "ผลลัพธ์" และต้นทุนต่อผลลัพธ์รวมของแบรนด์ โดยแต่ละช่องทางมีป้ายของตัวเอง
ป้ายของ ChatGPT Ads มาจากเหตุการณ์ที่เลือก (`lead_created` → "Lead (pixel)" · `contact_line_clicked` → "กด LINE") — ต้องแก้ 2 จุดที่ฝังป้ายไว้: `resultLabelOf` ใน `adsOverview.js` และ `resultEvent/resultLabel` ใน `adsFacts.js`
การ**แยก**ผลลัพธ์ ChatGPT ออกจากยอดรวมแบรนด์ไม่อยู่ในรอบนี้ (ต้องรื้อโมเดลหน้าภาพรวม)

**ดึงซ้ำย้อนหลังกี่วัน:** ใช้ **3 วันล่าสุดเท่ากับ Meta/Google** (`REFRESH_DAYS` ใน `adsBackfill.js` ใช้ร่วมกันทั้ง cron และเบราว์เซอร์ — ไม่แตะ)
- spend นิ่งช้าหลายชั่วโมง รอบ 07:30 อาจได้ยอดเมื่อวานไม่ครบ → รอบวันถัดไปทับให้เอง
- ข้อจำกัดที่รู้: เหตุการณ์ pixel ที่เกิดช้ากว่า 3 วันหลังคลิกจะไม่ถูกเก็บ → `leads` อาจต่ำกว่า Ads Manager เล็กน้อย · รอบนี้ไม่มีเครื่องมือดึงซ้ำวันเก่า · รับได้เพราะตัวตัดสินจริงคือ Lead ที่เซลล์ติดป้าย
- บันทึก `coverage` ของคำตอบลง `summary` ทุกรอบ (ยอดนิ่งถึงเมื่อไร) — รอบนี้ยังไม่ทำหน้าจอให้

## ส่วนประกอบ

### ก. ตัวแปลงล้วน — `supabase/functions/_shared/openaiAdsReports.js` (ใหม่)
โครงเดียวกับ `googleAdsReports.js`: ไม่แตะฐาน ฉีด `fetch` กับ `sleep` ได้ เทสโดยไม่ต่อเน็ต
- สร้าง URL/ body ของ 3 คำขอ · แปลงแถว → แถว `ad_daily_facts` · รวมจำนวนเหตุการณ์เข้า `leads`
- รหัสความผิดพลาดที่หน้าจอแปลไทยได้ (`OPENAI_KEY_INVALID` 401 · `OPENAI_NOT_PERMITTED` 403 · `OPENAI_RATE_LIMIT` 429 · `OPENAI_UNAVAILABLE` 5xx · `OPENAI_REPORT_TOO_LARGE` 413 · `OPENAI_EVENT_UNKNOWN` · `OPENAI_ROW_INVALID` · `OPENAI_ERROR`) · ลองซ้ำเฉพาะ 429/5xx · 401 = สถานะ "ต้องวาง key ใหม่"
- **รายการ endpoint ที่อนุญาตมี 3 ตัวเท่านั้น** (`GET /ad_account` · `GET /ad_account/insights` · `POST /conversions/insights`) ประกาศเป็นค่าคงที่ ตัวยิงปฏิเสธ path อื่นและ host อื่น

### ข. ตัวรวมงาน — `collectOpenAiFacts` ใน `adsSyncJob.js`
ลายเซ็นแบบ `collectGoogleFacts` · แบ่งช่วงทีละ 7 วัน · ไล่หน้าจนหมด · เอา `ad_id` ของช่วงนั้นไปขอเหตุการณ์ · เจอ 413 แบ่งช่วงครึ่งแล้วลองใหม่ · คืน `{ facts, summary }`

### ค. รับ key — Edge Function `ads-key-connect` (ใหม่ · team_lead เท่านั้น)
รับ `{ provider: "openai", apiKey }` → `GET /ad_account` ด้วย key นั้น → ผ่านแล้วเข้ารหัสเก็บ:
- `ad_provider_authorizations`: `provider='openai'` · `user_id` = คนวาง · `provider_user_id` = รหัสบัญชีจาก API · `expires_at = null`
- `ad_authorized_accounts`: รหัส · ชื่อ · สกุลเงิน · timezone จาก API · `account_status = null` (บัญชีที่หยุดอยู่ยังต้องดึงประวัติได้)
- ตอบกลับแค่ ชื่อบัญชี · สกุลเงิน · timezone · สถานะ — **ไม่ส่ง key กลับ ไม่ log key**
- วาง key ใหม่ของบัญชีเดิม = ทับของเดิม (ทางหมุน key) แล้วบันทึกการผูกซ้ำ = กลับมาทำงาน
- เลิกเชื่อม: `ads-oauth-disconnect` ทาง `openai` (ลบแถว ไม่ยิงออกนอก) — อาร์ตลบ key ใน Ads Manager เอง

### ง. ผูกกับแบรนด์ — `ads-connections` + `planConnections`
- รับ `provider: "openai"` · รูปรหัสบัญชีใช้ตามที่เห็นจากคำตอบจริง
- กติกาเลื่อนขั้นและรหัส error ตามหัวข้อ "ไฟล์กับ API" · ตรวจชื่อเหตุการณ์กับ OpenAI ก่อนบันทึก
- config ของ `openai`: `leadEvent` (รายการที่อนุญาต) · `backfillDays` · attribution ตายตัว

### จ. ดึงและเขียน — `ads-sync` · `ads-cron`
- `ads-sync`: ทาง `openai` → `collectOpenAiFacts` ด้วย key ที่ถอดรหัสผ่าน `decryptTokenFor` → `ads_replace_daily_facts(..., p_supersede_file := true)`
- **ตัวกันผลว่างของ `openai`:** ถือว่าผิดปกติ (รอบล้ม ไม่แตะของเดิม) เมื่อช่วงนั้นเคยมีแถวระดับโฆษณา **หรือ** มีแถวไฟล์ที่ยอดเงิน > 0 — แถวไฟล์ยอด 0 ไม่นับ (ไม่งั้นบัญชีที่หยุดยิงจะล้มทุกรอบ) · ของ Meta/Google ไม่แตะ
- `ads-cron`: เพิ่ม `openai` ในชุดที่ดึงประจำวัน (เติมช่องว่างย้อนหลังเองตามกลไกเดิม) · งานตรวจยอดกับภาพครีเอทีฟยังเป็นของ Meta อย่างเดียว

### ฉ. ฐานข้อมูล — migration 1 ไฟล์ (+ สำเนาเลขลำดับใน `src/supabase/migrations/` + ไฟล์ rollback ตามธรรมเนียม)
1. `ad_provider_authorizations.provider` ยอม `'openai'`
2. `ads_replace_daily_facts` เพิ่มพารามิเตอร์ `p_supersede_file boolean default false` — เป็น true แล้วลบแถว `level='account'` ที่ `import_batch_id is not null` ของ connection นั้น **เฉพาะวันที่อยู่ใน `p_rows`** และเติม `superseded {rows, spend}` ลง summary · ค่าเริ่มต้น false = Meta/Google ทำงานเหมือนเดิมทุกอย่าง
3. `mkt_ads_import_facts` รับเฉพาะ connection ที่ `config->>'source' = 'file'`

ไม่มีตารางใหม่ ไม่มีคอลัมน์ใหม่

### ช. หน้าจอ
(แก้ 10 ธ.ค. ตอนเขียนแผน: ที่เชื่อม + ผูกแบรนด์ของ Meta/Google อยู่ใน**หน้าตั้งค่าข้อมูลโฆษณา** `AdsControlCenter.jsx` ไม่ใช่หน้า Sync — ChatGPT Ads ใช้ที่เดียวกัน ได้ตัวเลือกบัญชีและช่อง "ผลลัพธ์ที่ใช้วัด" เดิมมาเลย)
- หน้าตั้งค่า แท็บบัญชี: การ์ด ChatGPT Ads ย้ายเข้ากลุ่ม "เชื่อมได้แล้ว" · ปุ่มเชื่อมเปิดกล่องวาง key (ช่องแบบรหัสผ่าน ไม่เก็บใน state หลังส่ง) → โชว์ชื่อบัญชีที่ OpenAI ตอบ → เลือกบัญชีให้แบรนด์ + เหตุการณ์ผลลัพธ์ในแถวเดิม → บันทึก (ระบบถามเรื่องแทนแถวไฟล์ในขั้นนี้ ถ้าเข้าเงื่อนไข)
- **บั๊กเดิมที่ต้องแก้ไปด้วย:** `apiClient.ads.saveConnections(mappings, source)` ไม่รับตัวที่สาม หน้าตั้งค่าส่ง `providerId` ไปแล้วถูกทิ้ง → ฝั่ง server เข้าใจเป็น `meta` ทุกครั้ง (Google ผูกบัญชีจากหน้าจอไม่เคยสำเร็จจริง) · งานนี้ต้องส่ง `provider` จึงแก้ให้ Google ได้ไปด้วย
- หน้า Sync: แถวสถานะ "ค่าแอด ChatGPT Ads" (เชื่อมอยู่ · ผิดพลาด · ต้องวาง key ใหม่) · ข้อความ error ภาษาไทยใน `adsSyncMessages.js` · แก้คำบนการ์ดนำเข้าไฟล์ที่บอกว่า ChatGPT ไม่มี API
- ปุ่ม "ดึงค่าแอด" ของหน้า Sync (`runAdsSync` วันนี้ดึงเฉพาะบัญชี Meta) รวมบัญชี ChatGPT Ads ที่เชื่อม API ด้วย — ขั้น Creative ยังเป็นของ Meta · Google ไม่แตะ
- `adsConnectorContract.js`: `openai` มี `metrics` ครบ + `leadEvents` + แก้คอมเมนต์ที่บอกว่าไม่มี API
- ป้ายผลลัพธ์ 2 จุด (`adsOverview.js` · `adsFacts.js`) ตามหัวข้อกติกาตัวเลข
- บัญชีที่เชื่อม API แล้วหายจากรายการนำเข้าไฟล์เอง (ตัวกรอง `config.source === 'file'` เดิม)
- **ข้อควรระวัง:** ตอนเขียนเอกสารนี้มีงานค้างไม่ commit ของเซสชันอื่นใน `apiClient.js` · `adsFacts.js` · `AdsControlCenter.jsx` · `SyncStatusView.jsx` และอีกหลายไฟล์ — งานนี้ทำใน worktree แยก และขั้นหน้าจอเริ่มหลังงานนั้น commit

## ความปลอดภัย

key นี้หยุดแคมเปญและหยุดบัญชีได้ จึงถือเป็นความลับระดับเดียวกับ token ของ Meta
- ปิดรูเดิม 3 จุดก่อนเก็บ key ตัวแรก (หัวข้อบน)
- เข้ารหัส AES-GCM ด้วย `ADS_TOKEN_ENCRYPTION_KEY` เดิม · ตารางเก็บเปิดเฉพาะ service role · เบราว์เซอร์ไม่มีทางอ่านกลับ
- เฉพาะ team_lead วางได้ · key ผูกกับคนวาง คนนั้นออกจากทีม = key เลิกถูกใช้ (กติกาเดิม)
- โค้ดเรียกได้แค่ 3 endpoint อ่านอย่างเดียวบน host เดียว + **เทสสัญญา** สแกนโมดูลว่าไม่มี path/method อื่นหลุดเข้ามา
- key ไม่ผ่านแชท ไม่อยู่ใน repo ไม่อยู่ใน log · ใช้ตาม Advertising Terms (ไม่ scrape หน้า Ads Manager)
- ก่อนเปิด PR รัน `/security-review` (แตะที่เก็บ credential)

## การทดสอบ

- ตัวอย่างคำตอบจริง (ปิดรหัสและชื่อแล้ว) เก็บเป็น fixture → เทสตัวแปลง: หน่วยเงิน · `null` ไม่กลายเป็น 0 · วันนอกช่วง · แถวไม่มี `ad_id`
- เทสตัวรวมงานด้วย fetch ปลอม: หลายหน้า · 429 แล้วลองซ้ำ · 413 แล้วแบ่งช่วง · ชื่อเหตุการณ์ไม่รู้จัก = รอบล้ม · ไม่มีเหตุการณ์ = 0
- เทส `planConnections`: ผูกใหม่ · รหัสตรงแถวไฟล์ = เลื่อนขั้น · รหัสไม่ตรง = `FILE_CONNECTION_EXISTS` · คนละแบรนด์ = `ACCOUNT_ON_OTHER_BRAND` · แทนแถวที่เลือก
- เทสตัวกันผลว่าง: แถวไฟล์ยอด 0 ไม่ทำให้ล้ม · แถวไฟล์ยอด > 0 ทำให้ล้ม
- เทส cron: `openai` อยู่ในรอบประจำวัน · snapshot หยิบเฉพาะ authorization ของ Meta
- เทสสัญญา 2 ตัว: อ่านอย่างเดียว 3 endpoint · ไม่มีใครเรียก `decryptToken(` ตรง
- `adsLevelContract` และชุดเทสเดิมทั้งหมดต้องเขียวเท่าเดิม (บันทึกจำนวนก่อนเริ่ม)
- **หลักฐานปลายทาง:** ยอด 7 วันที่ผ่านมาจาก API = ยอดใน Ads Manager ช่วงเดียวกัน ตรงถึงหลักบาท + ค่า `superseded` ของรอบเลื่อนขั้น

## ลำดับงาน

| ขั้น | ทำอะไร | แตะ Supabase/Vercel |
|---|---|---|
| 0 | อาร์ตสร้าง key ใน Ads Manager แล้วรันสคริปต์ส่องคำตอบในเครื่องตัวเอง (key อยู่ใน env ของ terminal ไม่ผ่านแชท) → ได้ fixture ที่ปิดรหัสแล้ว + ตารางว่าเหตุการณ์ pixel ชื่อไหนมียอด 30 วัน | ไม่ |
| 1 | ปิดรูเดิม 3 จุด + เทสสัญญา (แยก commit ของตัวเอง ปล่อยก่อนได้) | แก้โค้ดไม่แตะ · **deploy = ขออนุมัติ** |
| 2 | ตัวแปลง + ตัวรวมงาน + `planConnections` + เทสทั้งหมด (ออฟไลน์) | ไม่ |
| 3 | เขียน migration + rollback · `ads-key-connect` · แก้ `ads-sync` `ads-cron` `ads-connections` | **ขออนุมัติก่อน apply / deploy ทีละครั้ง** |
| 4 | หน้าจอ | deploy = ขออนุมัติ |
| 5 | เชื่อมจริง → กดดึง → เทียบยอดกับ Ads Manager → แก้เอกสาร (`ADS-DATA-INTEGRATION.md` · `CONTEXT.md` · หมายเหตุท้าย spec 8 ต.ค.) + แจ้ง platform | ใช้ของจริง |

ขั้น 0–2 ไม่แตะอะไรนอกเครื่อง ทำได้ทันทีหลังอนุมัติ design · ทุกขั้น commit ต่อเมื่ออาร์ตสั่ง

## สิ่งที่ต้องให้อาร์ตเคาะ

1. **เหตุการณ์ไหนลงช่องผลลัพธ์** — ค่าเริ่มต้น `lead_created` · ถ้าลูกค้า TD ส่วนใหญ่ติดต่อทาง LINE `contact_line_clicked` เทียบกับ "ทัก" ของ Meta ได้ตรงกว่า (ยอดนี้ถูกบวกเข้าผลลัพธ์รวมของแบรนด์ด้วย) → เสนอให้ตัดสินหลังขั้น 0 เมื่อเห็นยอดจริงของแต่ละเหตุการณ์
2. **รูเดิมเรื่อง token** — แก้เป็นขั้น 1 ของงานนี้ (ค่าเริ่มต้น) หรือให้แยกไปแก้ก่อนเลย
3. **แจ้งฝั่ง SSB PLATFORM** — ผมร่างข้อความให้ อาร์ตเป็นคนส่ง
