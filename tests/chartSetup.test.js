/* ตรวจการโหลด 10 ธ.ค. 69 (A4): ChartBox เคย import "chart.js/auto" = ลงทะเบียนกราฟทุกชนิด (radar · polarArea · bubble · scatter · time scale …)
   ทั้งที่ใช้แค่แท่ง/เส้น/โดนัท → ลงทะเบียนเฉพาะที่ใช้ ให้ bundler ตัดที่เหลือทิ้ง
   เทสนี้ล็อก 2 ทาง: ของที่ใช้ต้องครบ (ไม่งั้นกราฟพังตอนรัน "is not a registered controller") · ของที่ไม่ใช้ต้องไม่ถูกลงทะเบียน */
import { describe, expect, it } from "vitest";
import { Chart } from "../src/modules/marketing/dash/charts/chartSetup.js";

const has = (kind, id) => { try { return !!Chart.registry[kind](id); } catch { return false; } };

describe("chartSetup — ลงทะเบียนเฉพาะกราฟที่ใช้", () => {
  it("แท่ง · เส้น · โดนัท + แกน category/linear + tooltip/legend/filler ครบ", () => {
    for (const id of ["bar", "line", "doughnut"]) expect(has("getController", id), id).toBe(true);
    for (const id of ["bar", "line", "point", "arc"]) expect(has("getElement", id), id).toBe(true);
    for (const id of ["category", "linear"]) expect(has("getScale", id), id).toBe(true);
    for (const id of ["tooltip", "legend", "filler"]) expect(has("getPlugin", id), id).toBe(true);
  });
  it("ไม่ลากกราฟที่ไม่ใช้มาด้วย", () => {
    for (const id of ["radar", "polarArea", "bubble", "scatter", "pie"]) expect(has("getController", id), id).toBe(false);
    for (const id of ["time", "timeseries", "logarithmic", "radialLinear"]) expect(has("getScale", id), id).toBe(false);
  });
});
