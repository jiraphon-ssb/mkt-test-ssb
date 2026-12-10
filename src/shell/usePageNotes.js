import { useMemo } from "react";
import { useApp } from "../modules/marketing/useMkt.jsx";
import { useAdsData } from "../modules/marketing/ads/useAdsData.js";
import { isoDay } from "../modules/marketing/adsScope.js";
import { readReportFilters } from "../modules/marketing/ui/reportFilters.js";
import { buildCampaignsModel } from "../modules/marketing/campaigns/campaignsModel.js";
import { creativeRowsFor } from "../modules/marketing/creatives/creativeRowsFor.js";
import { campaignsNote, creativesNote, overviewNote, syncNote } from "./pageNotes.js";

/* คำสั้นข้างชื่อหน้าในเมนู — คิดจาก "เดือนนี้ + แบรนด์ที่ดู" ด้วยโมเดลชุดเดียวกับหน้านั้น (ไม่คิดสูตรใหม่)
   เรียกเฉพาะตอนแผงเปิด (คอมโพเนนต์รายการหน้าอยู่ในแผง) · ยอดจริงยังโหลด = ยังไม่ขึ้นคำ ไม่เดา
   (9 ธ.ค. 69 ลองย้ายไปคิดที่ปุ่ม — เปิดเมนูไม่เร็วขึ้น วัด 50–75 vs 75–77ms ใน dev จึงคงไว้ที่แผง)
   บิลและกระทบยอดต้องดึงผลตรวจจากฐานแยก จึงยังไม่มีคำ */
export function usePageNotes(brandId, pace) {
  const { data, inBrandScope, brandFilter } = useApp();
  const ads = useAdsData();
  const today = isoDay(new Date());
  const loading = ads.source === "meta_pilot" && ["idle", "loading"].includes(ads.pilot?.status);

  const { cards, source, mockFallback, sales, salesGoals } = ads;
  const pilotStatus = ads.pilot?.status, lastSuccessAt = ads.pilot?.summary?.lastSuccessAt;
  const work = useMemo(() => {
    if (loading || pilotStatus === "error") return {};
    // ส่งเฉพาะฟิลด์ที่โมเดลใช้ — ตัว ads เป็นออบเจกต์ใหม่ทุกครั้งที่วาด ใส่ทั้งก้อน = คิดใหม่ทุกเฟรม
    const adsIn = { cards, source, mockFallback, sales, salesGoals, pilot: { status: pilotStatus, summary: { lastSuccessAt } } };
    const filters = readReportFilters(new URLSearchParams(brandId && brandId !== "all" ? `period=mtd&brand=${brandId}` : "period=mtd"), null, { today });
    const campaigns = buildCampaignsModel({ data, ads: adsIn, inBrandScope, brandFilter, filters, todayLocal: today });
    const { all } = creativeRowsFor({ data, ads: adsIn, inBrandScope, brandFilter, period: "mtd", from: filters.from, to: filters.to, today });
    const creatives = all.filter((r) => !brandId || brandId === "all" || r.brandId === brandId);
    return { mkt_campaigns: campaignsNote(campaigns.rows), mkt_creatives: creativesNote(creatives) };
  }, [data, cards, source, mockFallback, sales, salesGoals, pilotStatus, lastSuccessAt, inBrandScope, brandFilter, brandId, today, loading]);

  return {
    mkt_ads: overviewNote(pace),
    ...work,
    mkt_sync: syncNote({ source, status: pilotStatus, lastSuccessAt }),
  };
}
