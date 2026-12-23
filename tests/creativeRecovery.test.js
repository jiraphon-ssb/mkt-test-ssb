import { afterEach, expect, it, vi } from "vitest";
import { recoveryTargets, recoverMetaMedia } from "../supabase/functions/_shared/creativeRecovery.js";
import { mediaQueue } from "../src/modules/marketing/creatives/useCreativeRecovery.js";

vi.mock("../src/foundation/data/apiClient.js", () => ({ apiClient: {} }));
afterEach(() => vi.useRealTimers());

const opts = fetch => ({ accountId: "act_123", version: "v26.0", scopes: [], token: "fixture", deadline: Date.now()+10000, fetch });
const row = (id, extra = {}) => ({ external_ad_id: id, external_creative_id: "200", media_assets: [], ...extra });
const ad = (id, patch = {}) => ({ id, account_id:"123", creative: { id:"200", image_url:"https://s.fbcdn.net/test.jpg" }, ...patch });
const reply = data => Response.json(data);

it("รับเฉพาะรหัสตัวเลขไม่ซ้ำ ไม่เกิน 8 ชิ้น ไม่เชื่อ URL หรือ story จาก client", () => {
  expect(recoveryTargets([{ adId: "11", storyId:"9_9", url:"https://example.test" }])).toEqual([{ adId:"11", creativeId:null }]);
  for (const value of [null, [], [{ adId:"1", creativeId:"?" }], [{ adId:"/me" }], [{ adId:"1" }, { adId:"1" }],
    Array.from({ length:9 }, (_,i) => ({ adId:String(i) }))]) expect(() => recoveryTargets(value)).toThrow("AD_ID_INVALID");
});

it("ไม่คืนภาพข้ามบัญชี ข้ามโพสต์ หรือข้าม creative แม้ ad id เดิม และตัด URL ภายนอก", async () => {
  const values = [
    ad("10", { account_id:"999" }),
    ad("11", { creative:{ ...ad("11").creative, effective_object_story_id:"1_2" } }),
    ad("12", { creative:{ ...ad("12").creative, id:"201" } }),
    ad("13", { creative:{ id:"200", image_url:"https://fbcdn.net.example.test/bad" } }),
    ad("14", { creative:{ id:"200", image_url:"https://s.fbcdn.net/image?access_token=hidden" } }),
    ad("15"),
  ];
  const rows = values.map(({id}) => row(id, id==="11" ? { effective_story_id:"1_3" } : {}));
  const result = await recoverMetaMedia(rows, opts(async url => reply(values.find(x => url.pathname.endsWith("/"+x.id)))));
  expect(result.map(item => item.adId)).toEqual(["15"]);
  expect(result[0].media[0].imageUrl).toBe("https://s.fbcdn.net/test.jpg");
  expect(JSON.stringify(result)).not.toMatch(/fixture|hidden|account_id|access_token/);
});

it("กู้ทั้งอัลบั้มจากโพสต์เดิมโดยไม่อ่านโฆษณาที่เปลี่ยนแล้ว", async () => {
  const fetch = vi.fn(async url => {
    if (new URL(url).pathname.endsWith("/me/accounts")) return reply({ data:[{id:"1",access_token:"page-fixture"}] });
    return reply({ attachments:{data:[{subattachments:{data:Array.from({length:10}, (_,i) =>
      ({media:{image:{src:`https://s.fbcdn.net/${i}.jpg`}}}))}}]} });
  });
  const original = { effective_story_id:"1_2", media_assets:[{source:"post"}] };
  const result = await recoverMetaMedia([row("21",original),row("22",original)], {
    ...opts(fetch), scopes:["pages_show_list","pages_read_engagement"],
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(result.map(item=>item.media.length)).toEqual([10,10]);
  expect(result[0].media[9].imageUrl).toBe("https://s.fbcdn.net/9.jpg");
  expect(JSON.stringify(result)).not.toContain("page-fixture");
});

it("หยุดเรียกเมื่อ Meta จำกัดโควตา", async () => {
  const fetch = vi.fn(async () => Response.json({error:{code:4}}, {status:429}));
  await expect(recoverMetaMedia([row("1"),row("2")], opts(fetch))).rejects.toMatchObject({code:"META_RATE_LIMIT"});
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("แยกคิวตามบัญชี รวมคำขอซ้ำ พักบัญชีที่ชนลิมิต และยกเลิกงานค้างเมื่อปิด", async () => {
  vi.useFakeTimers();
  const target = (connectionId, adId) => ({ connectionId, adId, id:connectionId+"-"+adId });
  const load = vi.fn(async (connectionId, ads) => {
    if (connectionId==="a") throw Object.assign(new Error(), {code:"META_RATE_LIMIT"});
    return {items:ads.map(({adId}) => ({adId, media:[{imageUrl:"https://s.fbcdn.net/photo.jpg"}]}))};
  });
  const publish = vi.fn();
  const q = mediaQueue(load, publish);
  for(let i=0;i<10;i++) q.request(target("a",String(i)));
  q.request(target("b","1")); q.request(target("b","1"));
  await vi.runAllTimersAsync();
  expect(load.mock.calls.map(([id,ads]) => [id,ads.length])).toEqual([["a",8],["b",1]]);
  expect(publish).toHaveBeenCalledWith("a-9",{error:"META_RATE_LIMIT"});
  expect(publish).toHaveBeenCalledWith("b-1",expect.objectContaining({result:expect.objectContaining({adId:"1"})}));
  q.request(target("c","2")); q.close();
  await vi.runAllTimersAsync();
  expect(load).toHaveBeenCalledTimes(2);
});
