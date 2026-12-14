// Only a newer write of this account/day clears a rejected refresh. A subsequent
// sync of a different period must not make a preserved measurement look fresh.
export function markRejectedFacts(facts, rejected) {
  if (!facts.length || rejected?.length === 0) return facts;
  if (!rejected) return facts.map((row) => row.level === "ad"
    ? { ...row, sync_issue: "ตรวจสอบประวัติการซิงก์ช่วงนี้ไม่ได้" } : row);
  const byAccount = new Map(), byDay = new Map();
  for (const run of rejected) {
    if (!byAccount.has(run.connection_id)) byAccount.set(run.connection_id, []);
    byAccount.get(run.connection_id).push(run);
  }
  return facts.map((row) => {
    const runs = byAccount.get(row.connection_id);
    if (!runs) return row;
    const key = row.connection_id + "|" + row.fact_date;
    if (!byDay.has(key)) {
      let latest = null;
      for (const run of runs) {
        if (run.range_from <= row.fact_date && row.fact_date <= run.range_to) {
          if (!latest || Date.parse(run.started_at) > Date.parse(latest.started_at)) latest = run;
        }
      }
      byDay.set(key, latest);
    }
    const attempt = byDay.get(key);
    if (!attempt || Date.parse(row.source_updated_at) > Date.parse(attempt.started_at)) return row;
    // The whole batch rolled back. The first retained date may not be the missing one.
    const range = attempt.range_from === attempt.range_to ? "วันที่ " + row.fact_date
      : "ช่วง " + attempt.range_from + " ถึง " + attempt.range_to;
    return { ...row, sync_issue: "ซิงก์ไม่ครบ" + range + " · แสดงยอดเดิม" };
  });
}

// ads_replace_daily_facts sets both timestamps to now() in one transaction.
// Preserve the full timestamp including microseconds. A newer run for the same
// date is not proof that it wrote the facts in this particular response.
export async function attachFactEvents(facts, readRuns) {
  const stamps = new Set();
  for (const row of facts) {
    if (row.level === "ad" && row.source_updated_at) stamps.add(row.source_updated_at);
  }
  if (!stamps.size) return facts;
  const times = [...stamps];
  const chunks = [];
  // Keep the encoded PostgREST IN filter small even on a 200-day report.
  for (let i = 0; i < times.length; i += 60) chunks.push(times.slice(i, i + 60));
  const batches = await Promise.allSettled(chunks.map(async (chunk) => readRuns(chunk)));
  const index = new Map();
  for (const batch of batches) {
    if (batch.status !== "fulfilled") continue;
    for (const run of batch.value) {
      const key = run.connection_id + "|" + run.finished_at;
      index.set(key, index.has(key) ? null : run);
    }
  }
  return facts.map((row) => {
    if (row.level !== "ad" || !row.source_updated_at) return row;
    const run = index.get(row.connection_id + "|" + row.source_updated_at);
    const matches = run && run.range_from <= row.fact_date && row.fact_date <= run.range_to;
    return { ...row, lead_event: matches ? run.lead_event : null };
  });
}
