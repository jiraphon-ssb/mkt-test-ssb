// @vitest-environment jsdom
/* การ์ดแพลตฟอร์ม (Meta Ads ฯลฯ) รื้อ 21 ก.ย. ค่ำ — ต้องพูดภาษาเดียวกับการ์ดอื่นทั้งหน้า:
   ตัวเลขใหญ่ = ค่าจริง / งบ · หน้าปัด mini ไม่มีเลขซ้ำ · facts แถวเดียวกัน · ป้ายมุมเฉพาะเมื่อมีเรื่อง */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ChannelCard } from "../src/modules/marketing/ads/AdsView.jsx";

afterEach(cleanup);

// ตัวเลขชุดจริง 21 ก.ย. (ผ่านไป 70% ของเดือน): ใช้ 150,807.37 จากงบ 210,000 → จังหวะ 102.59% ตามแผน
const pace = {
  used: 150807.37 / 210000, expected: 0.7, expectedSpend: 147000, vsPace: 3807.37,
  remaining: 59192.63, average: 7181.30, forecast: 215439.10, forecastOver: 5439.10,
  daysLeft: 9, requiredDaily: 6577.0, daysToExhaust: 8.24,
};
const c = {
  key: "Meta Ads", spend: 150807.37, budget: 210000, pctAds: 1.1271, roas: 1.25, cpl: 96.55,
  revenue: 133807, leads: 100, pace, delivery: { ctr: 0.012, cpc: 9.5, cpm: 120, frequency: 2.1 },
  campaigns: [], series: { pctAds: [], cpl: [] },
};

const camps = [
  { name: "ยิงทัก บ้านเดี่ยว", spend: 90000, cpl: 85, roas: 1.4 },
  { name: "รีมาร์เก็ต", spend: 60807.37, cpl: 120, roas: 0.9 },
];

/* รื้อ 9 ธ.ค. 69 (อาร์ต "ทำมาดีๆหน่อย รื้อได้เต็มที่ · ไม่เอาดูรายละเอียด · 6 ตัวชี้วัด · 4 แคมเปญ"):
   เดิมหน้าปัดใหญ่ลอยครึ่งขวาที่ว่าง · facts คอลัมน์เดียวยาว · ตัวชี้วัด/แคมเปญซ่อนในส่วนพับ
   ใหม่: แถบงบเต็มความกว้างภาษาเดียวกับการ์ดยอดหัวหน้า (ขีดน้ำเงิน = ควรใช้ถึง) · facts หลายคอลัมน์
   · ตัวชี้วัด 6 ตัวกับแคมเปญเห็นเลยไม่ต้องกด */
