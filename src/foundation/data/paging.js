/* PostgREST ตัด 1,000 แถว/คำขอ — เดิมอ่านทีละหน้าเรียงต่อกัน (Overview: 17 หน้า ≈ 7 วิ = 83% ของเวลาโหลด)
   ทางแก้ 21 ก.ย. ค่ำ: หน้าแรกขอ count:'exact' มาด้วย แล้วยิงหน้าที่เหลือพร้อมกันทั้งหมดด้วย offset จากนี่ */

/** offset ของหน้าที่เหลือหลังหน้าแรก — count เพี้ยน/หาย = [] (ผู้เรียกจะได้แค่หน้าแรก ไม่พัง) */
export function pageOffsets(total, pageSize) {
  if (!Number.isFinite(total) || total <= pageSize) return [];
  const out = [];
  for (let offset = pageSize; offset < total; offset += pageSize) out.push(offset);
  return out;
}

/** อ่านทุกหน้า: query(offset, opts) → { data, count, error } (PostgREST builder ที่ await ได้)
    หน้าแรก (ขอ count) กับหน้าที่สองยิงพร้อมกัน — ไม่ต้องรอจำนวนก่อนถึงจะรู้ว่ามีหน้าสอง (ประหยัด 1 รอบ)
    แล้วยิงที่เหลือพร้อมกันตามจำนวน · cap = ไม่อ่านเกินกี่แถว (ปัดเป็นหน้า) · หน้าไหนพัง = โยน error */
export async function allPages(query, { page = 1000, cap = Infinity } = {}) {
  const [first, second] = await Promise.all([query(0, { count: "exact" }), query(page)]);
  if (first.error) throw first.error;
  if (second.error) throw second.error;
  const total = Number.isFinite(first.count) ? Math.min(first.count, cap) : null;
  const rest = await Promise.all(pageOffsets(total, page).filter((offset) => offset !== page).map((offset) => query(offset)));
  const failed = rest.find((r) => r.error);
  if (failed) throw failed.error;
  return [...(first.data ?? []), ...(second.data ?? []), ...rest.flatMap((r) => r.data ?? [])];
}
