import { dayIn } from "../../../../supabase/functions/_shared/dailySchedule.js";
import { coverageGaps, runsCovering } from "../../../../supabase/functions/_shared/adsBackfill.js";

const previous = (day) => day && new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
const earlier = (a, b) => a && b ? (a < b ? a : b) : null;
const latest = (a, b) => !a || b > a ? b : a;
const common = (values) => values.length && values.every(Boolean) ? [...values].sort()[0] : null;

// A backfill completed today only certifies its requested dates. A completed
// range counts even if an account legitimately had no spend on one of its days.
export function accountFreshness(connections, facts, { today, runs }) {
  const yesterday = previous(today);
  const byId = new Map(connections.map((c) => [c.id, { rows: 0, last: null, held: false, runs: [] }]));
  for (const f of facts) {
    const group = byId.get(f.connection_id);
    if (!group || !/^\d{4}-\d{2}-\d{2}$/.test(f.fact_date) || f.fact_date > today) continue;
    group.rows++;
    group.last = latest(group.last, f.fact_date);
    if (f.sync_issue && f.fact_date >= yesterday) group.held = true;
  }
  for (const run of runs ?? []) byId.get(run.connection_id)?.runs.push(run);
  const accounts = connections.map((c) => {
    const group = byId.get(c.id);
    const file = c.config?.source === "file";
    const lastAt = dayIn(c.last_success_at) ? c.last_success_at : null;
    let through = earlier(group.last, file ? yesterday : previous(dayIn(lastAt)));
    let blocked = group.held;
    if (!file && runs !== undefined) {
      const own = runsCovering(group.runs, c);
      through = null;
      for (const run of own) {
        if (run.status !== "success" || !["incremental", "backfill"].includes(run.mode)) continue;
        const end = earlier(run.range_to, previous(dayIn(run.finished_at)));
        if (end && end >= run.range_from) through = latest(through, end);
      }
      if (through && coverageGaps(own, through, through).length) blocked = true;
      if (!through || runs === null) blocked = true;
    }
    through = earlier(through, yesterday);
    const problem = ["expired", "error", "disconnected"].includes(c.status) || blocked || !through || through < yesterday;
    return { id: c.id, brandId: c.brand_id, provider: c.provider ?? "meta", name: c.account_name || c.external_account_id || c.id,
      lastAt, through, last: group.last, rows: group.rows, problem, blocked, file };
  });
  return {
    accountHealth: accounts,
    lastSuccessAt: common(accounts.map((a) => a.lastAt)),
    through: common(accounts.map((a) => a.through)),
    to: common(accounts.map((a) => a.last)),
    rows: accounts.reduce((n, a) => n + a.rows, 0),
    provisionalToday: accounts.some((a) => a.last === today),
  };
}

export function scopeFreshness(summary, inBrandScope, selectedBrand) {
  if (!summary?.accountHealth) return null;
  const accounts = summary.accountHealth.filter((a) => (!inBrandScope || inBrandScope({ brand_id: a.brandId })) &&
    (!selectedBrand || selectedBrand === "all" || selectedBrand === a.brandId));
  return { through: common(accounts.map((a) => a.through)), accounts };
}