describe("การ์ดแพลตฟอร์มโหมดเดือน", () => {
  it.each([true,false])("ไฟล์ปน API แสดงค่าแอดพร้อมบอกข้อจำกัดทั้งเดือนและช่วงที่เลือก (%s)", monthView => {
    const google = { ...c, key:"Google Ads", partialDelivery:true, roas:null, cpl:null, revenue:null, leads:null, delivery:{} };
    const { container } = render(<ChannelCard c={google} real monthView={monthView} />);
    expect(container.textContent).toContain("฿150,807.37");
    expect(container.textContent).toContain("Google Ads มีบางวันที่บันทึกเฉพาะค่าแอด");
    expect(container.textContent).not.toContain("0.00×");
  });
  /* อาร์ต 9 ธ.ค. 69 "อยากได้ pace ครึ่งวงกลมแบบเดิม" — หน้าปัดกลับมา อยู่ขวาของตัวเลข+แถบ (ไม่ลอยกลางที่ว่างแบบเดิม) */
  /* 10 ธ.ค. 69 (อาร์ต "แก้ตามที่เสนอทั้งหมด"): แถบงบ + ป้ายขีดน้ำเงินพูดเรื่องเดียวกับหน้าปัด → เอาแถบออก เหลือหน้าปัด (อาร์ตขอคืนเมื่อ 9 ธ.ค.) */
  it("ตัวเลขใหญ่ = ใช้ไป / งบ · หน้าปัดครึ่งวงกลมที่เดียว ไม่มีแถบงบซ้ำ · ตามแผน = ไม่มีป้าย", () => {
    const { container } = render(<ChannelCard c={c} />);
    expect(container.querySelector(".aw-metric-num").textContent).toBe("฿150,807.37 / ฿210,000.00");
    const gauge = container.querySelector(".ch-top .ch-gauge .pg");
    expect(gauge).toBeTruthy();
    expect(gauge.className).not.toContain("pg--mini");
    expect(gauge.querySelector(".pg-value").textContent).toBe("102.59%");
    expect(container.querySelector(".ch-track")).toBeNull();
    expect(container.textContent).not.toContain("ขีดน้ำเงิน");
    expect(container.querySelector(".aw-flag")).toBeNull();
  });

  /* 10 ธ.ค. 69: ประโยคขึ้น "ใช้เร็วกว่าจังหวะ" สีเตือน ขณะหน้าปัดบอก 103% "ตามแผน" — ประโยคต้องใช้สถานะเดียวกับหน้าปัด */
  it("ตามแผน (≤110%) = ประโยคบอก 'ตามจังหวะ' ไม่ใช้สีเตือน · % อยู่ในหน้าปัดที่เดียว", () => {
    const { container } = render(<ChannelCard c={c} />);
    const decide = container.querySelector(".aw-decide");
    expect(decide.textContent).toContain("ตามจังหวะ");
    expect(decide.textContent).toContain("เร็วกว่า ฿3,807.37");
    expect(decide.textContent).not.toContain("ใช้เร็วกว่าจังหวะ");
    expect(decide.textContent).not.toContain("102.59%");     // % พูดในหน้าปัดที่เดียว
    expect(decide.textContent).toContain("คาดเกินงบ ฿5,439.10");
    expect(decide.querySelector("b").className).not.toContain("ads-over");
    expect(container.textContent.match(/102\.59%/g)).toHaveLength(1);
  });

  it("เร็วเกินเขต (>110%) = 'ใช้เร็วกว่าจังหวะ' สีเตือน ตรงกับหน้าปัดเฝ้าระวัง", () => {
    const fast = { ...c, pace: { ...pace, used: 0.8, expected: 0.7, vsPace: 21000 } };
    const { container } = render(<ChannelCard c={fast} />);
    const b = container.querySelector(".aw-decide b");
    expect(b.textContent).toBe("ใช้เร็วกว่าจังหวะ ฿21,000.00");
    expect(b.className).toContain("ads-over");
  });

  it("ช้ากว่าเขต (<85%) = 'ใช้ช้ากว่าจังหวะ' ไม่ใช้สีเขียว (ช้าไม่ใช่ข่าวดี)", () => {
    const slow = { ...c, pace: { ...pace, used: 0.4, expected: 0.7, vsPace: -63000 } };
    const { container } = render(<ChannelCard c={slow} />);
    const b = container.querySelector(".aw-decide b");
    expect(b.textContent).toBe("ใช้ช้ากว่าจังหวะ ฿63,000.00");
    expect(b.className).not.toContain("ads-good");
    expect(b.className).not.toContain("ads-over");
  });

  it("facts ครบ: ควรใช้วันนี้ · งบคงเหลือ · คาดใช้สิ้นเดือน · เฉลี่ย/วัน · เหลือเวลา · %Ads (Meta)", () => {
    const { container } = render(<ChannelCard c={c} />);
    const facts = container.querySelector(".aw-facts").textContent;
    for (const t of ["ควรใช้วันนี้", "฿147,000.00", "งบคงเหลือ", "฿59,192.63", "คาดใช้สิ้นเดือน", "฿215,439.10", "เฉลี่ย/วัน", "เหลือเวลา", "9 วัน", "%Ads", "112.71%"]) expect(facts).toContain(t);
  });

  it("ตัวชี้วัด 6 ตัวเห็นเลย ไม่มีปุ่มดูรายละเอียด", () => {
    const { container } = render(<ChannelCard c={c} />);
    expect(screen.queryByRole("button", { name: /ดูรายละเอียด|ซ่อนรายละเอียด/ })).toBeNull();
    const m = [...container.querySelectorAll(".ch-metrics > div")].map((d) => [d.querySelector("dt").textContent, d.querySelector("dd").textContent]);
    expect(m.map((x) => x[0])).toEqual(["ROAS (Meta)", "CPL", "CTR ทั้งหมด", "CPC", "CPM", "ความถี่"].map((l) => expect.stringContaining(l.split(" ")[0])));
    expect(m.find((x) => x[0] === "CPL")[1]).toBe("฿96.55");
    expect(m.find((x) => x[0] === "ความถี่")[1]).toBe("2.10×");
  });

  /* อาร์ต 9 ธ.ค. 69 "ลบออก" — รายการแคมเปญไม่อยู่ในการ์ด (ดูที่หน้าแคมเปญ) */
  it("ไม่มีรายการแคมเปญในการ์ด แม้แพลตฟอร์มมีแคมเปญ", () => {
    const { container } = render(<ChannelCard c={{ ...c, campaigns: camps }} />);
    expect(container.querySelector(".ch-camps")).toBeNull();
    expect(container.textContent).not.toContain("ยิงทัก บ้านเดี่ยว");
  });

  it("เกินงบจริง = ป้ายต้องคุมงบ", () => {
    const over = { ...c, spend: 220000, pace: { ...pace, used: 220000 / 210000, vsPace: 73000, remaining: -10000 } };
    const { container } = render(<ChannelCard c={over} />);
    expect(container.querySelector(".aw-flag").textContent).toBe("ต้องคุมงบ");
  });

  /* 10 ธ.ค. 69: การ์ด Google/ChatGPT ขึ้น "ROAS (Meta)" · ChatGPT ขึ้น "CPL" ทั้งที่หารด้วย Conversions · Google ขึ้น "—" 6 ช่อง */
  it("ROAS (Meta) ขึ้นเฉพาะการ์ด Meta · แพลตฟอร์มอื่นไม่มีรายได้ = ไม่ขึ้นช่อง ROAS", () => {
    const gpt = { ...c, key: "ChatGPT Ads", roas: null, resultLabel: "Conversions" };
    const { container } = render(<ChannelCard c={gpt} real />);
    expect(container.textContent).not.toContain("ROAS");
  });

  it("ChatGPT: ต้นทุนใช้ชื่อผลลัพธ์จริง 'ต้นทุนต่อ Conversions' ไม่ใช่ CPL", () => {
    const gpt = { ...c, key: "ChatGPT Ads", roas: null, resultLabel: "Conversions" };
    const { container } = render(<ChannelCard c={gpt} real />);
    const labels = [...container.querySelectorAll(".ch-metrics dt")].map((d) => d.textContent);
    expect(labels).toContain("ต้นทุนต่อ Conversions");
    expect(labels).not.toContain("CPL");
  });

  it("ไม่มีตัวชี้วัดสักตัว (ไฟล์มีแค่ค่าแอด) = ไม่ขึ้นขีด 6 ช่อง แต่บอกบรรทัดเดียว", () => {
    const google = { ...c, key: "Google Ads", roas: null, cpl: null, delivery: {} };
    const { container } = render(<ChannelCard c={google} real />);
    expect(container.querySelector(".ch-metrics")).toBeNull();
    expect(container.textContent).toContain("Google Ads มีเฉพาะค่าแอด");
  });

  it("ยังไม่ตั้งงบ = บอกว่าเทียบจังหวะไม่ได้ ไม่มีแถบ ตัวชี้วัดยังขึ้น", () => {
    const { container } = render(<ChannelCard c={{ ...c, budget: null, pace: { ...pace, used: null, expected: 0.7 } }} />);
    expect(container.querySelector(".ch-track")).toBeNull();
    expect(container.textContent).toContain("ยังไม่ตั้งงบช่องทางนี้");
    expect(container.querySelectorAll(".ch-metrics > div")).toHaveLength(6);
  });
});

