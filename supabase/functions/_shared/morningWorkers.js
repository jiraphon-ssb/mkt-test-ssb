import { DAILY_TICK_OFFSETS, DAILY_RUN_LABEL, dayIn } from "./dailySchedule.js";
import { CHUNK_DAYS } from "./adsBackfill.js";
import { ATTRIBUTION_WINDOW_DAYS } from "./openaiAdsReports.js";

export const JOB_TIMEOUT_MS = 110_000;
// The previous 235 s dispatch cutoff plus 110 s for in-flight calls is still
// the absolute limit. Only the last, time-boxed Creative phase can start late.
export function morningDeadlines(startedAt) {
  const finishBy = startedAt + 345_000;
  return { accounts: finishBy - JOB_TIMEOUT_MS, creatives: finishBy - 60_000, finishBy };
}

export function creativeRequest(finishBy, now) {
  const timeout = Math.min(JOB_TIMEOUT_MS, finishBy - now);
  if (timeout < 60_000) return null;
  // Leave the child time to persist its result and return to the caller.
  return { timeout, fetchUntil: now + timeout - 5_000 };
}

// Spread normal work across five ticks. Leave the last tick for stragglers.
// One request per connection per tick. ChatGPT refreshes four date chunks.
export function morningCapacity(connections) {
  const active = connections.filter((c) => c.authorization_id && !["disabled", "expired"].includes(c.status) && c.config?.source !== "file");
  const ticks = Math.max(1, DAILY_TICK_OFFSETS.length - 1);
  const chunks = Math.ceil((ATTRIBUTION_WINDOW_DAYS + 1) / CHUNK_DAYS);
  const work = active.reduce((total, c) => total + (c.provider === "openai" ? chunks : 1), 0);
  const meta = active.filter((c) => c.provider === "meta").length;
  return {
    sync: Math.min(80, Math.max(4, Math.ceil(work / ticks))),
    reconcile: Math.min(20, Math.max(4, Math.ceil(meta / ticks))),
    creatives: Math.min(20, Math.max(1, Math.ceil(meta / ticks))),
  };
}

export function finalTick(now) {
  const start = Date.parse(dayIn(now) + "T" + DAILY_RUN_LABEL + ":00+07:00");
  return Date.parse(now) >= start + DAILY_TICK_OFFSETS.at(-1) * 60000;
}

// Responses stay in plan order. A rate limit pauses the affected
// authorization only. Unstarted items remain eligible for the next tick.
const pause = new Set(["META_TOKEN_INVALID", "TOKEN_EXPIRED", "AUTHORIZATION_NOT_READY", "META_RATE_LIMIT",
  "QUOTA_EXCEEDED", "CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION", "OPENAI_RATE_LIMIT", "GOOGLE_RATE_LIMIT", "429"]);
/**
 * @template T, R
 * @param {T[]} items
 * @param {(item: T) => Promise<R>} work
 * @param {{concurrency?:number, until?:number, clock?:()=>number}} [options]
 */
export async function runPool(items, work, { concurrency = 5, until = Infinity, clock = Date.now } = {}) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length && clock() < until) {
      const i = next++;
      results[i] = await work(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(items.length, concurrency) }, worker));
  return results;
}

export function accountDispatcher(connections, until, concurrency = 5) {
  const auth = new Map(connections.map((c) => [c.id, c.authorization_id ?? c.id]));
  const paused = new Set();
  const stopped = new Set();
  const allowed = (id) => !stopped.has(id) && !paused.has(auth.get(id) ?? id);
  return async (items, limit, execute, startBefore = until) => {
    const ready = items.filter((item) => allowed(item.connectionId)).slice(0, limit);
    const results = await runPool(ready, async (item) => {
      if (!allowed(item.connectionId)) return null;
      const result = await execute(item);
      if (result.code === "CONNECTION_NOT_READY") stopped.add(item.connectionId);
      if (pause.has(result.code)) paused.add(auth.get(item.connectionId) ?? item.connectionId);
      return { ...item, ...result };
    }, { concurrency, until: startBefore });
    const done = results.filter(Boolean);
    return { done, deferred: items.length - done.length };
  };
}

// Even a successful scan with no ads counts. Otherwise the same empty
// accounts can occupy all slots on every tick.
export function creativeHistory(ticks, refreshedAt, now) {
  const out = { ...refreshedAt };
  for (const tick of ticks ?? []) {
    if (dayIn(tick.started_at) !== dayIn(now)) continue;
    const jobs = tick.detail?.creatives;
    for (const job of Array.isArray(jobs) ? jobs : []) {
      if (job.connectionId && job.ok) out[job.connectionId] = tick.started_at;
    }
  }
  return out;
}
