// @vitest-environment jsdom
/* แท็บบัญชี Meta (รื้อ 10 ธ.ค. 69): เดิมมี 2 ตารางที่ไล่บัญชีชุดเดียวกันซ้ำ (บัญชี + Creative)
   รวมเป็นตารางเดียว แถวละบัญชี · คอลัมน์ Creative บอกจำนวนชิ้น ภาพจริง และผลรอบล่าสุด */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

vi.mock("../src/foundation/auth/AuthContext.jsx", () => ({ useAuth: () => ({ demo: true, user: null }) }));
vi.mock("../src/modules/marketing/useMkt.jsx", () => ({ useApp: () => ({ data: {}, toast: () => {} }) }));
const { MetaAccountTable } = await import("../src/modules/marketing/ads/SyncStatusView.jsx");

afterEach(cleanup);
const brands = [{ id: "b_td", name: "TEAMDEE", color: "#1F6FEB" }, { id: "b_ta", name: "t around", color: "#E5484D" }];
const base = { provider: "Meta Ads", connected: true, state: "healthy", label: "ข้อมูลล่าสุดปกติ", lastSuccessAt: "2026-09-17T01:00:00Z", ageHours: 2, missingDays: 0, creativeEnabled: true, reconciliation: { ready: true } };
const accounts = [
  { ...base, key: "a", connectionId: "c1", brandId: "b_td", brand: "TEAMDEE", accountId: "act_1" },
  { ...base, key: "b", connectionId: "c2", brandId: "b_ta", brand: "t around", accountId: "act_2" },
];
const latest = new Map([["c1", { status: "success", started_at: "2026-09-17T01:00:00Z", summary: { total: 10, withPostMedia: 5, missingScopes: ["business_management"] } }]]);

describe("MetaAccountTable", () => {
  it("ตารางเดียว แถวละบัญชี — ไม่ไล่บัญชีซ้ำในตาราง Creative แยก", () => {
    render(<MetaAccountTable accounts={accounts} brands={brands} latestByConnection={latest} />);
    expect(screen.getAllByRole("table")).toHaveLength(1);
    expect(screen.getAllByRole("row").filter((row) => !row.classList.contains("head"))).toHaveLength(2);
    expect(screen.getByRole("columnheader", { name: "Creative" })).toBeTruthy();
  });

  it("คอลัมน์ Creative: จำนวนชิ้น · ภาพจริง % · ขาดสิทธิ์ = ต้องเชื่อม Meta ใหม่ · ยังไม่มีรอบ = บอกตรงๆ", () => {
    render(<MetaAccountTable accounts={accounts} brands={brands} latestByConnection={latest} />);
    const td = screen.getByText("TEAMDEE").closest('[role="row"]');
    expect(td.textContent).toContain("10 ชิ้น");
    expect(td.textContent).toMatch(/ภาพจริง 50\.00%/);
    expect(within(td).getByText("ต้องเชื่อม Meta ใหม่")).toBeTruthy();
    const ta = screen.getByText("t around").closest('[role="row"]');
    expect(within(ta).getByText("ยังไม่มีรอบที่บันทึก")).toBeTruthy();
  });

  it("แถวมีโมโนแกรมแบรนด์ ระบุบัญชีได้ด้วยตา", () => {
    render(<MetaAccountTable accounts={accounts} brands={brands} latestByConnection={latest} />);
    expect(screen.getByText("TEAMDEE").closest('[role="row"]').querySelector(".ads-brandmark")).toBeTruthy();
  });
});
