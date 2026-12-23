import { useEffect, useMemo, useState } from "react";
import { apiClient } from "../../../foundation/data/apiClient.js";

// One queue per signed-in library. Group simultaneous requests (card, comparison, viewer)
// by connection and bound both the batch size and concurrent requests.
const cooldown = new Set(["META_RATE_LIMIT", "META_TOKEN_INVALID", "META_PERMISSION", "AUTHORIZATION_NOT_READY", "CONNECTION_NOT_READY", "TEAM_LEAD_REQUIRED"]);
export function mediaQueue(load, publish) {
  const pending = new Map(), busy = new Set(), paused = new Map(), inflight = new Set();
  let timer, closed = false;
  function schedule() {
    clearTimeout(timer);
    if (!closed && pending.size) timer = setTimeout(drain, 80);
  }
  async function drain() {
    if (closed || busy.size >= 2) return;
    const first = [...pending.values()].find(item => !busy.has(item.connectionId));
    if (!first) return;
    const { connectionId } = first;
    const batch = [...pending.values()].filter(item => item.connectionId === connectionId).slice(0, 8);
    for (const item of batch) pending.delete(item.id);
    busy.add(connectionId);
    schedule();
    let items = [], error = null;
    try {
      const hold = paused.get(connectionId);
      if (hold?.until > Date.now()) error = hold.error;
      else {
        const response = await load(connectionId, batch.map(({ adId, creativeId }) => ({ adId, creativeId })));
        items = Array.isArray(response?.items) ? response.items : [];
      }
    } catch (e) {
      error = e?.code || "UNAVAILABLE";
      if (cooldown.has(error)) paused.set(connectionId, { error, until: Date.now() + 60000 });
    } finally {
      busy.delete(connectionId);
      for (const { id, adId } of batch) {
        inflight.delete(id);
        if (closed) continue;
        const result = items.find(item => item?.adId === adId && Array.isArray(item.media) && item.media.length);
        publish(id, result ? { result, at: Date.now() } : { error: error || "UNAVAILABLE" });
      }
      schedule();
    }
  }
  return {
    request(target) {
      if (closed || inflight.has(target.id)) return;
      pending.set(target.id, target);
      inflight.add(target.id);
      publish(target.id, { loading: true });
      schedule();
    },
    close() { closed = true; clearTimeout(timer); pending.clear(); },
  };
}

export function useCreativeRecovery(rows, enabled) {
  const [states, setStates] = useState(new Map());
  const [queue, setQueue] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    const loader = mediaQueue((connection, ads) => apiClient.ads.recoverCreativeMedia(connection, ads),
      (id, state) => setStates(previous => new Map(previous).set(id, state)));
    setQueue(loader);
    return () => loader.close();
  }, [enabled]);
  return useMemo(() => !enabled || !queue ? rows : rows.map(row => {
    const asset = row.asset;
    const source = asset ?? row.mediaLookup;
    if (row.platform !== "Meta Ads" || !source?.connectionId || !source.adId || asset?.mediaPending) return row;
    const { connectionId, adId, creativeId } = source;
    const id = JSON.stringify([connectionId, adId, creativeId, asset?.statusAt]);
    const state = states.get(id);
    const recovery = { ...state, request: () => queue.request({ id, connectionId, adId, creativeId }) };
    const item = state?.result;
    return { ...row, recovery, asset: item
      ? { ...source, provider: "meta", media: item.media, format: item.format, mediaPending: false }
      : asset };
  }), [rows, enabled, states, queue]);
}
