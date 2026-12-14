// Reproducible CPU-only benchmark. No browser, network, credentials or external data.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { createHash } from "node:crypto";
import { buildOptimizeModel } from "../src/modules/marketing/optimize/optimizePageModel.js";
import { analyze, windowOf, addDays } from "../src/modules/marketing/optimize/optimizeAnalysis.js";
import { buildCampaignInventory } from "../src/modules/marketing/campaigns/campaignExplorer.js";

const today = "2026-12-14";
const observed_at = today + "T07:30:00+07:00";
function fixture(count) {
  const brands = Array.from({length: Math.min(20, count)}, (_, i) => ({id: "b" + i, name: "Brand " + i, active: true}));
  const cards = [], connections = [], snapshots = [];
  for (let i = 0; i < count; i++) {
    const connection_id = "c" + i, account_id = "act_" + i, brand_id = brands[i % brands.length].id;
    connections.push({ id: connection_id, brand_id, provider: "meta", status: "connected", external_account_id: account_id, last_success_at: observed_at });
    for (let j = 0; j < 4; j++) {
      const campaign_id = String(100000 + i * 4 + j), campaign = "Campaign " + campaign_id;
      snapshots.push({connection_id, campaign_id, campaign_name: campaign, observed_at, daily_budget: 500, budget_level: "campaign", status: "ACTIVE"});
      for (let d = 1; d <= 28; d++) {
        const fact_date = addDays(today, -d);
        for (let ad = 0; ad < 2; ad++) {
          const external_ad_id = campaign_id + ad;
          cards.push({id: external_ad_id + "_" + d, track: "project", ad_platform: "Meta Ads", source: "meta", brand_id, account_id, connection_id,
            fact_date, campaign, campaign_id, external_ad_id, ad_id: external_ad_id, adset_id: "set" + campaign_id, result_event: "lead",
            brief: {publish_at: null, channels: ["Meta Ads"]}, title: "Ad " + external_ad_id,
            metrics: {measured_at: fact_date + "T05:00:00.000Z", spend: 100 + j, leads: (j + ad + d) % 6, clicks: 20, impressions: 2000, reach: 1300, revenue: null}});
        }
      }
    }
  }
  return { cards, connections, brands, snapshots };
}

function run(n) {
  const f = fixture(n);
  const ads = { source: "meta_pilot", cards: f.cards, metaBudgets: f.snapshots, salesGoals: [], pilot: { status: "ready", summary: {lastSuccessAt: observed_at} } };
  const t0 = performance.now();
  const budget = buildOptimizeModel({ data: {brands: f.brands}, ads, todayLocal: today });
  const t1 = performance.now();
  const inventory = buildCampaignInventory(f.cards, f);
  const t2 = performance.now();
  const queue = analyze({...f, w: windowOf(today, 14)});
  const t3 = performance.now();
  for (const rows of [budget.rows, inventory.roots, queue.rows]) assert.equal(rows.length, n * 4);
  const checksum = createHash("sha256").update(JSON.stringify([budget.rows.map(r => [r.key, r.spend, r.leads, r.decision.action]),
    queue.rows.map(r => [r.account, r.id, r.now?.spend, r.group])])).digest("hex").slice(0, 12);
  return { accounts: n, facts: f.cards.length, campaigns: budget.rows.length, budgetMs: Math.round(t1 - t0),
    inventoryMs: Math.round(t2 - t1), analysisMs: Math.round(t3 - t2), checksum };
}

const sizes = process.argv.slice(2).map(Number);
for (const n of sizes.length ? sizes : [4, 20, 50, 100]) {
  assert.ok(Number.isInteger(n) && n > 0 && n <= 100);
  console.log(JSON.stringify(run(n)));
}
