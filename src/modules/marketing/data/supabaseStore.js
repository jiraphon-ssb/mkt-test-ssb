import { supabase, isSupabaseConfigured } from "../../../foundation/data/supabaseClient.js";
import { buildSeed, DATA_VERSION } from "./seed.js";

const lists = ["profiles", "brands", "cards", "channels", "status_history", "review_actions", "attachments",
  "card_notes", "reference_links", "size_presets", "shot_types", "scheduler_tools", "video_lengths"];
const localLists = ["ad_budgets", "campaign_budgets", "sales_targets"];
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const complete = (data) => object(data?.settings) && lists.every((key) => Array.isArray(data[key]));
const remote = () => isSupabaseConfigured || (import.meta.env.MODE !== "demo" &&
  (import.meta.env.VITE_AUTH_MODE === "supabase" || import.meta.env.PROD));

// Empty tables are legitimate server data. Never synthesize records in a real session.
function withDefaults(data = {}) {
  const out = { ...data, version: DATA_VERSION, settings: object(data.settings) ? data.settings : {} };
  for (const key of [...lists, ...localLists]) if (!Array.isArray(out[key])) out[key] = [];
  return out;
}

export class SupabaseStore {
  cache = null;
  ready = false;
  fullSnapshot = false;
  generation = 0;
  owner = null;
  booting = null;
  pending = [];
  writes = Promise.resolve();

  clear() {
    this.generation++;
    this.owner = this.cache = this.booting = null;
    this.ready = this.fullSnapshot = false;
    clearTimeout(this.timer);
    this.pending.splice(0).forEach(({ resolve }) => resolve(false));
  }

  async boot(owner = null) {
    if (!isSupabaseConfigured || !supabase) throw new Error("SUPABASE_NOT_CONFIGURED");
    if (this.booting && this.owner === owner) return this.booting;
    this.clear();
    this.owner = owner;
    const generation = this.generation;
    this.booting = (async () => {
      const { data, error } = await supabase.rpc("mkt_load_state");
      if (error) throw error;
      if (generation !== this.generation) return null;
      if (!object(data) || !Array.isArray(data.cards)) throw new Error("MARKETING_LOAD_INVALID");
      this.cache = withDefaults(data);
      this.fullSnapshot = complete(data);
      this.ready = true;
      return this.cache;
    })();
    try { return await this.booting; }
    finally { if (generation === this.generation) this.booting = null; }
  }

  load() {
    return this.cache ??= remote() ? withDefaults() : buildSeed();
  }

  readOnly() {
    return remote() && !this.ready;
  }

  async saveAdsControl(control) {
    if (this.readOnly()) throw new Error("MARKETING_NOT_READY");
    if (!object(control)) throw new Error("ADS_CONTROL_INVALID");
    const generation = this.generation;
    let saved = control;
    if (remote()) {
      const expected = this.load().settings.ads_control ?? {};
      const { data, error } = await supabase.rpc("mkt_save_ads_control", { p_control: control, p_expected: expected });
      if (error) throw error;
      if (generation !== this.generation || !object(data)) throw new Error("ADS_CONTROL_NOT_CONFIRMED");
      saved = data;
    }
    const current = this.load();
    this.cache = { ...current, settings: { ...current.settings, ads_control: saved } };
    return saved;
  }

  save(data) {
    if (this.readOnly() || (remote() && (!this.fullSnapshot || !complete(data)))) return Promise.resolve(false);
    this.cache = data;
    if (!remote()) return Promise.resolve(true);
    clearTimeout(this.timer);
    const generation = this.generation;
    const result = new Promise((resolve, reject) => this.pending.push({ resolve, reject }));
    this.timer = setTimeout(() => {
      const group = this.pending.splice(0);
      const write = this.writes.then(() => generation === this.generation ? this.flush(data) : false);
      this.writes = write.then(
        (ok) => group.forEach(({ resolve }) => resolve(ok)),
        (error) => group.forEach(({ reject }) => reject(error)),
      );
    }, 400);
    return result;
  }

  async flush(data) {
    if (!remote() || this.readOnly() || !this.fullSnapshot || !complete(data)) return false;
    // A pending board save may predate a newer ads edit.
    const { ads_control: _ads, ...settings } = data.settings;
    const { error } = await supabase.rpc("mkt_save_state", { payload: { ...data, settings } });
    if (error) throw error;
    return true;
  }

  reset() {
    if (remote()) return this.load();
    this.cache = buildSeed();
    return this.cache;
  }

  export() { return JSON.stringify(this.load(), null, 2); }

  async import(json) {
    if (this.readOnly()) return null;
    const data = JSON.parse(json);
    if (!complete(data) || (remote() && !this.fullSnapshot)) throw new Error("MARKETING_IMPORT_INVALID");
    const next = withDefaults(data);
    if (remote()) next.settings = { ...next.settings, ads_control: this.load().settings.ads_control };
    if (!await this.save(next)) throw new Error("MARKETING_NOT_READY");
    return next;
  }
}
export const store = new SupabaseStore();
export const storeReadOnly = () => store.readOnly();

export async function bootstrapSupabase() {
  if (!isSupabaseConfigured) return false;
  await store.boot();
  return true;
}
