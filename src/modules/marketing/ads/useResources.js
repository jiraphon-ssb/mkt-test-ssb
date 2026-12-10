/* โหลดข้อมูลหลายชุดแยกกัน — ชุดไหนเสร็จขึ้นก่อน · โหลดซ้ำเก็บข้อมูลเดิมไว้ระหว่างรอ (ไม่กระพริบเป็นค่าว่าง)
   cacheKey (เช่น id ผู้ใช้) = จำผลรอบก่อนไว้ในหน่วยความจำ — เข้าหน้าซ้ำเห็นข้อมูลเดิมทันทีแล้วโหลดใหม่เบื้องหลัง
   (ตรวจการโหลด 10 ธ.ค. 69: หน้าสถานะ Sync เดิมขึ้นโครงว่างทุกครั้งที่เข้า) · คีย์ต่างกัน = ไม่เห็นของกัน (บางชุดอ่านได้เฉพาะหัวหน้าทีม) */
import { useCallback, useRef, useState } from "react";

const remembered = new Map();   // cacheKey → { [ชุด]: data }

export function useResources(loaders, { cacheKey = null } = {}) {
  const [state, setState] = useState(() => {
    const saved = cacheKey != null ? remembered.get(cacheKey) : null;
    return saved ? Object.fromEntries(Object.entries(saved).map(([key, data]) => [key, { data, settled: true, loading: false, error: null }])) : {};
  });
  const generation = useRef(0);
  const latest = useRef({ loaders, cacheKey });
  latest.current = { loaders, cacheKey };
  const reload = useCallback(() => {
    const gen = ++generation.current;
    const key = latest.current.cacheKey;
    for (const [name, load] of Object.entries(latest.current.loaders)) {
      setState((s) => ({ ...s, [name]: { data: s[name]?.data, settled: s[name]?.settled ?? false, loading: true, error: null } }));
      Promise.resolve(load ? load() : null)
        .then((data) => {
          if (gen !== generation.current) return;
          if (key != null) remembered.set(key, { ...remembered.get(key), [name]: data });
          setState((s) => ({ ...s, [name]: { data, settled: true, loading: false, error: null } }));
        })
        .catch((error) => { if (gen === generation.current) setState((s) => ({ ...s, [name]: { data: s[name]?.data, settled: true, loading: false, error } })); });
    }
  }, []);
  return [state, reload];
}
