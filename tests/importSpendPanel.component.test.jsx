// @vitest-environment jsdom
/* นำเข้าค่าแอดจากไฟล์ — กติกาสำคัญ: เลือกไฟล์แล้ว "ยังไม่เขียน" ต้องให้คนตรวจสรุปก่อนเสมอ
   ไฟล์ตัวอย่างยึดของจริงจาก OpenAI Ads Manager (มี BOM · ทุกช่องมีเครื่องหมายคำพูด) */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ImportSpendPanel } from "../src/modules/marketing/ads/ImportSpendPanel.jsx";

afterEach(cleanup);

const CSV = '﻿date,campaign_id,campaign_name,campaign_status,impressions,clicks,conversions,spend\n'
  + '"2026-10-06","c1","TD","active","1831","49","0","219.87"\n'
  + '"2026-10-07","c1","TD","active","1018","44","0","216.26"\n';
const conn = { id: "c-1", provider: "openai", external_account_id: "adacct_x", account_name: "TEAMDEE ChatGPT", brand_name: "TEAMDEE" };

const open = (props = {}) => render(<ImportSpendPanel
  connections={[conn]} batches={[]} importFn={vi.fn()} loadExisting={async () => []} {...props} />);

const pickFile = async (text = CSV, name = "campaigns.csv") => {
  const input = document.querySelector('input[type="file"]');
  const file = new File([text], name, { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => text });
  fireEvent.change(input, { target: { files: [file] } });
};

describe("ImportSpendPanel", () => {
  it("เลือกไฟล์แล้วขึ้นสรุปก่อน ยังไม่เขียนลงฐาน", async () => {
    const importFn = vi.fn();
    open({ importFn });
    await pickFile();
    expect(await screen.findByText(/฿436.13/)).toBeTruthy();
    expect(importFn).not.toHaveBeenCalled();
  });

  it("สรุปบอกช่วงวันและจำนวนวันที่จะเขียน", async () => {
    open();
    await pickFile();
    const box = await screen.findByRole("group", { name: /ตรวจก่อนนำเข้า/ });
    expect(box.textContent).toContain("2 วัน");
    expect(box.textContent).toMatch(/6.*ต\.ค\..*7.*ต\.ค\./);
  });

  it("กดยืนยันถึงเขียน และส่งแถวที่แกะได้ไปจริง", async () => {
    const importFn = vi.fn().mockResolvedValue({ batch_id: "b1", inserted: 2, updated: 0 });
    open({ importFn });
    await pickFile();
    fireEvent.click(await screen.findByRole("button", { name: /ยืนยันนำเข้า/ }));
    await waitFor(() => expect(importFn).toHaveBeenCalledOnce());
    const payload = importFn.mock.calls[0][0];
    expect(payload.rows).toEqual([
      { fact_date: "2026-10-06", spend: 219.87 },
      { fact_date: "2026-10-07", spend: 216.26 },
    ]);
    expect(payload.batch.connection_id).toBe("c-1");
  });

  it("ไฟล์ที่เคยอัปแล้วขึ้นคำเตือน แต่ยังอัปซ้ำได้ (ยอดไม่บวกซ้ำอยู่แล้ว)", async () => {
    const { fileHashOf } = await import("../src/modules/marketing/ads/importModel.js");
    const hash = await fileHashOf(CSV);
    open({ batches: [{ file_hash: hash, created_at: "2026-10-07T03:00:00Z", connection_id: "c-1" }] });
    await pickFile();
    expect(await screen.findByText(/เคยอัปไฟล์นี้แล้ว/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /ยืนยันนำเข้า/ }).disabled).toBe(false);
  });

  it("ไฟล์ผิดรูป = บอกเป็นคำว่าขาดคอลัมน์อะไร ไม่โชว์ stack และกดยืนยันไม่ได้", async () => {
    open();
    await pickFile("campaign_name,clicks\nA,10\n", "wrong.csv");
    expect(await screen.findByText(/ไม่พบคอลัมน์/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /ยืนยันนำเข้า/ })).toBeNull();
  });

  it("ไฟล์ข้ามวัน = เตือนว่าช่วงนี้ขาดวันไหนไปบ้าง ก่อนกดยืนยัน", async () => {
    open();
    await pickFile('﻿date,spend\n"2026-10-01","10"\n"2026-10-04","20"\n', "gap.csv");
    expect(await screen.findByText(/ไม่มีข้อมูล 2 วัน/)).toBeTruthy();
  });

  it("ยังไม่มีบัญชีแบบไฟล์ = ชวนให้เพิ่มบัญชีก่อน ไม่ใช่โชว์ช่องอัปโหลดเปล่าๆ", () => {
    open({ connections: [] });
    expect(screen.getByText(/เพิ่มบัญชีแบบไฟล์ก่อนนำเข้ารายงาน Ads Manager/)).toBeTruthy();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });
});

