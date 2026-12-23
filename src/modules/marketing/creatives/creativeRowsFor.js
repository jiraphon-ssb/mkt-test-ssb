/* ชิ้นงาน (creative) ของช่วงที่เลือก — ใช้ร่วมระหว่างคลัง Creative กับตัวเลข "เริ่มล้า" ในเมนูปุ่มลอย
   ให้นับจากชุดเดียวกันเสมอ (ย้ายออกมาจาก CreativeLibraryView 9 ธ.ค. 69) */
import { scopeFreshness } from "../ads/adsFreshness.js";
import { analyticsCards } from "../mktAnalytics.js";
import { adsCreativeRows } from "../adsOverview.js";
import { dataCutoff, periodRange, syncedThrough } from "../adsScope.js";
import { latestSpendDay } from "../adsCampaigns.js";

export function creativeRowsFor({ data, ads, inBrandScope, brandFilter, selectedBrand = "all", period, from, to, today, now = new Date() }) {
  // ช่วง "ล่าสุด/นี้" จบที่วันที่มีข้อมูล — หลักเดียวกับภาพรวม/แคมเปญ (ตรวจรอบ 28 ก.ย.)
  const brands = (data.brands ?? []).filter((item) => item.active !== false &&
    (brandFilter === "multi" ? inBrandScope({ brand_id: item.id }) : brandFilter === "all" || item.id === brandFilter));
  const brandSel = brands.some((item) => item.id === selectedBrand) ? selectedBrand : "all";
  const freshness = scopeFreshness(ads.pilot?.summary, inBrandScope, brandSel);
  const dataThrough = freshness ? freshness.through : (ads.source === "meta_pilot" ? syncedThrough(ads.pilot?.summary?.lastSuccessAt) : null) ?? latestSpendDay(analyticsCards(ads.cards));
  const cutoff = freshness ? dataThrough : ads.source === "meta_pilot" ? dataCutoff(today, dataThrough) : null;
  const range = periodRange(period, from, to, now, cutoff);
  const cards = analyticsCards(ads.cards).filter(inBrandScope);
  // ข้อมูลจริง: คำแนะนำไม่ใช้ ROAS ของ Meta — หลักเดียวกับหน้าแคมเปญ (อาร์ตเคาะ 26 ก.ย.)
  const all = adsCreativeRows(cards, range, brands, undefined, { roasFromMeta: ads.source !== "meta_pilot" });
  return { all, cards, brands, brandSel, range, dataThrough, cutoff };
}
