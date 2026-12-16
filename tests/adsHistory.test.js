import { expect, it } from "vitest";
import { confirmMetaEvents } from "../supabase/functions/_shared/adsHistory.js";

const event = "messaging_conversation_started_7d";
const originals = [1,2].map(i => ({ level:"ad", fact_date:"2026-12-06", campaign_id:"c",ad_group_id:"g",
  ad_id:String(i), leads:i, spend:100, attribution_window:"platform_default" }));
const fresh = originals.map(x=>({...x,lead_event:event,spend:x.ad_id==="1"?99.99:100.05})).reverse();
it("accepts verified result counts despite spend drift without changing any original amounts", () => {
  expect(confirmMetaEvents(originals,fresh,event)).toEqual({state:"events_match",changed:0,diff:4,largest:5});
  expect(originals.map(x=>x.spend)).toEqual([100,100]);
});
it("rejects mismatched ads, attribution, deposits from files, and missing events even for equal totals", () => {
  for (const patch of [{lead_event:"other"},{attribution_window:"7d"},{fact_date:"2026-12-07"},{ad_group_id:"other"},
    {campaign_id:"other"},{ad_id:"1"},{leads:null},{spend:null}]) {
    expect(confirmMetaEvents(originals,[{...fresh[0],...patch},fresh[1]],event).state).not.toBe("events_match");
  }
  expect(confirmMetaEvents([{...originals[0],import_batch_id:"file"},originals[1]],fresh,event).state).toBe("keys_changed");
  expect(confirmMetaEvents(originals,[fresh[0]],event).state).toBe("keys_changed");
  expect(confirmMetaEvents(originals,[{...fresh[0],leads:1},{...fresh[1],leads:2}],event).state).toBe("events_changed");
});
