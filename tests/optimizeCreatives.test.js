/* ชิ้นงานดี · ต้องจับตา · แย่ ในหน้า Optimize (อาร์ต 11 ธ.ค. "ครีเอทีฟอันไหนดี น่าดู หรือแย่ บอกมาด้วย")
   ใช้คำตัดสินของคลัง Creative (adsCreativeRows) — สองหน้าต้องไม่ขัดกัน · หน้านี้แค่จัดกลุ่ม + เติมข้อสังเกตข้ามแคมเปญ */
import { describe, expect, it } from "vitest";
import { creativeVerdicts } from "../src/modules/marketing/optimize/optimizeCreatives.js";

const cr = (creative, over = {}) => ({ key: `b_jk|Meta Ads|name:${creative}`, creative, spend: 1000, leads: 20, cpl: 50, frequency: 1.2, fatigue: false, action: "ติดตาม", tone: "zinc", why: "ผลอยู่ในช่วงปกติ", next: "ดูต่อ", ...over });
const camp = (name, action, creatives, spend = creatives.reduce((n, c) => n + c.spend, 0)) => ({
  key: `b_jk|Meta Ads|${name}`, campaignId: name, name, brand: "JK Design", brandId: "b_jk", spend, creatives, decision: { action, label: { pause: "ปิด", decrease: "ลดงบ", increase: "เพิ่มงบ", keep: "คงไว้" }[action] },
});

const rows = [
  camp("VDO", "increase", [cr("VDO a", { action: "Good", cpl: 14.88, why: "ถูกกว่าเฉลี่ย 45%" }), cr("VDO b", { action: "Scale", cpl: 22 })]),
  camp("RE VDO", "keep", [cr("VDO c", { action: "Fix", fatigue: true, frequency: 4.97, why: "คนเห็นซ้ำ 4.97 ครั้ง" }), cr("VDO d", { action: "Sells", cpl: 60 })]),
  camp("PIC", "decrease", [cr("PIC a", { action: "Fix", cpl: 47.27, spend: 3000, why: "แพงกว่าเฉลี่ย 74%" }), cr("PIC b", { action: "รอข้อมูล" }), cr("PIC c", { frequency: 2.1 })]),
  camp("RE PIC", "pause", [cr("PIC d", { action: "Stop", spend: 1200, cpl: 74.75 }), cr("PIC e", { action: "Good", cpl: 18, spend: 145 })]),
];

describe("creativeVerdicts", () => {
  const v = creativeVerdicts(rows);

  it("ดี = Scale/Good เรียงต้นทุนถูกก่อน · แย่ = Stop/แพง(ไม่ใช่ล้า) เรียงเงินมากก่อน · จับตา = ล้า/ใกล้ล้า/แพงแต่ขาย", () => {
    expect(v.good.map((x) => x.creative)).toEqual(["VDO a", "PIC e", "VDO b"]);
    expect(v.bad.map((x) => x.creative)).toEqual(["PIC a", "PIC d"]);
    expect(v.watch.map((x) => x.creative)).toEqual(["VDO c", "PIC c", "VDO d"]);
  });

  it("รอข้อมูล / ติดตามปกติ ไม่ขึ้นกลุ่มไหน · นับจำนวนครบก่อนตัด", () => {
    const all = [...v.good, ...v.watch, ...v.bad].map((x) => x.creative);
    expect(all).not.toContain("PIC b");
    expect(v.counts).toEqual({ good: 3, watch: 3, bad: 2 });
    const cut = creativeVerdicts(rows, { limit: 1 });
    expect(cut.good).toHaveLength(1);
    expect(cut.counts.good).toBe(3);
  });

  it("ชิ้นดีที่อยู่ในแคมเปญที่ควรปิด/ลด = บอกให้ย้ายชิ้นไปก่อน (ปัญหาอยู่ที่กลุ่มเป้าหมาย ไม่ใช่ชิ้นงาน)", () => {
    const pice = v.good.find((x) => x.creative === "PIC e");
    expect(pice.insight).toBe("ชิ้นนี้ดี แต่แคมเปญ RE PIC ควรปิด — ย้ายชิ้นนี้ไปแคมเปญอื่นก่อนปิด");
    expect(v.good.find((x) => x.creative === "VDO a").insight).toBeNull();
  });

  it("ชิ้นแย่ที่กินงบเกินครึ่งของแคมเปญ = บอกสัดส่วน", () => {
    expect(v.bad.find((x) => x.creative === "PIC a").insight).toBe("กินงบ 60% ของแคมเปญ PIC");
    expect(v.bad.find((x) => x.creative === "PIC d").insight).toBe("กินงบ 89% ของแคมเปญ RE PIC");
  });

  it("ใกล้ล้า (ยังไม่ถึงเกณฑ์) = บอกเหตุผลว่าใกล้เกณฑ์ ไม่ใช่ 'ผลอยู่ในช่วงปกติ' · ล้าแล้ว/ขายได้ = ใช้เหตุผลเดิมของคลัง", () => {
    expect(v.watch.find((x) => x.creative === "PIC c").why).toBe("คนเห็นซ้ำใกล้เกณฑ์ล้า (2.5 ครั้ง) — เตรียมชิ้นใหม่ไว้ก่อนผลตก");
    expect(v.watch.find((x) => x.creative === "VDO c").why).toBe("คนเห็นซ้ำ 4.97 ครั้ง");
  });

  it("แต่ละชิ้นพกแคมเปญ + คำตัดสินแคมเปญ ไว้เปิดแผงต่อ", () => {
    expect(v.bad[0]).toMatchObject({ campaign: "PIC", campaignKey: "b_jk|Meta Ads|PIC", campaignAction: "decrease", brand: "JK Design" });
  });
});
