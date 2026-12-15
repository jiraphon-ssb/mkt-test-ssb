// @vitest-environment jsdom
/* หน้าตั้งค่าเป้า — ต้องบอกว่าเดือนนี้ได้อะไรมาจากไหน ยังขาดอะไร และแก้ทับได้ทีละเดือน
   กติกา 18 ก.ย. 69: ค่าที่แก้ที่นี่ชนะค่าที่ดึงมา · ล้างช่อง = กลับไปใช้ค่าจากระบบขาย */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const calls = { save: [], clear: [] };
const data = { goals: {}, overrides: {} };
vi.mock("../src/foundation/data/apiClient.js", () => ({
  apiClient: {
    ads: {
      salesGoals: async (month) => data.goals[month] ?? [],
      goalOverrides: async ({ months }) => data.overrides[months[0]] ?? [],
      saveGoalOverride: async (args) => { calls.save.push(args); return args; },
      clearGoalOverride: async (brandId, month) => { calls.clear.push({ brandId, month }); },
    },
  },
}));
const { GoalSettingsPanel } = await import("../src/modules/marketing/ads/GoalSettingsPanel.jsx");

const brands = [
  { id: "b_td", name: "TEAMDEE" }, { id: "b_jk", name: "JK Design" },
  { id: "b_ta", name: "t around" }, { id: "b_jt", name: "JUNTAKARN" },
  { id: "b_new", name: "แบรนด์ใหม่" },
];
const THIS_MONTH = "2026-09-01";
const PREV_MONTH = "2026-08-01";
const goal = (brand_id, patch = {}) => ({ brand_id, month: THIS_MONTH, goal_source: "sale_goal", version: 2, sales_target: 3500000, ad_budget: 210000, ...patch });
const toast = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-09-18T05:00:00Z"), toFake: ["Date"] });
  calls.save = []; calls.clear = []; data.goals = {}; data.overrides = {}; toast.mockClear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const show = async (props = {}) => {
  const view = render(<MemoryRouter><GoalSettingsPanel brands={brands} isLead toast={toast} {...props} /></MemoryRouter>);
  await act(async () => {});
  return view;
};
/* 10 ธ.ค. 69: การ์ดแบรนด์ละใบ (4 ใบ × 12 ช่อง ไล่ลงยาว) → ตารางเดียว แถว = เป้า คอลัมน์ = แบรนด์
   เทียบแบรนด์กันได้ในแถวเดียว · ช่องว่างเห็นเป็นรูในตาราง ไม่ต้องอ่านเป็นประโยค */
const table = () => screen.getByRole("table", { name: /เป้า/ });
const colHead = (name) => within(table()).getByRole("columnheader", { name: new RegExp(`^${name}`) });
/* ชื่อช่อง = "เป้า · แบรนด์" (โปรแกรมอ่านจอต้องรู้ทั้งสองแกน) */
const input = (name, label) => screen.getByRole("textbox", { name: `${label} · ${name}` });
const cellOf = (name, label) => input(name, label).closest("td");