describe("การ์ดแพลตฟอร์มโหมดช่วงที่เลือก", () => {
  it("ค่าแอดของช่วง + ตัวชี้วัด แบบเดียวกับโหมดเดือน · ไม่มีงบ/จังหวะ/แคมเปญ", () => {
    const { container } = render(<ChannelCard c={{ ...c, campaigns: camps }} monthView={false} real />);
    expect(container.querySelector(".aw-metric-num").textContent).toBe("฿150,807.37");
    expect(container.querySelector(".ch-track")).toBeNull();
    expect(container.querySelectorAll(".ch-metrics > div").length).toBeGreaterThanOrEqual(6);
    expect(container.querySelector(".ch-camps")).toBeNull();
  });
});

/* ทดสอบแบบผู้ใช้จริง: หน้าเดียวมี %Ads สองค่า — "%Ads ต่อยอดลูกค้าใหม่ 24.38%" กับการ์ดนี้ "%Ads (Meta) 130.82%"
   ข้อมูลจริง Meta แทบไม่เห็นยอดขาย (ทักแชท) → %Ads (Meta) ไม่มีความหมาย ห้ามขึ้นคู่กับ %Ads จริง */
it("ข้อมูลจริง: การ์ดแพลตฟอร์มไม่ขึ้น %Ads (Meta) · ข้อมูลจำลองยังขึ้น", () => {
  const { container } = render(<ChannelCard c={c} real />);
  expect(container.textContent).not.toContain("%Ads");
  cleanup();
  expect(render(<ChannelCard c={c} />).container.textContent).toContain("%Ads (Meta)");
});

