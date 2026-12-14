import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";

describe("วันที่ธุรกิจของรายงานแอด", () => {
  it.each(["Asia/Bangkok", "America/Los_Angeles", "Pacific/Auckland", "UTC"])("ขอบวันไทยและการเทียบเดือนเหมือนกันใน %s", (TZ) => {
    const script = `
      import { periodRange, sameDatesLastMonth, syncedThrough, factsNeedFrom, isoDay, monthGrid, rangeLabel } from "./src/modules/marketing/adsScope.js";
      import { targetPaceSeries } from "./src/modules/marketing/ads/trendSeries.js";
      const at = new Date("2026-12-14T00:30:00Z");
      const month = periodRange("mtd", null, null, at, syncedThrough(at));
      const march = periodRange("custom", "2024-03-01", "2024-03-31");
      console.log(JSON.stringify({
        today: isoDay(at), through: syncedThrough(at), month,
        before: sameDatesLastMonth(march), feb: monthGrid(2024, 1).flat().filter(Boolean).length,
        label: rangeLabel("2025-12-31","2026-01-01"),
        pace: targetPaceSeries([month.start], 310), need: factsNeedFrom({period:"mtd"}, "2026-12-14"),
        midnight: [isoDay(new Date("2026-12-31T16:59:59.999Z")), isoDay(new Date("2026-12-31T17:00:00Z"))]
      }));
    `;
    const result = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", script], { env: { ...process.env, TZ }, encoding: "utf8" }));
    expect(result).toEqual({
      today: "2026-12-14", through: "2026-12-13",
      month: { start: "2026-11-30T17:00:00.000Z", end: "2026-12-13T17:00:00.000Z" },
      before: { start: "2024-01-31T17:00:00.000Z", end: "2024-02-29T17:00:00.000Z" },
      feb: 29, label: "31 ธ.ค. 2568 – 1 ม.ค. 2569", pace: [10], need: "2026-11-01",
      midnight: ["2026-12-31", "2027-01-01"],
    });
  });
});