describe("GoalSettingsPanel", () => {
  it("reveals the focused cell beside the sticky row label without editing the goal", async () => {
    data.goals[THIS_MONTH] = [goal("b_jk")];
    await show();
    const field = input("JK Design", "เป้ายอดขาย");
    const cell = field.closest("td");
    const box = table().parentElement;
    Object.defineProperties(box, { clientWidth: { value: 340 }, scrollWidth: { value: 568 } });
    box.getBoundingClientRect = () => ({ left: 16 });
    cell.parentElement.querySelector("th").getBoundingClientRect = () => ({ right: 128 });
    box.scrollLeft = 228;
    cell.getBoundingClientRect = () => ({ left: 14, right: 128 });
    fireEvent.focus(field);
    expect(box.scrollLeft).toBe(114);
    cell.getBoundingClientRect = () => ({ left: 242, right: 356 });
    fireEvent.focus(field);
    expect(box.scrollLeft).toBe(114);
    cell.getBoundingClientRect = () => ({ left: 356, right: 470 });
    fireEvent.focus(field);
    expect(box.scrollLeft).toBe(228);
    expect(field.value).toBe("3,500,000");
    expect(calls.save).toHaveLength(0);
  });

  it("โชว์ค่าที่ merge แล้ว + ที่มารายช่อง (ตั้งค่าเองชนะ และบอกว่าทับอะไรไว้)", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    data.overrides[THIS_MONTH] = [{ brand_id: "b_td", month: THIS_MONTH, ad_budget: 250000, updated_at: "2026-09-18T10:00:00Z" }];
    await show();
    expect(input("TEAMDEE", "งบแอด").value).toBe("250,000");        // มีคอมมาให้อ่านง่าย (ตอน parse ตัดให้)
    expect(input("TEAMDEE", "เป้ายอดขาย").value).toBe("3,500,000");
    const head = colHead("TEAMDEE");
    expect(head.textContent).toMatch(/ระบบขาย/);
    expect(head.textContent).toMatch(/แก้เอง 1 ช่อง/);
    // ที่เดียว: ใต้ช่องที่ถูกทับ (เดิมซ้ำเป็นบรรทัดเตือนอีกที่)
    expect(cellOf("TEAMDEE", "งบแอด").textContent).toMatch(/ระบบขาย ฿210,000/);
    expect(screen.queryByText(/ระบบขายให้มา/)).toBeNull();
  });

  it("บอกว่าเดือนนี้ยังขาดช่องไหน และแบรนด์ที่ยังไม่มีแหล่งไม่ต้องตั้งเป้า", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    await show();
    // สรุปสั้นเป็นตัวเลข ไม่ไล่ชื่อช่องเป็นประโยคยาว (เดิม "ยังขาดบางช่อง: เป้ายอดลูกค้าใหม่ (…) · …" 3 บรรทัด)
    const caption = table().querySelector("caption").textContent;
    expect(caption).toMatch(/ว่าง 46 ช่อง/);                // 12 ช่อง × 4 แบรนด์ − 2 ช่องของ TEAMDEE
    expect(caption).not.toMatch(/เป้าคนทัก/);
    expect(colHead("TEAMDEE").textContent).toMatch(/ว่าง 10 ช่อง/);
    expect(colHead("JUNTAKARN").textContent).toMatch(/ยังไม่ตั้งเป้า/);
    expect(input("JUNTAKARN", "เป้าคนทัก").value).toBe("");
    expect(within(table()).queryByText("แบรนด์ใหม่")).toBeNull();               // ไม่มีคอลัมน์ให้ตั้งเป้า
    expect(screen.getByText(/แบรนด์ใหม่: ยังไม่มีแหล่งยอดขาย/)).toBeTruthy();   // แต่บอกไว้ใต้ตาราง
  });

  it("พิมพ์ทับแล้วบันทึก = ส่งค่าที่ parse แล้ว · ช่องที่ไม่ได้แตะเป็น null (ไม่สร้าง override เกินจำเป็น)", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    await show();
    fireEvent.change(input("TEAMDEE", "งบแอด"), { target: { value: "250,000" } });
    fireEvent.change(input("TEAMDEE", "เป้าคนทัก"), { target: { value: "1500" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /บันทึกเป้าเดือนนี้/ })); });
    expect(calls.save).toHaveLength(1);
    expect(calls.save[0]).toMatchObject({ brandId: "b_td", month: THIS_MONTH });
    expect(calls.save[0].updatedBy).toBeUndefined();   // ใครแก้/เมื่อไหร่ ประทับจากฐาน ไม่ใช่จากหน้าเว็บ
    expect(calls.save[0].values).toMatchObject({ ad_budget: 250000, inquiry_target: 1500, sales_target: null, roas: null });
  });

  it("พิมพ์เลขเดิมซ้ำ = ไม่สร้าง override · ล้างช่องที่เคยตั้งไว้ = ลบทั้งแถวเมื่อไม่เหลืออะไร", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    data.overrides[THIS_MONTH] = [{ brand_id: "b_td", month: THIS_MONTH, ad_budget: 250000 }];
    await show();
    fireEvent.change(input("TEAMDEE", "เป้ายอดขาย"), { target: { value: "3500000" } });   // เท่าค่าจากระบบขาย
    fireEvent.change(input("TEAMDEE", "งบแอด"), { target: { value: "" } });               // ล้างค่าที่เคยตั้ง
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /บันทึกเป้าเดือนนี้/ })); });
    expect(calls.save).toHaveLength(0);
    expect(calls.clear).toEqual([{ brandId: "b_td", month: THIS_MONTH }]);
  });

  it("ปุ่มคืนค่า: ช่องกลับไปเป็นค่าจากระบบขาย แล้วบันทึกแล้วไม่เหลือ override", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    data.overrides[THIS_MONTH] = [{ brand_id: "b_td", month: THIS_MONTH, ad_budget: 250000 }];
    await show();
    fireEvent.click(within(cellOf("TEAMDEE", "งบแอด")).getByRole("button", { name: /ใช้ค่าระบบขาย/ }));
    expect(input("TEAMDEE", "งบแอด").value).toBe("210,000");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /บันทึกเป้าเดือนนี้/ })); });
    expect(calls.clear).toEqual([{ brandId: "b_td", month: THIS_MONTH }]);
  });

  it("%Ads พิมพ์เป็นเปอร์เซ็นต์ เก็บเป็นสัดส่วน · พิมพ์ผิดขึ้นเตือนและกดบันทึกไม่ได้", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    await show();
    fireEvent.change(input("TEAMDEE", "%Ads เป้า"), { target: { value: "12%" } });
    fireEvent.change(input("TEAMDEE", "ROAS เป้า"), { target: { value: "หกเท่า" } });
    expect(within(cellOf("TEAMDEE", "ROAS เป้า")).getByText(/ใส่เป็นตัวเลข/)).toBeTruthy();
    expect(input("TEAMDEE", "ROAS เป้า").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("button", { name: /บันทึก/ }).disabled).toBe(true);
    fireEvent.change(input("TEAMDEE", "ROAS เป้า"), { target: { value: "6.5x" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /บันทึกเป้าเดือนนี้/ })); });
    expect(calls.save[0].values).toMatchObject({ pct_ads_new: 0.12, roas: 6.5 });
  });

  it("เป้าของ JUNTAKARN จากระบบ TMK อ่านออกว่ามาจากไหน และเติมช่องที่ TMK ไม่มีได้", async () => {
    data.goals[THIS_MONTH] = [goal("b_jt", { goal_source: "tmk_month", version: 0, sales_target: 900000, ad_budget: 150000, roas: 6 })];
    await show();
    expect(colHead("JUNTAKARN").textContent).toMatch(/ระบบ TMK/);
    expect(input("JUNTAKARN", "เป้ายืนยันออเดอร์").value).toBe("");
    fireEvent.change(input("JUNTAKARN", "เป้ายืนยันออเดอร์"), { target: { value: "60" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /บันทึกเป้าเดือนนี้/ })); });
    expect(calls.save[0]).toMatchObject({ brandId: "b_jt" });
    expect(calls.save[0].values.orders_target).toBe(60);
  });

  it("สลับเดือน = โหลดของเดือนนั้น และไม่เอาค่าที่ค้างในฟอร์มข้ามเดือน", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    data.goals[PREV_MONTH] = [goal("b_td", { month: PREV_MONTH, sales_target: 3000000 })];
    await show();
    fireEvent.change(input("TEAMDEE", "เป้ายอดขาย"), { target: { value: "9999" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "เดือนของเป้า" })); });
    await act(async () => { fireEvent.click(screen.getByRole("option", { name: /ส\.ค\. 2569/ })); });
    expect(input("TEAMDEE", "เป้ายอดขาย").value).toBe("3,000,000");
    expect(screen.getByRole("button", { name: /บันทึก/ }).disabled).toBe(true);   // ไม่มีอะไรค้าง
  });

  it("คัดลอกจากเดือนก่อน = เติมเฉพาะช่องที่ยังว่าง ไม่ทับของที่มีอยู่", async () => {
    data.goals[THIS_MONTH] = [goal("b_td", { ad_budget: null })];
    data.goals[PREV_MONTH] = [goal("b_td", { month: PREV_MONTH, sales_target: 3000000, ad_budget: 180000, inquiry_target: 1200 })];
    await show();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /คัดลอกจากเดือนก่อน/ })); });
    expect(input("TEAMDEE", "งบแอด").value).toBe("180,000");          // ช่องที่ว่าง → เติมให้
    expect(input("TEAMDEE", "เป้าคนทัก").value).toBe("1,200");
    expect(input("TEAMDEE", "เป้ายอดขาย").value).toBe("3,500,000");    // ช่องที่มีค่าอยู่แล้ว → ไม่ทับ
  });

  it("ไม่ใช่หัวหน้าทีม = ดูได้อย่างเดียว", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    await show({ isLead: false });
    expect(input("TEAMDEE", "เป้ายอดขาย").disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /บันทึก/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /คัดลอกจากเดือนก่อน/ })).toBeNull();
    expect(screen.getByText(/เฉพาะหัวหน้าทีมแก้เป้าได้/)).toBeTruthy();
  });
});

