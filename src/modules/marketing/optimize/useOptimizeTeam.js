import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { validRules } from "../campaigns/campaignInsights.js";

const empty = [];
export function useOptimizeTeam(real, w, enabled) {
  const active = real && enabled && !!apiClient.ads.optimizeBoard;
  const period = [w.start,w.end,w.before,w.until].join(":");
  const [state, set] = useState(null);
  const [problem, warn] = useState("");
  const [saving, save] = useState(false);
  const current = useRef(0);
  const busy = useRef(false);
  const refresh = useCallback(async (action = "read", input) => {
    if (!active || busy.current) return false;
    const id = ++current.current;
    if (action !== "read") { busy.current = true; save(true); }
    try {
      const board = await apiClient.ads.optimizeBoard(period, action, input);
      if (id !== current.current) return false;
      if (!validRules(board?.rules) || !Array.isArray(board.actions) || !Array.isArray(board.checks)) throw new Error("BAD_BOARD");
      set({ period, ...board });
      warn("");
      return true;
    } catch (e) {
      if (id === current.current) {
        warn(e.message === "BOARD_CHANGED" ? "มีผู้แก้ไขก่อนหน้า โหลดข้อมูลทีมใหม่" :
          action === "read" ? "ยังอ่านสถานะทีมไม่ได้" : "บันทึกไม่ได้ ตรวจรายการซ้ำและสิทธิ์ของคุณ");
      }
      return false;
    } finally {
      if (action !== "read") { busy.current = false; save(false); }
    }
  }, [period, active]);
  useEffect(() => {
    if (!active) return;
    const read = () => { if (!document.hidden) void refresh(); };
    const cancel = () => { current.current++; };
    void refresh();
    window.addEventListener("focus", read);
    const timer = setInterval(read, 30000);
    return () => { cancel(); clearInterval(timer); window.removeEventListener("focus", read); };
  }, [active, refresh]);
  const data = state?.period === period ? state : null;
  return active ? { ...data, actions:data?.actions ?? empty, checks:data?.checks ?? empty, problem, saving, refresh, ready:!!data } : null;
}

async function digest(text) {
  const value = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return Array.from(new Uint8Array(value), b => b.toString(16).padStart(2,"0")).join("");
}

// Store only opaque hashes of a scoped review and its evidence. Reopen after a source correction.
export function useReviewRows(items, team, stamp) {
  const input = team ? JSON.stringify(items.map(x => [x.reviewId, x.signature])) : "";
  const [cache, setCache] = useState(null);
  useEffect(() => {
    if (!input) return;
    let ignore = false;
    Promise.all(JSON.parse(input).map(async ([key, value]) => ({
      key: await digest(key), signature: await digest(JSON.stringify([stamp,value])),
    }))).then(keys => { if (!ignore) setCache({ input, stamp, keys }); })
      .catch(() => { if (!ignore) setCache({ input, stamp, error:true }); });
    return () => { ignore = true; };
  }, [input, stamp]);
  const checks = useMemo(() => new Map(team?.checks.map(c => [c.key, c])), [team?.checks]);
  if (!team) return items;
  const ready = cache?.input === input && cache.stamp === stamp;
  return items.map((item,i) => {
    const token = ready && cache.keys?.[i];
    const prior = checks.get(token?.key);
    const reviewer = prior && prior.signature === token.signature ? prior : null;
    return { ...item, reviewer, done: !!reviewer, hashFailed: ready && cache.error,
      write: token ? { ...token, version:prior?.at ?? null, connection:item.account, campaign:item.id } : null };
  });
}
