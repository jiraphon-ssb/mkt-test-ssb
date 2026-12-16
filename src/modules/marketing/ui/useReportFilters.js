import { useCallback, useEffect, useMemo } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { isoDay } from "../adsScope.js";
import { REPORT_FILTERS_SESSION_KEY, readReportFilters, sharedFilters, writeReportFilters } from "./reportFilters.js";

/* จำตัวกรองกลางในแท็บนี้ (sessionStorage) — เปิดแบบส่วนตัว/บล็อกไว้ = ไม่จำ ลิงก์ยังใช้ได้ */
export const readSession = () => {
  try { return JSON.parse(sessionStorage.getItem(REPORT_FILTERS_SESSION_KEY) ?? "null"); } catch { return null; }
};
export const saveSession = (value) => {
  try { sessionStorage.setItem(REPORT_FILTERS_SESSION_KEY, JSON.stringify(value)); } catch { /* ไม่จำก็ได้ */ }
};

/** [filters, update(patch)] · page = ตัวกรองเฉพาะหน้า {key: {default, allowed?}} — ประกาศเป็นค่าคงที่นอก component */
export function useReportFilters(page = NO_PAGE, { onEntry, localPeriod } = {}) {
  const [params, setParams] = useSearchParams();
  const { state: currentState } = useLocation();
  const today = isoDay(new Date());
  const query = params.toString();
  const read = useCallback((search) => {
    const parsed = readReportFilters(search, readSession(), { today, page });
    return onEntry && !search.has("period") ? onEntry(parsed, today, search) : parsed;
  }, [today, page, onEntry]);
  const filters = useMemo(() => read(params), [params, read]);
  // ลิงก์สะท้อนตัวกรองจริงเสมอ (คัดลอกลิงก์ไปส่งได้ทันที) + จำตัวกรองกลางไว้ให้หน้าอื่น
  useEffect(() => {
    // A page-only shortcut can change its own dates without resetting the
    // calendar used by Overview and Creative in the same browser tab.
    if (localPeriod?.(filters)) {
      const { brand, channel, basis } = filters;
      saveSession({ ...readSession(), brand, channel, basis });
    } else saveSession(sharedFilters(filters));
    const next = writeReportFilters(params, filters, { page });
    if (next.toString() !== query) setParams(next, { replace: true, state: currentState });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, localPeriod]);
  /* { push: true } = เพิ่มใน history (ปุ่ม Back ย้อนได้) — ใช้ตอนเจาะชั้นในหน้าแคมเปญ · ปกติแทนที่ */
  const update = useCallback((patch, { push = false, state = push ? null : currentState } = {}) => {
    setParams((prev) => writeReportFilters(prev, { ...read(prev), ...patch }, { page }), { replace: !push, state });
  }, [setParams, read, page, currentState]);
  return [filters, update];
}
const NO_PAGE = {};