/* ตารางค่าที่แก้เองยังไม่ถูกสร้าง (migration ยังไม่ push) หรือสิทธิ์ไม่ถึง
   → ต้องยังดูได้ว่าเดือนนี้ได้เป้าอะไรมาแล้ว แค่แก้ไม่ได้ (เจอบนของจริง 18 ก.ย. 69 ทั้งหน้าพัง) */
describe("GoalSettingsPanel — อ่านค่าที่แก้เองไม่ได้", () => {
  it("ยังโชว์เป้าที่ดึงมา · บอกเหตุผล · ปิดการแก้ไว้", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    const { apiClient } = await import("../src/foundation/data/apiClient.js");
    const original = apiClient.ads.goalOverrides;
    apiClient.ads.goalOverrides = async () => { throw new Error('relation "ad_sales_goal_overrides" does not exist'); };
    try {
      await show();
      expect(input("TEAMDEE", "เป้ายอดขาย").value).toBe("3,500,000");
      expect(input("TEAMDEE", "เป้ายอดขาย").disabled).toBe(true);
      expect(screen.getByRole("alert").textContent).toContain("ยังแก้เป้าเองไม่ได้");
      expect(screen.queryByRole("button", { name: /บันทึกเป้าเดือนนี้/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /คัดลอกจากเดือนก่อน/ })).toBeNull();
    } finally { apiClient.ads.goalOverrides = original; }
  });
});

