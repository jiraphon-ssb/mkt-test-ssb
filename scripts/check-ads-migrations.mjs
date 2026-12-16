// Compare a read-only catalog report from stdin with the checked-out SQL.
// Only the disposable PGlite instance executes migrations.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { apply, migrations, root, withDatabase } from "./ads-schema-replay.mjs";

const billing = "20260928120000";
const sync = "20261214090000";
const control = "20261214100000";
const segments = "20261215090000";
const upgrades = [
  [sync, ["ads_replace_daily_facts"]],
  [control, ["mkt_save_ads_control"]],
  [segments, ["ad_sales_goals", "business_daily_facts"]],
  ["20261216090000", ["history_originals", "mkt_repair_ad_day"]],
  ["20261216091000", ["team_checks", "team_rules", "campaign_actions", "mkt_optimize_board"]],
  ["20261216092000", ["campaign_outcomes", "outcome_limits", "mkt_campaign_outcomes"]],
  ["20261216100000", ["page_links", "page_targets", "page_scans", "page_posts", "post_sales", "story_candidates",
    "ads_link_page", "ads_page_targets", "ads_page_snapshot", "mkt_post_sale", "mkt_optimize_evidence", "ad_creatives_by_story"]],
];
const existing = [billing, "20261210090000", "20261210120000", "20261211090000", "20261211120000"];
const versions = migrations.map((file) => file.slice(0, 14));
const sql = readFileSync(new URL("./check-ads-migrations.sql", import.meta.url), "utf8");
export const inspectSchema = async (db) => (await db.query(sql)).rows[0];

export async function referenceSchemas() {
  const base = migrations.filter((file) => file.slice(0, 14) < sync).map((file) => root + file);
  return withDatabase(base, async (db) => {
    const before = await inspectSchema(db);
    for (const [v] of upgrades) await apply(db, root + migrations.find((file) => file.startsWith(v + "_")));
    return { before, after: await inspectSchema(db) };
  });
}

export function reviewMigrations(report, { before, after }) {
  const blocked = [], recordExisting = [], install = [];
  const ledger = new Set(report.versions ?? []);
  if (report.read_only !== "on") blocked.push("READ_ONLY_REQUIRED");
  const reviewed = upgrades.map(([v]) => v);
  if (versions.some((v) => v >= sync && !reviewed.includes(v)) || new Set(versions).size !== versions.length ||
      [...existing, ...reviewed].some((v) => !versions.includes(v))) blocked.push("UNREVIEWED_LOCAL_VERSION");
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
    if (upgrades.some(([, names]) => names.includes(name))) continue;
    if (objects[name] !== signature) blocked.push(name);
  }
  for (const v of existing) {
    if (!ledger.has(v)) (v === billing && report.anonymous_billing ? install : recordExisting).push(v);
  }
  for (const [v, names] of upgrades) {
    if (names.every((name) => objects[name] === after.objects[name] && after.objects[name])) {
      if (!ledger.has(v)) recordExisting.push(v);
    } else if (!ledger.has(v) && names.every((name) => objects[name] === before.objects[name])) {
      install.push(v);
    } else blocked.push(...names);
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
