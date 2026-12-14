// Compare a read-only catalog report from stdin with the checked-out SQL.
// Only the disposable PGlite instance executes migrations.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { apply, migrations, root, withDatabase } from "./ads-schema-replay.mjs";

const billing = "20260928120000";
const sync = "20261214090000";
const control = "20261214100000";
const existing = [billing, "20261210090000", "20261210120000", "20261211090000", "20261211120000"];
const versions = migrations.map((file) => file.slice(0, 14));
const sql = readFileSync(new URL("./check-ads-migrations.sql", import.meta.url), "utf8");
export const inspectSchema = async (db) => (await db.query(sql)).rows[0];

export async function referenceSchemas() {
  const base = migrations.filter((file) => file.slice(0, 14) < sync).map((file) => root + file);
  return withDatabase(base, async (db) => {
    const before = await inspectSchema(db);
    for (const v of [sync, control]) await apply(db, root + migrations.find((file) => file.startsWith(v + "_")));
    return { before, after: await inspectSchema(db) };
  });
}

export function reviewMigrations(report, { before, after }) {
  const blocked = [], recordExisting = [], install = [];
  const ledger = new Set(report.versions ?? []);
  if (report.read_only !== "on") blocked.push("READ_ONLY_REQUIRED");
  if (versions.some((v) => v > control) || new Set(versions).size !== versions.length ||
      [...existing, sync, control].some((v) => !versions.includes(v))) blocked.push("UNREVIEWED_LOCAL_VERSION");
  if (![...ledger].every((v) => versions.includes(v)) || ledger.size !== report.versions?.length) blocked.push("UNKNOWN_HISTORY");
  for (const v of versions) {
    if (v < sync && !existing.includes(v) && !ledger.has(v)) blocked.push("MISSING_BASELINE_" + v);
  }

  // Old installations can have exactly one known privilege difference.
  // The billing bootstrap revokes it. Never mark that step applied prematurely.
  if (report.anonymous_billing == null || (report.anonymous_billing && ledger.has(billing))) blocked.push("BILLING_PERMISSION");
  if (report.settings_sequence !== true) blocked.push("SETTINGS_SEQUENCE");
  const objects = report.objects ?? {};
  for (const [name, signature] of Object.entries(after.objects)) {
    if (name === "ads_replace_daily_facts" || name === "mkt_save_ads_control") continue;
    if (objects[name] !== signature) blocked.push(name);
  }
  for (const v of existing) {
    if (!ledger.has(v)) (v === billing && report.anonymous_billing ? install : recordExisting).push(v);
  }
  for (const [v, name] of [[sync, "ads_replace_daily_facts"], [control, "mkt_save_ads_control"]]) {
    if (objects[name] === after.objects[name] && after.objects[name]) {
      if (!ledger.has(v)) recordExisting.push(v);
    } else if (!ledger.has(v) && objects[name] === before.objects[name]) {
      install.push(v);
    } else blocked.push(name);
  }
  // No partial plan if any table, routine, grant or migration history differs.
  if (blocked.length) return { status: "blocked", blocked, recordExisting: [], install: [] };
  return { status: recordExisting.length || install.length ? "pending" : "aligned", recordExisting, install };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const output = readFileSync(0, "utf8");
    const result = JSON.parse(output.slice(output.indexOf("{")));
    if (result.rows?.length !== 1) throw new Error("Missing report");
    const plan = reviewMigrations(result.rows[0], await referenceSchemas());
    console.log(JSON.stringify(plan, null, 2));
    if (plan.status === "blocked") process.exitCode = 1;
  } catch {
    console.error("อ่านผลตรวจไม่ได้ ให้ใช้ผล JSON จาก check-ads-migrations.sql และตรวจฐานจำลองในเครื่อง");
    process.exitCode = 1;
  }
}
