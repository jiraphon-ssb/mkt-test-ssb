// @vitest-environment jsdom
/* กล่องวาง API key ของ ChatGPT Ads (Task 10 · spec 2026-12-10-chatgpt-ads-api หัวข้อ ช. หน้าจอ)
   key สั่งหยุดแคมเปญได้ — ต้องไม่ถูกแสดงกลับที่ไหนเลย และล้างจากช่องทันทีที่เชื่อมสำเร็จ */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("../src/foundation/data/apiClient.js", () => ({ apiClient: { ads: {} } }));
const { ApiKeyDialog } = await import("../src/modules/marketing/ads/ApiKeyDialog.jsx");

const onClose = vi.fn();
const onConnected = vi.fn();
const onKeyStored = vi.fn();
afterEach(() => { cleanup(); onClose.mockReset(); onConnected.mockReset(); onKeyStored.mockReset(); });

const open = (connectFn) => render(<ApiKeyDialog providerName="ChatGPT Ads" onClose={onClose} onConnected={onConnected} onKeyStored={onKeyStored} connectFn={connectFn} />);
const input = () => screen.getByLabelText("API key");
const submit = () => screen.getByRole("button", { name: "ตรวจและเชื่อม" });

describe("ApiKeyDialog", () => {
  it("หัวเรื่องและคำอธิบายตามที่ตกลง · ไม่มีป้ายตัวเล็กเหนือหัวข้อ", () => {
    open(vi.fn());
    const dialog = screen.getByRole("dialog", { name: "เชื่อม ChatGPT Ads ด้วย API key" });
    expect(dialog.textContent).toContain("สร้าง key ได้ที่ Ads Manager → Settings → General → API Keys · key นี้สั่งหยุดแคมเปญได้ ระบบจึงเก็บแบบเข้ารหัสและใช้อ่านรายงานอย่างเดียว");
    expect(dialog.querySelector(".sheet-eyebrow")).toBeNull();
  });

  it("ช่องเป็นแบบรหัสผ่าน และปุ่มกดไม่ได้ตอนว่าง", () => {
    open(vi.fn()); expect(input().type).toBe("password"); expect(input().autocomplete).toBe("off");
    expect(input().getAttribute("spellcheck")).toBe("false");
    expect(submit().disabled).toBe(true);
    fireEvent.change(input(), { target: { value: "   " } });
    expect(submit().disabled).toBe(true);   // ช่องว่างล้วนไม่นับว่ากรอกแล้ว
    fireEvent.change(input(), { target: { value: "KEY-1" } });
    expect(submit().disabled).toBe(false);
  });

  it("สำเร็จ: ล้างช่อง โชว์บัญชี ไม่แสดง key ที่ไหน", async () => {
    const connectFn = vi.fn(async () => ({ account: { id: "adacct_1", name: "TEAMDEE", currency: "THB", timezone: "Asia/Bangkok", status: "active" } }));
    open(connectFn); fireEvent.change(input(), { target: { value: "  KEY-SECRET-0123456789  " } });
    fireEvent.click(submit());
    await screen.findByText(/TEAMDEE/);
    expect(connectFn).toHaveBeenCalledWith("KEY-SECRET-0123456789");
    expect(document.body.innerHTML).not.toContain("KEY-SECRET");
    expect(screen.getByText("THB · Asia/Bangkok")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ใช้บัญชีนี้" }));
    expect(onConnected).toHaveBeenCalledWith(expect.objectContaining({ id: "adacct_1" }));
  });

  it("ระหว่างส่ง: ปุ่มกดไม่ได้ (กันส่งซ้ำ)", async () => {
    let release;
    const connectFn = vi.fn(() => new Promise((resolve) => { release = () => resolve({ account: { id: "adacct_1", name: "TEAMDEE" } }); }));
    open(connectFn); fireEvent.change(input(), { target: { value: "KEY-1" } });
    fireEvent.click(submit());
    const busy = screen.getByRole("button", { name: /กำลังตรวจ/ });
    expect(busy.disabled).toBe(true);
    fireEvent.click(busy);
    expect(connectFn).toHaveBeenCalledTimes(1);
    await act(async () => { release(); });
  });

  it("กด Enter ในช่อง = ตรวจและเชื่อม", async () => {
    const connectFn = vi.fn(async () => ({ account: { id: "adacct_1", name: "TEAMDEE" } }));
    open(connectFn); fireEvent.change(input(), { target: { value: "KEY-1" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    await screen.findByText(/TEAMDEE/);
    expect(connectFn).toHaveBeenCalledWith("KEY-1");
  });

  it("key ผิด: ข้อความไทยใน alert ช่องยังแก้ได้", async () => {
    open(vi.fn(async () => { throw Object.assign(new Error("OPENAI_KEY_INVALID"), { code: "OPENAI_KEY_INVALID" }); }));
    fireEvent.change(input(), { target: { value: "KEY-SECRET-0123456789" } });
    fireEvent.click(submit());
    expect((await screen.findByRole("alert")).textContent).toContain("OpenAI ไม่รับ key นี้");
    expect(input().value).toBe("KEY-SECRET-0123456789");
    expect(input().getAttribute("aria-invalid")).toBe("true");
    // ข้อความ error ไม่ทวน key กลับ
    expect(screen.getByRole("alert").textContent).not.toContain("KEY-SECRET");
    // เริ่มแก้ = ข้อความเตือนหายไป
    fireEvent.change(input(), { target: { value: "KEY-OTHER" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("Escape ปิด", () => { open(vi.fn()); fireEvent.keyDown(document, { key: "Escape" }); expect(onClose).toHaveBeenCalled(); });

  it("วาง key ค้างไว้แล้วกดปิด = ถามก่อน (key บางที่โชว์ครั้งเดียวตอนสร้าง)", () => {
    open(vi.fn());
    fireEvent.change(input(), { target: { value: "KEY-1" } });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "ปิดโดยไม่บันทึก?" })).toBeTruthy();
  });

  it("ไม่เก็บ key ไว้ใน localStorage / sessionStorage", async () => {
    const setLocal = vi.spyOn(Storage.prototype, "setItem");
    open(vi.fn(async () => ({ account: { id: "adacct_1", name: "TEAMDEE" } })));
    fireEvent.change(input(), { target: { value: "KEY-SECRET-9" } });
    fireEvent.click(submit());
    await screen.findByText(/TEAMDEE/);
    expect(setLocal.mock.calls.flat().join(" ")).not.toContain("KEY-SECRET");
    setLocal.mockRestore();
  });
});

/* รีวิวรอบ 1 (task-10-review.md) — ปัญหาที่ probe ของผู้รีวิวทำซ้ำได้ */
describe("ApiKeyDialog — รีวิวรอบ 1", () => {
  /* I3: input แบบ controlled ทำให้ React เขียน key ลง attribute value → อยู่ใน outerHTML ให้ส่วนขยาย/ตัวเก็บ error อ่านได้ */
  it("I3: key ไม่อยู่ใน DOM attribute ทั้งตอนพิมพ์และหลัง error · แต่ช่องยังเก็บค่าให้แก้", async () => {
    open(vi.fn(async () => { throw Object.assign(new Error("OPENAI_KEY_INVALID"), { code: "OPENAI_KEY_INVALID" }); }));
    fireEvent.change(input(), { target: { value: "KEY-SECRET-XYZ" } });
    expect(input().getAttribute("value")).toBeNull();
    expect(document.body.innerHTML).not.toContain("KEY-SECRET");
    expect(input().value).toBe("KEY-SECRET-XYZ");
    fireEvent.click(submit());
    await screen.findByRole("alert");
    expect(document.body.innerHTML).not.toContain("KEY-SECRET");
    expect(input().value).toBe("KEY-SECRET-XYZ");
  });

  /* I2: server เก็บ key แล้ว = หน้าหลักต้องรู้ทันที ไม่ว่าคนจะปิดกล่องด้วยทางไหน */
  it("I2: connectFn สำเร็จ = เรียก onKeyStored(account) ทันที ก่อนกด ใช้บัญชีนี้ · ปิดด้วย Esc ไม่เรียก onConnected", async () => {
    open(vi.fn(async () => ({ account: { id: "adacct_1", name: "TEAMDEE" } })));
    fireEvent.change(input(), { target: { value: "KEY-1" } });
    fireEvent.click(submit());
    await screen.findByRole("button", { name: "ใช้บัญชีนี้" });
    expect(onKeyStored).toHaveBeenCalledWith(expect.objectContaining({ id: "adacct_1" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
    expect(onConnected).not.toHaveBeenCalled();
  });

  it("I2: ปิดกล่อง (ยืนยันทิ้ง) ระหว่างรอ แล้วคำตอบมาทีหลัง = ยังเรียก onKeyStored", async () => {
    let release;
    const view = open(vi.fn(() => new Promise((resolve) => { release = () => resolve({ account: { id: "adacct_9", name: "TD" } }); })));
    fireEvent.change(input(), { target: { value: "KEY-1" } });
    fireEvent.click(submit());
    view.unmount();   // หน้าหลักถอดกล่องออก (ปิดแล้ว)
    await act(async () => { release(); });
    expect(onKeyStored).toHaveBeenCalledWith(expect.objectContaining({ id: "adacct_9" }));
  });

  /* M1: กด Enter แล้วช่องหาย โฟกัสตกไป body (Tab หลุดหลังฉาก) — ย้ายไปปุ่มถัดไป · ประกาศผลผ่าน status ที่มีอยู่ก่อนแล้ว */
  it("M1: สำเร็จแล้วโฟกัสอยู่ที่ปุ่ม ใช้บัญชีนี้ · ผลประกาศใน role=status ที่มีอยู่ตั้งแต่เปิดกล่อง", async () => {
    open(vi.fn(async () => ({ account: { id: "adacct_1", name: "TEAMDEE", currency: "THB" } })));
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");
    fireEvent.change(input(), { target: { value: "KEY-1" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    const use = await screen.findByRole("button", { name: "ใช้บัญชีนี้" });
    expect(document.activeElement).toBe(use);
    expect(screen.getByRole("status")).toBe(status);
    expect(status.textContent).toContain("TEAMDEE");
  });

  /* M2: ยกเลิก ต้องถามเหมือน ✕/Esc เมื่อมี key ค้าง · ระหว่างส่งกดไม่ได้ */
  it("M2: ยกเลิก ตอนมี key ค้าง = ถามก่อน · ระหว่างส่ง ยกเลิก กดไม่ได้", async () => {
    let release;
    open(vi.fn(() => new Promise((resolve) => { release = () => resolve({ account: { id: "a", name: "TD" } }); })));
    fireEvent.change(input(), { target: { value: "KEY-1" } });
    fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));
    expect(onClose).not.toHaveBeenCalled();
    const ask = screen.getByRole("dialog", { name: "ปิดโดยไม่บันทึก?" });
    fireEvent.click(screen.getByRole("button", { name: "กลับไปกรอกต่อ" }));
    expect(screen.queryByRole("dialog", { name: "ปิดโดยไม่บันทึก?" })).toBeNull();
    expect(ask.isConnected).toBe(false);
    fireEvent.click(submit());
    expect(screen.getByRole("button", { name: "ยกเลิก" }).disabled).toBe(true);
    await act(async () => { release(); });
  });

  it("M2: ยกเลิก ตอนช่องว่าง = ปิดทันที", () => {
    open(vi.fn());
    fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));
    expect(onClose).toHaveBeenCalled();
  });

  /* F1: Sheet ปกติล็อกความสูงขั้นต่ำ — กล่องช่องเดียวเหลือที่ว่างโล่งบนจอ ≥700px */
  it("F1: ใช้ Sheet แบบ compact", () => {
    open(vi.fn());
    expect(screen.getByRole("dialog", { name: "เชื่อม ChatGPT Ads ด้วย API key" }).classList.contains("compact")).toBe(true);
  });
});
