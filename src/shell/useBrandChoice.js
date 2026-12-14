import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../modules/marketing/useMkt.jsx";
import { useMonthPulse } from "./useMonthPulse.js";
import { readReportFilters } from "../modules/marketing/ui/reportFilters.js";
import { readSession, saveSession } from "../modules/marketing/ui/useReportFilters.js";
import { isoDay } from "../modules/marketing/adsScope.js";
import { REPORT_PATHS } from "./routes.jsx";

/* แบรนด์ที่ดู — คือตัวกรอง "brand" ตัวเดียวกับหน้ารายงาน ไม่ใช่ตัวกรองใหม่ (ย้ายมาจาก BrandScope ของ sidebar เดิม)
   หน้ารายงาน (ภาพรวม · แคมเปญ · Creative) = เขียนลงลิงก์ ส่งต่อแล้วเห็นแบรนด์เดียวกัน
   หน้าอื่น (Sync · บิล) = จำไว้ในแท็บ ไปหน้ารายงานแล้วไม่ต้องเลือกใหม่ — ไม่ยัดพารามิเตอร์รายงานลงลิงก์หน้าที่ไม่ใช้
   จังหวะรายแบรนด์ = ยอดเดือนนี้ (useMonthPulse) · ยอดจริงยังโหลด = ไม่มีตัวเลข */
export function useBrandChoice() {
  const { data } = useApp();
  const pulse = useMonthPulse();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [, bump] = useState(0);   // หน้าที่ไม่ใช่รายงาน: เขียน session แล้วต้องวาดใหม่เอง

  const brands = (data?.brands ?? []).filter((b) => b.active !== false);
  const options = [{ id: "all", name: "ทุกแบรนด์" }, ...brands];
  const current = readReportFilters(new URLSearchParams(search), readSession(), { today: isoDay(new Date()) }).brand;
  const picked = brands.find((b) => b.id === current) ?? null;
  const paceOf = (id) => {
    const p = id === "all" ? pulse?.overall : pulse?.brands?.find((x) => x.id === id);
    return p && p.paceValue != null && p.paceState ? p : null;
  };

  const choose = (id) => {
    saveSession({ ...(readSession() ?? {}), brand: id });
    if (REPORT_PATHS.includes(pathname)) {
      const next = new URLSearchParams(search);
      if (id === "all") next.delete("brand"); else next.set("brand", id);
      if (pathname === "/mkt/campaigns" && id !== current) {
        for (const key of ["fc","fs","c","s","a","open","item","context","view"]) next.delete(key);
        if (next.get("panel") !== "optimize") next.delete("panel");
      }
      const q = next.toString();
      navigate({ pathname, search: q ? `?${q}` : "" }, { replace: true });
    } else bump((n) => n + 1);
  };

  return { options, current: picked ? picked.id : "all", picked, paceOf, choose, spendThrough: pulse?.spendThrough ?? null };
}
