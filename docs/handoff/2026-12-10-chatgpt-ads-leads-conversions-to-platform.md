แจ้ง SSB PLATFORM: นิยาม `leads` ของ ChatGPT Ads (provider `openai`) เปลี่ยนเป็น Conversions (10 ธ.ค. 2569)

ร่างจากแชทของ ssb-content-pipeline ให้อาร์ตส่ง · ต่อจาก `2026-12-10-chatgpt-ads-reply-from-platform.md` ข้อ 3
สถานะ: **อาร์ตส่งแล้ว 10 ธ.ค. 2569** · รอฝั่ง platform ตอบ

---

**เรื่อง: แก้นิยามในเอกสาร — `leads` ของ ChatGPT Ads (openai) = Conversions ไม่ใช่กด LINE อย่างเดียว (10 ธ.ค. 2569)**

ขอบคุณที่ตรวจละเอียดครับ แจ้งเพิ่มอีกเรื่องเดียว เพื่อให้เอกสารฝั่ง platform ตรงกัน

**1. เปลี่ยนอะไร**
- `leads` ของ provider `openai` เปลี่ยนจาก "กด LINE" (`contact_line_clicked`) เป็น **Conversions** = Lead (`lead_created`) + กด LINE (`contact_line_clicked`) + กดโทร (`contact_phone_clicked`) รวมกัน
- ตรงกับคอลัมน์ Conversions ใน ChatGPT Ads Manager (ไม่นับ page view) · attribution เดิม คลิก 30 วัน + เห็น 1 วัน
- มีผลตั้งแต่ 10 ธ.ค. 2569 17:30 · ดึงย้อนหลังใหม่ทั้ง 90 วันแล้ว

**2. กระทบฝั่ง platform ไหม**
- **ไม่กระทบตัวเลข** — ฝั่ง platform แจ้งแล้วว่าไม่ได้อ่าน `leads` (อ่านแค่ spend · impressions · reach · clicks)
- **spend ไม่เปลี่ยน** · brand_id ไม่เปลี่ยน · ไม่มี provider ใหม่
- รบกวนแก้แค่นิยามในเอกสารฝั่ง platform: "`leads` ของ openai = Conversions (Lead + กด LINE + กดโทร) ไม่ใช่ Lead ที่เซลล์คัด และห้ามบวกกับ leads ของ Meta"

**3. ตัวเลขเทียบ Ads Manager (TEAMDEE)**
| ช่วง | Conversions | กด LINE เดิม |
|---|---|---|
| ต.ค. 2569 | 0 | 0 |
| พ.ย. 2569 | 5 | 5 |
| 3–9 ธ.ค. 2569 | 10 | 9 (ต่าง = Lead 1) |

ขอบคุณครับ

---

## ที่มาของตัวเลข (ไม่ต้องส่ง)
- Ads Manager: หน้า Campaigns ตั้งช่วงวัน timezone Indochina Time · attribution 30 วันคลิก / 1 วันเห็น · คอลัมน์ Conversions / TD LINE click / TD Lead
- DB หลังดึงใหม่ 17:29: `sum(leads)` ของ connection openai ระดับ ad · 9 run `summary.leadEvent = conversions`
