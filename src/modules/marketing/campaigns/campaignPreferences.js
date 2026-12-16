import { useState } from "react";
import { DEFAULT_RULES, validRules } from "./campaignInsights.js";
import { columnKeys } from "./campaignColumns.js";

export const PAGES = {
  table: "แคมเปญ",
  optimize: "Optimize แอด",
  breakdown: "ที่มาของผลต่าง",
  compare: "เปรียบเทียบ",
  history: "ประวัติการเปลี่ยนแปลง",
};
export const DEFAULT_TABLE = { sort: "spend", dir: "desc", picks: [], deltas: false };
const object = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string" ? value : "";
const ids = (value) => Array.isArray(value) ? [...new Set(value.filter((x) => typeof x === "string" && x))].slice(0, 4) : [];
export function comparisonSelection(value) {
  const selected = ids(value.ids);
  // Only an existing non-base column can be the second column on a phone.
  return selected.includes(value.peer, 1) ? { ids: selected, peer: value.peer } : { ids: selected };
}
// An absent target means browse history. A broken target must never open the newest event.
export function observationFields(o) {
  if (o === undefined) return {};
  if (!object(o) || ![o.account, o.campaign, o.at].every((v) => text(v).trim()) || !Number.isFinite(Date.parse(o.at))) {
    return { observation: null };
  }
  return { observation: { account: o.account, campaign: o.campaign, at: o.at } };
}
const defaultBook = () => ({ columns: {}, deltas: {}, saved: [], rules: DEFAULT_RULES, seen: {} });
export function cleanView(value) {
  if (value?.route?.page === "review") value = { ...value, route: { ...value.route, page: "optimize", bucket: "rules" } };
  if (!object(value) || !object(value.route) || !Object.hasOwn(PAGES, value.route.page) || !object(value.filters)) return null;
  const r = value.route, f = value.filters;
  const route = {
    page: r.page,
    days: [1, 3, 7, 14].includes(r.days) ? r.days : 7,
    ...comparisonSelection(r),
    ...observationFields(r.observation),
    only: !!r.only,
    analysis: !!r.analysis,
    scoped: !!r.scoped,
    expanded: !!r.expanded,
    detail: !!r.detail,
    budget: !!r.budget,
    done: !!r.done,
  };
  for (const k of ["item", "mode", "metric", "level", "event", "query", "field", "kind", "reason", "bucket", "stage", "sort"]) {
    if (typeof r[k] === "string") route[k] = r[k];
  }
  const filters = Object.fromEntries(
    ["period", "compare", "from", "to", "brand", "channel", "q", "status", "tab", "fc", "fs", "columns", "optRange"].map((k) => [k, text(f[k])]),
  );
  const table = {
    sort: text(value.table?.sort) || "spend",
    dir: value.table?.dir === "asc" ? "asc" : "desc",
    picks: ids(value.table?.picks),
    deltas: value.table?.deltas !== false,
  };
  return {
    route,
    filters,
    table,
    keys: Array.isArray(value.keys) ? value.keys.filter((k) => typeof k === "string") : null,
    rules: validRules(value.rules) ? value.rules : DEFAULT_RULES,
  };
}
export function readBook(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (!object(data)) return defaultBook();
    const book = defaultBook();
    if (validRules(data.rules)) book.rules = data.rules;
    if (object(data.columns)) {
      for (const [slot, list] of Object.entries(data.columns)) {
        if (Array.isArray(list) && slot.includes("|")) book.columns[slot] = list.filter((x) => typeof x === "string");
      }
    }
    if (object(data.deltas)) {
      for (const [slot, show] of Object.entries(data.deltas)) {
        if (typeof show === "boolean" && slot.includes("|")) book.deltas[slot] = show;
      }
    }
    if (object(data.seen)) {
      for (const [period, map] of Object.entries(data.seen)) {
        if (object(map) && /^\d{4}-\d\d-\d\d:/.test(period)) {
          book.seen[period] = Object.fromEntries(Object.entries(map).filter(([, v]) => Array.isArray(v)));
        }
      }
    }
    if (Array.isArray(data.saved)) {
      for (const item of data.saved) {
        const view = cleanView(item?.view);
        if (view && text(item.name).trim() && text(item.id) && !book.saved.some((row) => row.id === item.id)) {
          book.saved.push({ id: item.id, name: item.name, pinned: !!item.pinned, view });
        }
      }
    }
    return book;
  } catch {
    return defaultBook();
  }
}
export function useBook(key) {
  const [book, set] = useState(() => readBook(key));
  const [failed, fail] = useState(false);
  function patch(fields) {
    const next = { ...book, ...fields };
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      fail(false);
    } catch {
      fail(true);
    }
  }
  return { book, patch, failed };
}
export const slotFor = (channel, kind) => channel + "|" + kind;
export function viewColumns(book, channel, kind, preset) {
  return columnKeys(channel, kind, book.columns[slotFor(channel, kind)], preset);
}
