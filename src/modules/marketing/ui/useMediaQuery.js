import { useCallback, useSyncExternalStore } from "react";

/** true เมื่อหน้าจอตรง media query (เช่น "(max-width: 680px)") · ไม่มี matchMedia (เทส/SSR) = false */
export function useMediaQuery(query) {
  const subscribe = useCallback((onChange) => {
    const list = typeof window !== "undefined" ? window.matchMedia?.(query) : null;
    list?.addEventListener?.("change", onChange);
    return () => list?.removeEventListener?.("change", onChange);
  }, [query]);
  return useSyncExternalStore(
    subscribe,
    () => Boolean(typeof window !== "undefined" && window.matchMedia?.(query).matches),
    () => false,
  );
}