/* ลายตา: ของเดิมเขียน "จากระบบขาย"/"ยังไม่ตั้ง" ใต้ทุกช่อง = ตัวหนังสือซ้ำ 44 บรรทัดต่อหน้า
   ของใหม่ใต้ช่องมีเฉพาะตอนไม่ปกติ · คำอธิบายย้ายไป tooltip · ช่องจัดเป็นกลุ่ม */
describe("GoalSettingsPanel — ความหนาแน่นของหน้าจอ", () => {
  it("ช่องปกติไม่มีตัวหนังสือใต้ช่อง · ช่องที่ตั้งเองทับมี · คำอธิบายอยู่ใน tooltip", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    data.overrides[THIS_MONTH] = [{ brand_id: "b_td", month: THIS_MONTH, ad_budget: 250000 }];
    await show();
    expect(within(table()).queryAllByText("จากระบบขาย")).toHaveLength(0);
    expect(within(table()).queryAllByText(/ระบบขาย ฿/)).toHaveLength(1);       // มีใต้ช่องที่แก้เองช่องเดียว
    expect(cellOf("TEAMDEE", "เป้ายอดขาย").querySelector(".gs-under")).toBeNull();
    // คำอธิบายช่องอยู่ที่หัวแถวครั้งเดียว ไม่ใช่ใต้ทุกช่อง
    expect(within(table()).getByRole("rowheader", { name: /^เป้ายอดขาย/ }).title).toContain("ยอดขายรวมทั้งเดือน");
  });

  it("จัดช่องเป็น 3 กลุ่มตามเส้นทางลูกค้า", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    await show();
    const groups = [...table().querySelectorAll("th[scope=colgroup]")].map((node) => node.textContent);
    expect(groups).toEqual(["ยอดและงบ", "เส้นทางลูกค้า (จำนวนคน)", "ประสิทธิภาพที่ต้องคุม"]);
  });

  it("เลือกเดือนล่วงหน้าได้ถึง 6 เดือน และติดป้ายว่าล่วงหน้า", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    await show();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "เดือนของเป้า" })); });
    const options = screen.getAllByRole("option").map((node) => node.textContent);
    expect(options[0]).toBe("มี.ค. 2570 · ล่วงหน้า");        // ก.ย. 2569 + 6 เดือน
    expect(options).toContain("ต.ค. 2569 · ล่วงหน้า");
    expect(options).toContain("ก.ย. 2569");
    expect(options).toContain("ม.ค. 2569");                  // ย้อนหลัง 8 เดือน
    expect(options).toHaveLength(15);
  });
});

