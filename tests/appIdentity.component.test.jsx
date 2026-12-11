// @vitest-environment jsdom
/* อาร์ต 10 ธ.ค. 69: ระบบชื่อ "SSB Marketing / Ads Optimize" · ใช้โลโก้ SSB จริง (เดิม "จังหวะ — ระบบการตลาด SSB" + ตัว S บนสี่เหลี่ยม) */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("../src/foundation/auth/AuthContext.jsx", () => ({ useAuth: () => ({ signIn: async () => ({}) }) }));
const { default: Login } = await import("../src/shell/Login.jsx");
const { APP_NAME, APP_TITLE } = await import("../src/shell/appIdentity.jsx");

afterEach(cleanup);

describe("ชื่อและโลโก้ระบบ", () => {
  it("ชื่อระบบ = SSB Marketing / Ads Optimize", () => {
    expect(APP_NAME).toBe("SSB Marketing");
    expect(APP_TITLE).toBe("SSB Marketing / Ads Optimize");
  });
  it("แท็บเบราว์เซอร์: ชื่อใหม่ + favicon โลโก้ SSB", () => {
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");   // jsdom: import.meta.url ไม่ใช่ file:
    expect(html).toContain("<title>SSB Marketing / Ads Optimize</title>");
    expect(html).toContain('href="/brand/favicon.png"');
    expect(html).not.toContain("จังหวะ — ระบบการตลาด SSB");
  });
  it("หน้าเข้าสู่ระบบ: โลโก้ SSB จริง + ชื่อระบบ ไม่ใช่ 'SSB GROUP Platform'", () => {
    render(<Login />);
    expect(screen.getByRole("img", { name: "SSB" }).getAttribute("src")).toContain("brand/ssb-logo-on-dark.png");
    expect(screen.getByText("SSB Marketing")).toBeTruthy();
    expect(screen.getByText("Ads Optimize")).toBeTruthy();
    expect(screen.queryByText("SSB GROUP Platform")).toBeNull();
  });
});
