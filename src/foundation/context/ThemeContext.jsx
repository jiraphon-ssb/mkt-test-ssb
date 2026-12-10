import { createContext, useContext } from "react";

/* ธีม — แอป "จังหวะ" มีธีมมืดอย่างเดียว (อาร์ตเคาะ 9 ธ.ค. 69 ตอนแยกออกจาก platform)
   token ใหม่ใน theme.css ไม่มีคู่สว่าง → ถ้ายังเปิด .light ไว้จะได้สีครีมปนน้ำเงิน
   คงชื่อ hook/ฟังก์ชันไว้ให้โค้ดกราฟเดิม (isLightTheme) เรียกได้ แต่ตอบ "มืด" เสมอ
   และล้างค่าที่เคยจำไว้ในเครื่อง (ssb.theme) ทิ้ง */

const ThemeContext = createContext({ theme: "dark", toggle: () => {} });
const KEY = "ssb.theme";
const VALUE = { theme: "dark", toggle: () => {} };

function forceDark() {
  document.documentElement.classList.remove("light");
  try { localStorage.removeItem(KEY); } catch { /* private mode */ }
}

export function ThemeProvider({ children }) {
  forceDark();   // ก่อนลูกตัวไหน render (กราฟอ่าน class ตอน render) — ทำซ้ำได้ไม่มีผลข้างเคียง
  return <ThemeContext.Provider value={VALUE}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

/** For imperative drawing (Chart.js) — always false: the app is dark only. */
export function isLightTheme() {
  return false;
}