/* แก้หลายแบรนด์ในรอบเดียว — รีวิวจับได้ว่าพิมพ์ผิดที่แบรนด์หนึ่งล็อกปุ่มบันทึกทั้งหน้า
   ทำให้ branch รายงานรายแบรนด์ใน save() เป็น dead code ตลอดกาล */
describe("GoalSettingsPanel — บันทึกหลายแบรนด์", () => {
  it("บันทึกไม่ครบ เก็บช่องที่พลาดไว้และลองใหม่เฉพาะแบรนด์นั้น", async () => {
    const { apiClient } = await import("../src/foundation/data/apiClient.js");
    const save = vi.spyOn(apiClient.ads, "saveGoalOverride").mockRejectedValueOnce(new Error("ลองใหม่"));
    try {
      data.goals[THIS_MONTH] = [goal("b_td"), goal("b_jk")];
      await show();
      fireEvent.change(input("TEAMDEE", "งบแอด"), { target: { value: "250000" } });
      fireEvent.change(input("JK Design", "เป้าคนทัก"), { target: { value: "1900" } });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /บันทึกเป้าเดือนนี้/ })); });
      expect(screen.queryByText("บันทึกแล้ว")).toBeNull();
      expect(input("TEAMDEE", "งบแอด").value).toBe("250000");
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "ลองบันทึกอีกครั้ง" })); });
      expect(save.mock.calls.map(([payload]) => payload.brandId)).toEqual(["b_td", "b_jk", "b_td"]);
      expect(screen.getByRole("button", { name: "บันทึกแล้ว" }).disabled).toBe(true);
    } finally {
      save.mockRestore();
    }
  });

  it("แก้ 2 แบรนด์ในคลิกเดียว = บันทึกทั้งคู่", async () => {
    data.goals[THIS_MONTH] = [goal("b_td"), goal("b_jk")];
    await show();
    fireEvent.change(input("TEAMDEE", "งบแอด"), { target: { value: "250000" } });
    fireEvent.change(input("JK Design", "เป้าคนทัก"), { target: { value: "1900" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /บันทึกเป้าเดือนนี้/ })); });
    expect(calls.save.map((call) => call.brandId).sort()).toEqual(["b_jk", "b_td"]);
  });

  it("พิมพ์ผิดที่แบรนด์หนึ่ง ยังบันทึกแบรนด์ที่กรอกถูกได้ และรายงานชื่อแบรนด์ที่ข้าม", async () => {
    data.goals[THIS_MONTH] = [goal("b_td"), goal("b_jk")];
    await show();
    fireEvent.change(input("TEAMDEE", "ROAS เป้า"), { target: { value: "หกเท่า" } });
    fireEvent.change(input("JK Design", "เป้าคนทัก"), { target: { value: "1900" } });
    expect(screen.getByRole("button", { name: /บันทึก/ }).disabled).toBe(false);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /บันทึกเป้าเดือนนี้/ })); });
    expect(calls.save.map((call) => call.brandId)).toEqual(["b_jk"]);
    expect(toast.mock.calls.at(-1)[0]).toMatch(/TEAMDEE.*ROAS เป้า กรอกไม่ถูก/);
    expect(input("TEAMDEE", "ROAS เป้า").value).toBe("หกเท่า");
    expect(screen.queryByText("บันทึกแล้ว")).toBeNull();
  });

  it("พิมพ์ผิดทุกแบรนด์ที่แก้ = กดบันทึกไม่ได้", async () => {
    data.goals[THIS_MONTH] = [goal("b_td")];
    await show();
    fireEvent.change(input("TEAMDEE", "ROAS เป้า"), { target: { value: "abc" } });
    expect(screen.getByRole("button", { name: /บันทึก/ }).disabled).toBe(true);
  });
});
