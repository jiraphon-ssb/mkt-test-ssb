// Verify the seven permitted columns only. Equal prices are not unique sales IDs.
import { FACT_COLUMNS } from "./salesBridge.js";
import { factWindows, SALES_SOURCE_BRANDS } from "./salesFacts.js";

const amounts = ["book", "pay", "won", "canc"];
const counted = ["inq", "lead", "book", "won", "canc"];
const keyOf = (row) => row.brand + "|" + row.day;
const numeric = (value) => (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
  Number.isFinite(Number(value));
const reject = (code = "SALES_PARTIAL_RESULT") => { throw Object.assign(new Error(code), { code }); };

export function exactCount(header) {
  const count = /^(?:\d+-\d+|\*)\/(\d+)$/.exec(header ?? "");
  return count ? Number(count[1]) : null;
}

function validate(rows, keys) {
  for (const row of rows) {
    if (!row || Object.keys(row).some((key) => !FACT_COLUMNS.includes(key))) reject("SALES_COLUMN_LEAK");
    if (!keys.has(keyOf(row)) || ![...counted, "pay", "lost", "nosale"].includes(row.kind)) reject("SALES_RESPONSE_INVALID");
    if (counted.includes(row.kind) && (!numeric(row.n) || !Number.isInteger(+row.n) || +row.n < 0)) reject();
    if (amounts.includes(row.kind) && (!numeric(row.amount) || (row.kind !== "pay" && +row.amount < 0))) reject();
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
      validate(control, keys);
      const expected = rows.filter((r) => amounts.includes(r.kind)).map(signature).sort();
      if (total !== control.length || control.length !== expected.length ||
        control.map(signature).sort().some((item, i) => item !== expected[i])) reject();
      return empty;
    },
  };
}
