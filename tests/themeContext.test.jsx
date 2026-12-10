// @vitest-environment jsdom
/* แอป "จังหวะ" ใช้ธีมมืดอย่างเดียว (อาร์ตเคาะ 9 ธ.ค. 69) — คนที่เคยเลือกธีมสว่างไว้ในเครื่อง
   ต้องเห็นธีมมืด ไม่ใช่สีครีมปนกับ token ใหม่ที่ไม่มีคู่สว่าง */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ThemeProvider, useTheme } from "../src/foundation/context/ThemeContext.jsx";

afterEach(() => { cleanup(); localStorage.clear(); document.documentElement.className = ""; });

function Probe() { const { theme } = useTheme(); return <span>{theme}</span>; }

describe("ThemeProvider", () => {
  it("ไม่สนค่า light ที่เคยจำไว้ในเครื่อง — ธีมมืดเสมอ", () => {
    localStorage.setItem("ssb.theme", "light");
    document.documentElement.classList.add("light");
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByText("dark")).toBeTruthy();
    expect(document.documentElement.classList.contains("light")).toBe(false);
  });
});
