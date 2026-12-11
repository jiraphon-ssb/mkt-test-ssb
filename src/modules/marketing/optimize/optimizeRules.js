/* เกณฑ์หน้า Optimize แอด (สเปก 2026-12-11 ads-optimize ข้อ 5) — ตั้งไว้ที่เดียว ใช้ทั้งตัวตัดสิน ฟีเจอร์เสริม และแท็บกฎ */
export const OPTIMIZE_RULES = {
  windowDays: 7,            // ช่วงที่ใช้ตัดสิน
  increaseBelow: 0.7,       // CPL ≤ 0.7 เท่าของเฉลี่ยแบรนด์ = เพิ่มงบ
  decreaseAbove: 1.5,       // ≥ 1.5 เท่า = ลดงบ
  pauseAbove: 2.5,          // ≥ 2.5 เท่า = ปิด
  increaseStep: 0.2,        // เพิ่มทีละ 20% (ปัดขึ้นหลักสิบ)
  decreaseStep: 0.4,        // ลดทีละ 40% (ปัดลงหลักสิบ)
  minUtilization: 0.9,      // ใช้งบต่อวันไม่ถึง 90% = เพิ่มงบไม่ช่วย
  roasRiseMin: 0.1,         // ROAS 7 วันขึ้นจาก 7 วันก่อน ≥ 10%
  roasRiseMinPurchases: 2,  // และ Meta นับซื้อ ≥ 2 ครั้ง
  confidentResults: 30,     // ผลลัพธ์ ≥ 30 = มั่นใจ
  minDailyBudget: 34.16,    // งบต่อวันขั้นต่ำของบัญชี Meta (THB) — ลดไม่ต่ำกว่านี้
  freshFrequencyShare: 0.8, // ความถี่ถึง 80% ของเกณฑ์ล้า = ถึงเวลาเตรียมชิ้นงานใหม่ (ฟีเจอร์ ข2)
  winnerRatio: 1.5,         // รูปแบบชิ้นงานต่างกัน ≥ 1.5 เท่าถึงพูดว่า "ชนะ" (ฟีเจอร์ ข1)
};

/* ช่องที่หัวหน้าทีมแก้ได้ในแท็บกฎ + ขอบ (สเปก แผนงาน 8) · ค่าอื่นคงค่าเริ่มเสมอ */
const BOUNDS = {
  increaseBelow: [0.3, 1], decreaseAbove: [1.1, 5], pauseAbove: [1.2, 10],
  increaseStep: [0.05, 0.5], decreaseStep: [0.05, 0.5], minUtilization: [0.5, 1], minDailyBudget: [1, 100_000],
};
export const EDITABLE_OPTIMIZE_RULES = Object.keys(BOUNDS);
const numOrNull = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** ค่าที่บันทึกไว้ → เกณฑ์ที่ใช้ได้: ว่าง/ผิด = ค่าเริ่ม · เกินขอบ = ตัดเข้าขอบ · ปิด ≤ ลด = ค่าเริ่มทั้งคู่ (ไม่งั้นไม่มีช่วง "ลดงบ") */
export function normalizeOptimizeRules(raw) {
  const out = { ...OPTIMIZE_RULES };
  for (const [key, [lo, hi]] of Object.entries(BOUNDS)) {
    const v = numOrNull(raw?.[key]);
    if (v != null) out[key] = Math.min(hi, Math.max(lo, v));
  }
  if (out.pauseAbove <= out.decreaseAbove) { out.decreaseAbove = OPTIMIZE_RULES.decreaseAbove; out.pauseAbove = OPTIMIZE_RULES.pauseAbove; }
  return out;
}

/** เกณฑ์ชุดเดียวกันให้หน้าแคมเปญ (decideCampaign opts) — สองหน้าต้องไม่ตัดสินขัดกัน */
export const campaignRuleOpts = (rules) => ({ increaseBelow: rules.increaseBelow, cplHigh: rules.decreaseAbove, cplStop: rules.pauseAbove });