/* ตรวจ 10 พ.ย. (ภาพการ์ด Google / ChatGPT ของ TEAMDEE) */
describe("การ์ดแพลตฟอร์ม — ตรวจ 10 พ.ย.", () => {
  const under = { ...pace, used: 2228.01 / 27300, expected: 9 / 30, expectedSpend: 8190, vsPace: -5961.99,
    remaining: 25071.99, average: 247.56, forecast: 7426.70, forecastOver: -19873.30, daysLeft: 21 };
  const g = { ...c, key: "Google Ads", spend: 2228.01, budget: 27300, pace: under };
  it("คาดใช้ต่ำกว่างบมาก ต้องไม่พูดว่า 'คาดพอดีงบ'", () => {
    const { container } = render(<ChannelCard c={g} real asOfText="9 พ.ย." />);
    const decide = container.querySelector(".aw-decide").textContent;
    expect(decide).not.toContain("พอดีงบ");
    expect(decide).toContain("คาดใช้ไม่ถึงงบ · เหลือ ฿19,873.30");
  });
  it("คาดสิ้นเดือนใกล้งบ (ต่างไม่เกิน 5%) = คาดพอดีงบ", () => {
    const near = { ...g, pace: { ...under, forecast: 26500, forecastOver: -800 } };
    const { container } = render(<ChannelCard c={near} real asOfText="9 พ.ย." />);
    expect(container.querySelector(".aw-decide").textContent).toContain("คาดพอดีงบ · เหลือ ฿800.00");
  });
  it("ข้อมูลจริง: คำอธิบายงบบอกว่ามาจากเป้าระบบขายรายแพลตฟอร์ม ไม่ใช่การแบ่งตามสัดส่วนเดิม", () => {
    render(<ChannelCard c={g} real asOfText="9 พ.ย." />);
    fireEvent.click(screen.getByRole("button", { name: "รายละเอียด งบ Google Ads" }));
    const tip = screen.getByRole("tooltip").textContent;
    expect(tip).toContain("งบที่ตั้งให้ Google Ads ในเป้าเดือนของระบบขาย");
    expect(tip).not.toContain("แบ่งจากงบของแบรนด์");
  });
  it("ข้อมูลไฟล์ค้าง: ป้ายจังหวะใช้วันที่ไฟล์มี และบอกว่าข้อมูลถึงวันไหน", () => {
    const stale = { ...g, dataThrough: "2026-11-05", pace: { ...under, expectedSpend: 4550 } };
    const { container } = render(<ChannelCard c={stale} real asOfText="9 พ.ย." />);
    const facts = container.querySelector(".aw-facts").textContent;
    expect(facts).toContain("ควรใช้ถึง 5 พ.ย.");
    expect(facts).not.toContain("9 พ.ย.");
    expect(container.querySelector(".ads-chan-stale").textContent).toContain("ข้อมูลถึง 5 พ.ย.");
  });
  /* 10 ธ.ค. 69: บรรทัดข้อมูลค้างใต้หัวดันการ์ด Google ต่ำกว่าใบข้าง ๆ — ย้ายเข้าไปอยู่ในหัวการ์ด */
  it("ป้ายข้อมูลค้างอยู่ในหัวการ์ด ไม่ดันเนื้อหาลง", () => {
    const stale = { ...g, dataThrough: "2026-11-05", pace: { ...under, expectedSpend: 4550 } };
    const { container } = render(<ChannelCard c={stale} real asOfText="9 พ.ย." />);
    expect(container.querySelector(".ads-chan-head .ads-chan-stale")).toBeTruthy();
  });
  it("ไม่ค้าง = ไม่มีป้ายข้อมูลถึง", () => {
    const { container } = render(<ChannelCard c={g} real asOfText="9 พ.ย." />);
    expect(container.querySelector(".ads-chan-stale")).toBeNull();
  });
});