/* 9 ต.ค. 69: ไฟล์ Google บอกสกุลเงินมาด้วย — ไม่ตรงกับบัญชีต้องปฏิเสธ ไม่แปลงค่าเงินเอง */
describe("ImportSpendPanel — Google Ads", () => {
  const G = "รายงานแคมเปญ\n1 - 2 ต.ค.\nวัน,สถานะของแคมเปญ,แคมเปญ,รหัสสกุลเงิน,ค่าใช้จ่าย\n"
    + "2026-10-01,เปิดใช้อยู่,TD Search,THB,100.00\n2026-10-01,ทั้งหมด: แคมเปญ, --,THB,100.00\n,ทั้งหมด: บัญชี,,THB,100.00\n";
  const gconn = (currency) => ({ id: "g-1", provider: "google", external_account_id: "1234567890", account_name: "TD Google", brand_name: "TEAMDEE", currency });

  it("สกุลเงินตรงกัน = ขึ้นสรุป และไม่นับแถวสรุปของไฟล์ซ้ำ", async () => {
    open({ connections: [gconn("THB")] });
    await pickFile(G, "google.csv");
    const box = await screen.findByRole("group", { name: /ตรวจก่อนนำเข้า/ });
    expect(box.textContent).toContain("฿100.00");
  });

  it("สกุลเงินไม่ตรงกับบัญชี = ปฏิเสธทั้งไฟล์ กดยืนยันไม่ได้", async () => {
    open({ connections: [gconn("USD")] });
    await pickFile(G, "google.csv");
    expect(await screen.findByText(/สกุลเงิน THB แต่บัญชีตั้งไว้เป็น USD/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /ยืนยันนำเข้า/ })).toBeNull();
  });
});

/* รื้อ 9 ธ.ค. 69 (อาร์ต "ต่อเลย ครีเอทมาได้เลย") — เลือกบัญชีเป็นการ์ด (เห็นว่าแต่ละบัญชีอัปล่าสุดเมื่อไร)
   ลากไฟล์มาวางได้ · มีประวัติไฟล์ที่นำเข้าของบัญชีที่เลือก */
describe("ImportSpendPanel — รื้อหน้าตา", () => {
  const g = { id: "g-1", provider: "google", external_account_id: "123", account_name: "TEAMDEE Google Ads", brand_name: "TEAMDEE", currency: "THB" };
  const batches = [
    { id: "b2", connection_id: "c-1", file_name: "oct-week2.csv", date_from: "2026-10-08", date_to: "2026-10-14", row_count: 7, spend_total: 1520.5, created_at: "2026-10-15T03:00:00Z", file_hash: "h2" },
    { id: "b1", connection_id: "c-1", file_name: "oct-week1.csv", date_from: "2026-10-01", date_to: "2026-10-07", row_count: 7, spend_total: 1400, created_at: "2026-10-08T03:00:00Z", file_hash: "h1" },
    { id: "b9", connection_id: "g-1", file_name: "google.csv", date_from: "2026-10-01", date_to: "2026-10-02", row_count: 2, spend_total: 100, created_at: "2026-10-03T03:00:00Z", file_hash: "h9" },
  ];

  it("บัญชีไม่เกิน 4 = การ์ดให้เลือก บอกแพลตฟอร์มและไฟล์ล่าสุดของแต่ละบัญชี", () => {
    open({ connections: [conn, g], batches });
    const group = screen.getByRole("radiogroup", { name: "บัญชีที่จะนำเข้า" });
    const [first, second] = screen.getAllByRole("radio");
    expect(first.checked).toBe(true);
    expect(group.textContent).toContain("ChatGPT Ads");
    expect(group.textContent).toContain("Google Ads");
    expect(first.closest("label").textContent).toMatch(/ล่าสุด.*14 ต\.ค\./);
    fireEvent.click(second);
    expect(second.checked).toBe(true);
  });

  it("ชื่อบัญชีซ้ำกับชื่อแบรนด์ = แสดงครั้งเดียว (ไม่ขึ้น TEAMDEE · TEAMDEE)", () => {
    open({ connections: [{ ...conn, account_name: "TEAMDEE" }, g], batches });
    expect(screen.getAllByRole("radio")[0].closest("label").querySelector("b").textContent).toBe("TEAMDEE");
  });
  it("ประวัติไฟล์ที่นำเข้า = เฉพาะบัญชีที่เลือก ใหม่ก่อน", () => {
    open({ connections: [conn, g], batches });
    const list = screen.getByRole("list", { name: "ไฟล์ที่นำเข้าล่าสุด" });
    const items = list.querySelectorAll("li");
    expect(items[0].textContent).toContain("oct-week2.csv");
    expect(items[1].textContent).toContain("oct-week1.csv");
    expect(list.textContent).not.toContain("google.csv");
    fireEvent.click(screen.getAllByRole("radio")[1]);
    expect(screen.getByRole("list", { name: "ไฟล์ที่นำเข้าล่าสุด" }).textContent).toContain("google.csv");
  });

  it("ลากไฟล์มาวางที่ช่อง = อ่านไฟล์แล้วขึ้นสรุปให้ตรวจเหมือนกดเลือก", async () => {
    open();
    const zone = screen.getByText(/ลากไฟล์ CSV มาวาง/).closest(".imp-drop");
    const file = new File([CSV], "drop.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", { value: async () => CSV });
    fireEvent.dragOver(zone, { dataTransfer: { files: [file], types: ["Files"] } });
    expect(zone.className).toContain("is-over");
    fireEvent.drop(zone, { dataTransfer: { files: [file], types: ["Files"] } });
    const box = await screen.findByRole("group", { name: /ตรวจก่อนนำเข้า/ });
    expect(box.textContent).toContain("drop.csv");
  });
});
