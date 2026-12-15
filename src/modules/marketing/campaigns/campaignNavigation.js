import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { compactLayout } from "../../../foundation/design/compact.js";
import { comparisonSelection, observationFields, PAGES } from "./campaignPreferences.js";

export const panelFilters = {
  panel: { default: "table", allowed: Object.keys(PAGES) },
  item: { default: "" },
  context: { default: "" },
};

// Only non-sensitive display options belong in shareable links. IDs are always
// resolved against the inventory of the active user, brand and channel.
const textKeys = ["kind", "mode", "level", "reason", "metric", "field", "query", "event", "bucket", "sort", "stage"];
const flags = ["only", "detail", "analysis", "done", "expanded", "budget", "scoped"];
export function readContext(value) {
  const result = {};
  if (!value || typeof value !== "object") return result;
  for (const k of textKeys) if (typeof value[k] === "string" && value[k]) result[k] = value[k];
  for (const k of flags) if (value[k] === true) result[k] = true;
  if (Array.isArray(value.ids)) Object.assign(result, comparisonSelection(value));
  if ([1, 3, 7, 14].includes(value.days)) result.days = value.days;
  return { ...result, ...observationFields(value.observation) };
}
export function panelFields({ page, item, ...options }) {
  const context = readContext(options);
  return {
    panel: Object.hasOwn(PAGES, page) ? page : "table",
    item: typeof item === "string" ? item : "",
    context: Object.keys(context).length ? JSON.stringify(context) : "",
  };
}

export function campaignRoute(filters) {
  let context;
  try {
    context = JSON.parse(filters.context);
  } catch { /* malformed link */ }
  const route = { page: filters.panel, item: filters.item, ...readContext(context) };
  if (route.page === "history") {
    // Older saved views sometimes retained only the detail flag, without the original account or date.
    const missingTarget = route.detail && !route.event && !route.item && !route.ids?.length && !route.scoped && !route.observation;
    const brokenLink = filters.context && (!context || typeof context !== "object" || Array.isArray(context));
    if (missingTarget || brokenLink) route.observation = null;
  }
  return route;
}

export function useCampaignNavigation(filters, setFilters, closedDetail) {
  const { key, state } = useLocation();
  const navigate = useNavigate();
  const route = campaignRoute(filters);
  const closing = useRef(null);
  const action = useNavigationType();
  const previous = useRef({ page: route.page, state });
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { page: route.page, state };
    if (from.page === route.page || !window.matchMedia?.(compactLayout).matches) return;
    // Restore only a return to the parent. A new report opens at its title,
    // not at the old page's last row. Same-page filters retain their position.
    const returning = action === "POP" && from.state?.parent === route.page;
    window.scrollTo(0, returning ? from.state.scroll ?? 0 : 0);
  }, [action, route.page, state]);
  // Browser Back steps through individual objects. Explicit close skips only the
  // entries created by this dialog, preserving the panel's own history and scroll.
  const onSelect = (node) => {
    const fields = { ...closedDetail, c: node.c, s: node.s, a: node.a };
    const same = node.c === filters.c && node.s === filters.s && node.a === filters.a;
    if (same) return setFilters(fields);
    setFilters(fields, { push: true, state: { ...state, detailDepth: (state?.detailDepth ?? 0) + 1 } });
  };
  const onClose = () => {
    if (!state?.detailDepth) return setFilters(closedDetail);
    if (closing.current) return;
    const { period, from, to, compare } = filters;
    closing.current = { key, fields: { ...closedDetail, period, from, to, compare } };
    navigate(-state.detailDepth);
  };
  // Keep report changes made in the dialog. Its first entry may itself be a shared link.
  useEffect(() => {
    const pending = closing.current;
    if (!pending || pending.key === key) return;
    closing.current = null;
    if (Object.entries(pending.fields).some(([k, v]) => filters[k] !== v)) setFilters(pending.fields);
  }, [key, filters, setFilters]);
  const update = (fields) => setFilters(panelFields({ ...route, ...fields }));
  const changePage = (page, options = {}, changes = {}) => {
    const parent = { ...route };
    if (page === "history") options = { days: 7, ...options };
    setFilters({ ...closedDetail, ...changes, ...panelFields({ page, ...options }) }, {
      push: true,
      state: { parent: parent.page, scroll: window.scrollY },
    });
  };
  const back = () => {
    if (state?.parent && Object.hasOwn(PAGES, state.parent)) {
      navigate(-1);
      if (state.scroll && !window.matchMedia?.(compactLayout).matches) requestAnimationFrame(() => window.scrollTo(0, state.scroll));
    } else {
      setFilters({ ...closedDetail, ...panelFields({ page: "table" }) });
    }
  };
  return {
    route,
    onSelect,
    onClose,
    update,
    changePage,
    back,
    parent: PAGES[state?.parent] && state.parent !== "table" ? PAGES[state.parent] : "ตาราง",
  };
}
