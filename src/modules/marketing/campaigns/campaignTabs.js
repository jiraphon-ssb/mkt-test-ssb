/* ระบบ tab หน้าแคมเปญ (สเปก docs/superpowers/specs/2026-12-11-campaign-tabs-design.md)
   tab ของหน้ารายละเอียดที่เปิดไว้ — { c, s, a, label } · จำใน sessionStorage ของแท็บเบราว์เซอร์นี้ */
import { useCallback, useState } from "react";

export const MAX_TABS = 8;
const KEY = "ssb.campaigns.tabs";
const SEP = "␟";

export const kindOf = (t) => (t.a ? "ad" : t.s ? "adset" : "campaign");
export const tabIdOf = (t) => [t.c, t.s ?? "", t.a ?? ""].join(SEP);
const clean = (t) => ({ c: t.c, s: t.s ?? "", a: t.a ?? "", label: t.label ?? "" });

/** เปิด tab: มีแล้ว = อัปเดตชื่อ · ใหม่ = ต่อท้าย · เกิน MAX = ปิดอันเก่าสุดที่ไม่ได้ดูอยู่ */
export function addTab(list, tab, { activeId = null, max = MAX_TABS } = {}) {
  const id = tabIdOf(tab);
  const have = list.find((t) => tabIdOf(t) === id);
  if (have) return !tab.label || have.label === tab.label ? list : list.map((t) => (t === have ? { ...t, label: tab.label } : t));
  let next = [...list, clean(tab)];
  while (next.length > max) {
    const drop = next.findIndex((t) => tabIdOf(t) !== activeId && tabIdOf(t) !== id);
    if (drop < 0) break;
    next = next.filter((_, i) => i !== drop);
  }
  return next;
}
export const removeTab = (list, id) => list.filter((t) => tabIdOf(t) !== id);
/** ‹ › เลื่อนพี่น้อง = ใช้ tab เดิม · อันใหม่เปิดอยู่แล้ว = รวมเป็นอันเดียว */
export function replaceTab(list, id, tab) {
  const nid = tabIdOf(tab);
  if (list.some((t) => tabIdOf(t) === nid)) return removeTab(list, id);
  return list.map((t) => (tabIdOf(t) === id ? clean(tab) : t));
}
/** ปิด tab ที่ดูอยู่ → กลับรายการชนิดนั้น กรองตามต้นทาง */
export function closeTarget(t) {
  const kind = kindOf(t);
  if (kind === "ad") return { tab: "ad", fc: t.c, fs: t.s ?? "" };
  if (kind === "adset") return { tab: "adset", fc: t.c, fs: "" };
  return { tab: "campaign", fc: "", fs: "" };
}

const read = () => {
  try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((t) => t && t.c) : []; } catch { return []; }
};
const write = (list) => { try { sessionStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ไม่จำก็ได้ */ } };

/** [tabs, update(fn)] — fn รับรายการเดิม คืนรายการใหม่ */
export function useOpenTabs() {
  const [tabs, setTabs] = useState(read);
  const update = useCallback((fn) => setTabs((prev) => { const next = fn(prev); if (next !== prev) write(next); return next; }), []);
  return [tabs, update];
}
