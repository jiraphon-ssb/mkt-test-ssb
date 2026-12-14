// Verify the seven permitted columns only. Equal prices are not unique sales IDs.
import { FACT_COLUMNS } from "./salesBridge.js";
import { factWindows, SALES_SOURCE_BRANDS } from "./salesFacts.js";

const amounts = ["book", "pay", "won", "canc"];
const counted = ["inq", "lead", "book", "won", "canc"];
const keyOf = (row) => row.brand + "|" + row.day;
const numeric = (value) => (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
  Number.isFinite(Number(value));
// Only fixed validation labels may leave the worker, never a CRM value or row.
const reject = (code, reason) => { throw Object.assign(new Error(code), { code, reason }); };

export function requireRowCount(rows, count) {
  if (count == null) reject("SALES_PARTIAL_RESULT", "COUNT_UNAVAILABLE");
  if (count !== rows.length) reject("SALES_PARTIAL_RESULT", "COUNT_MISMATCH");
}

export function exactCount(header) {
  const count = /^(?:\d+-\d+|\*)\/(\d+)$/.exec(header ?? "");
  return count ? Number(count[1]) : null;
}

function validate(rows, keys) {
  for (const row of rows) {
    if (!row || Object.keys(row).some((key) => !FACT_COLUMNS.includes(key))) reject("SALES_COLUMN_LEAK");
    if (!keys.has(keyOf(row)) || ![...counted, "pay", "lost", "nosale"].includes(row.kind)) reject("SALES_RESPONSE_INVALID");
    if (counted.includes(row.kind) && (!numeric(row.n) || !Number.isInteger(+row.n) || +row.n < 0))
      reject("SALES_PARTIAL_RESULT", "INVALID_N_" + row.kind.toUpperCase());
    if (amounts.includes(row.kind) && !numeric(row.amount))
      reject("SALES_PARTIAL_RESULT", "INVALID_AMOUNT_" + row.kind.toUpperCase());
    // The CRM can return signed book and pay events. Both still have to match
    // the independent money read, including sign, customer segment and count.
    if (["won", "canc"].includes(row.kind) && +row.amount < 0)
      reject("SALES_PARTIAL_RESULT", "NEGATIVE_AMOUNT_" + row.kind.toUpperCase());
  }
}

// Compare multisets, not a Set of prices. Two equal orders confirmed by the
// filtered source query are both valid. A duplicate from only one response is not.
const signature = (row) => JSON.stringify(FACT_COLUMNS.map((name) => row[name] ?? null));
export function salesControl(rows, range) {
  const keys = new Set(factWindows(range.from, range.to, 1)
    .flatMap(({ from }) => SALES_SOURCE_BRANDS.map((brand) => brand + "|" + from)));
  validate(rows, keys);
  const empty = new Set(keys);
  for (const row of rows) empty.delete(keyOf(row));
  // One bounded control read per window covers monetary events and any
  // brand/day absent from the main stream. Filter values come from our calendar.
  const filters = ["kind.in.(" + amounts.join(",") + ")"];
  for (const key of empty) {
    const [brand, day] = key.split("|");
    filters.push("and(brand.eq." + brand + ",day.eq." + day + ")");
  }
  return {
    filter: "(" + filters.join(",") + ")",
    confirm(control, total) {
      requireRowCount(control, total);
      validate(control, keys);
      const expected = rows.filter((r) => amounts.includes(r.kind)).map(signature).sort();
      if (control.length !== expected.length) reject("SALES_PARTIAL_RESULT", "CONTROL_SIZE");
      if (control.map(signature).sort().some((item, i) => item !== expected[i]))
        reject("SALES_PARTIAL_RESULT", "CONTROL_VALUES");
      return empty;
    },
  };
}
