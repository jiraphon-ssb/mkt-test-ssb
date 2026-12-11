/* หน้าแคมเปญเจาะ 3 ชั้น (สเปก 2026-12-11-campaign-drilldown): ข้อมูลตัวอย่างต้องมีชั้นชุดโฆษณา
   ให้ดูหน้าได้ครบ โดยยอดรวมทุกหน้าเท่าเดิม (ชื่อชุดเป็นป้ายเพิ่ม ไม่แตะตัวเลข) */
import { describe, expect, it } from "vitest";
import { buildMonthAds } from "../src/modules/marketing/data/seedBackfill.js";

const ANCHOR = Date.UTC(2026, 11, 11, 5);

describe("ข้อมูลตัวอย่างมีชุดโฆษณา", () => {
  const cards = buildMonthAds(ANCHOR);

  it("ทุกการ์ดแคมเปญตัวอย่างมี ad_group · แคมเปญละ ≥ 2 ชุด · มีชุดที่มีหลายชิ้นงาน", () => {
    expect(cards.every((c) => typeof c.ad_group === "string" && c.ad_group.length > 0)).toBe(true);
    const sets = new Map(), ads = new Map();
    for (const c of cards) {
      const key = `${c.brand_id}|${c.brief?.channels?.[0]}|${c.campaign}`;
      sets.set(key, (sets.get(key) ?? new Set()).add(c.ad_group));
      const setKey = `${key}|${c.ad_group}`;
      ads.set(setKey, (ads.get(setKey) ?? new Set()).add(c.creative));
    }
    expect([...sets.values()].every((s) => s.size >= 2)).toBe(true);
    expect([...ads.values()].some((s) => s.size > 1)).toBe(true);
  });

  it("ยอดรวมค่าแอดเท่าเดิม (861 การ์ด · ฿198,542)", () => {
    expect(cards.length).toBe(861);
    expect(cards.reduce((n, c) => n + (c.metrics?.spend ?? 0), 0)).toBe(198542);
  });
});
