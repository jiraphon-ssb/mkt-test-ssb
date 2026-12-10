import { useMemo } from "react";
import { useApp } from "../modules/marketing/useMkt.jsx";
import { useAdsData } from "../modules/marketing/ads/useAdsData.js";
import { isoDay } from "../modules/marketing/adsScope.js";
import { readReportFilters } from "../modules/marketing/ui/reportFilters.js";
import { buildOverviewModel } from "../modules/marketing/ads/overviewModel.js";

/* จังหวะยอด "เดือนนี้" รายแบรนด์ + วันที่มีค่าแอดล่าสุด — ใช้กับแถบในเมนูปุ่มลอยและแถบบนโลโก้
   เดิมรอหน้าภาพรวมส่งค่ามา (brandPulse) → รีเฟรชที่หน้าอื่นแล้วแถบว่าง / เลือกช่วงอื่นในภาพรวมแล้วแถบหาย
   ตอนนี้คิดเองจากโมเดลภาพรวมชุดเดียวกัน ช่วงเดือนนี้เสมอ (ตรงกับหัว "ยอดเดือนนี้เทียบจังหวะ") · ฐานยอด = ค่าเริ่มของรายงาน */

const pace = (p) => (p?.rev && p.rev.value != null && p.rev.state ? { paceValue: p.rev.value, paceState: p.rev.state } : null);

/** โมเดลภาพรวม → { brands: [{ id, paceValue, paceState }], overall, spendThrough } · ไม่มีโมเดล = null */
export function pulseFromOverview(v) {
  if (!v) return null;
  return {
    brands: v.monthView ? v.brands.flatMap((b) => { const p = pace(b.pace2); return p ? [{ id: b.id, ...p }] : []; }) : [],
    overall: v.monthView ? pace(v.overallPace) : null,
    spendThrough: v.spendThrough ?? null,
  };
}

export function useMonthPulse() {
  const { data, inBrandScope, brandFilter } = useApp();
  const ads = useAdsData();
  const today = isoDay(new Date());
  const { cards, source, mockFallback, sales, salesGoals } = ads;
  const pilotStatus = ads.pilot?.status, lastSuccessAt = ads.pilot?.summary?.lastSuccessAt;
  return useMemo(() => {
    // ยอดจริงยังโหลด/โหลดพัง = ไม่มีตัวเลข (ไม่โชว์จังหวะจากยอดศูนย์)
    if (source === "meta_pilot" && pilotStatus !== "ready") return null;
    const adsIn = { cards, source, mockFallback, sales, salesGoals, pilot: { status: pilotStatus, summary: { lastSuccessAt } } };
    const filters = readReportFilters(new URLSearchParams("period=mtd"), null, { today });
    return pulseFromOverview(buildOverviewModel({ data, ads: adsIn, inBrandScope, brandFilter, filters }));
  }, [data, cards, source, mockFallback, sales, salesGoals, pilotStatus, lastSuccessAt, inBrandScope, brandFilter, today]);
}
