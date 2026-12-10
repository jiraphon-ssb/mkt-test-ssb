// @vitest-environment jsdom
/* ตรวจการโหลด 10 ธ.ค. 69: หน้าสถานะ Sync โหลด ~12 ชุดใหม่ทุกครั้งที่เข้า และขึ้นโครงว่างทุกรอบแม้เพิ่งเปิดมา
   สัญญา: เข้าซ้ำ = เห็นข้อมูลรอบก่อนทันที (settled) แล้วโหลดใหม่เบื้องหลัง
   คนละผู้ใช้ (คีย์ต่างกัน) = ห้ามเห็นข้อมูลของอีกคน (บางชุด RLS ให้เฉพาะหัวหน้าทีม) */
import { describe, expect, it } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { useResources } from "../src/modules/marketing/ads/useResources.js";

const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const mount = (key, loaders) => renderHook(() => { const [res, reload] = useResources(loaders, { cacheKey: key }); useEffect(() => { reload(); }, [reload]); return res; });

describe("useResources — จำผลรอบก่อนตามผู้ใช้", () => {
  it("เข้าครั้งแรก = ยังไม่มีข้อมูล · เข้าซ้ำ = ข้อมูลเดิมขึ้นทันทีระหว่างโหลดใหม่", async () => {
    const first = mount("u1", { runs: async () => ["รอบ 1"] });
    expect(first.result.current.runs?.data).toBeUndefined();
    await waitFor(() => expect(first.result.current.runs?.data).toEqual(["รอบ 1"]));
    first.unmount();

    const next = deferred();
    let calls = 0;
    const again = mount("u1", { runs: () => { calls += 1; return next.promise; } });
    expect(again.result.current.runs).toMatchObject({ data: ["รอบ 1"], settled: true });
    expect(calls).toBe(1);   // ยังโหลดใหม่จริง
    await act(async () => { next.resolve(["รอบ 2"]); });
    await waitFor(() => expect(again.result.current.runs?.data).toEqual(["รอบ 2"]));
  });

  it("คนละผู้ใช้ = ไม่เห็นข้อมูลของอีกคน", async () => {
    const lead = mount("lead", { snapshots: async () => ["ข้อมูลหัวหน้าทีม"] });
    await waitFor(() => expect(lead.result.current.snapshots?.data).toEqual(["ข้อมูลหัวหน้าทีม"]));
    lead.unmount();
    const other = mount("staff", { snapshots: () => new Promise(() => {}) });
    expect(other.result.current.snapshots?.data).toBeUndefined();
  });

  it("ไม่ส่ง cacheKey = ไม่จำ (พฤติกรรมเดิม)", async () => {
    const a = renderHook(() => { const [res, reload] = useResources({ x: async () => 1 }); useEffect(() => { reload(); }, [reload]); return res; });
    await waitFor(() => expect(a.result.current.x?.data).toBe(1));
    a.unmount();
    const b = renderHook(() => useResources({ x: async () => 2 })[0]);
    expect(b.result.current.x).toBeUndefined();
  });
});
