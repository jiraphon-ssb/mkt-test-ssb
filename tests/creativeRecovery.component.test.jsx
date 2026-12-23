// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CreativeMedia } from "../src/modules/marketing/creatives/CreativeMedia.jsx";
import { useCreativeRecovery } from "../src/modules/marketing/creatives/useCreativeRecovery.js";
import { adsCreativeRows } from "../src/modules/marketing/adsOverview.js";
import { factsToAdCards } from "../src/modules/marketing/ads/adsFacts.js";

const load = vi.hoisted(() => vi.fn());
vi.mock("../src/foundation/data/apiClient.js", () => ({ apiClient: { ads: { recoverCreativeMedia: load } } }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); load.mockReset(); });
const source = { adId:"123", connectionId:"teamdee", creativeId:"200", provider:"meta" };
const asset = { ...source, media:[{ imageUrl:"https://s.fbcdn.net/old.jpg" }] };
const base = { key:"one", platform:"Meta Ads", creative:"TEAMDEE", asset };
const fresh = { items:[{ adId:"123", format:"image", media:[{type:"image",imageUrl:"https://s.fbcdn.net/fresh.jpg"}] }] };
function Sample({ row=base, enabled=true, dual=false }) {
  const [current] = useCreativeRecovery([row], enabled);
  return <><CreativeMedia row={current}/>{dual && <CreativeMedia row={current} full />}</>;
}

it("กู้เมื่อมองเห็นเท่านั้น การ์ดและป๊อปอัปได้ภาพชุดเดียวกัน ไม่วนขอซ้ำเมื่อไฟล์ใหม่ยังมีปัญหา", async () => {
  const visible = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(cb) { this.cb=cb; }
    observe() { visible.push(this.cb); }
    disconnect() {}
  });
  load.mockResolvedValue(fresh);
  const { container } = render(<Sample dual />);
  const photos = () => [...container.querySelectorAll(".cl-media-img")];
  for (const img of photos()) fireEvent.error(img);
  act(() => visible.forEach(cb => cb([{isIntersecting:false}])));
  expect(load).not.toHaveBeenCalled();
  act(() => visible.forEach(cb => cb([{isIntersecting:true}])));
  await waitFor(() => expect(photos().map(im=>im.src)).toEqual(Array(2).fill(fresh.items[0].media[0].imageUrl)));
  expect(load).toHaveBeenCalledTimes(1);
  expect(load).toHaveBeenCalledWith("teamdee",[{ adId:"123", creativeId:"200" }]);
  const before = visible.length;
  fireEvent.error(photos()[0]);
  expect(visible).toHaveLength(before);
  expect(screen.getByText("ลองโหลดภาพอีกครั้ง")).toBeTruthy();
});

it("ไม่ดึงจาก Meta ให้ Google หรือผู้ใช้ที่ไม่มีสิทธิ์", () => {
  const { rerender, container } = render(<Sample enabled={false}/>);
  fireEvent.error(container.querySelector(".cl-media-img"));
  rerender(<Sample row={{ ...base, platform:"Google Ads", asset:null, mediaLookup:source }}/>);
  expect(screen.getByText("Google Ads ส่งมาเฉพาะตัวเลข")).toBeTruthy();
  expect(load).not.toHaveBeenCalled();
});

it("โฆษณาเก่ามียอดแต่ไม่มี creative กู้จากรหัสในยอดจริงได้และยอดไม่เปลี่ยน", async () => {
  const connections = [{ id:"teamdee", provider:"meta", brand_id:"b_td", status:"connected" }];
  const fact = { connection_id:"teamdee", fact_date:"2026-09-14", level:"ad", ad_id:"123", ad_name:"TEAMDEE", spend:45, leads:1 };
  const range = { start:"2026-09-01T00:00:00Z", end:"2026-09-20T00:00:00Z" };
  const [row] = adsCreativeRows(factsToAdCards([fact], connections), range);
  expect(row.mediaLookup).toEqual({ connectionId:"teamdee", adId:"123" });
  load.mockResolvedValue(fresh);
  const { container } = render(<Sample row={row}/>);
  await waitFor(() => expect(container.querySelector(".cl-media-img")?.src).toBe(fresh.items[0].media[0].imageUrl));
  expect(row.spend).toBe(45);
  expect(row.asset).toBeNull();
});

it("หลาย ad อ้างโพสต์เดียว เลือกสื่อใหม่สุดในบัญชีโดยไม่เปลี่ยนผลรวม", () => {
  const facts = ["11","12"].map(ad_id=>({connection_id:"teamdee",fact_date:"2026-09-14",level:"ad",ad_id,spend:45,leads:1}));
  const creatives = facts.map(({ad_id},i)=>({connection_id:"teamdee",external_ad_id:ad_id,effective_story_id:"5_1",
    media_assets:[{imageUrl:"https://s.fbcdn.net/"+ad_id}],media_refreshed_at:`2026-09-1${i}T20:00:00Z`}));
  const cards = factsToAdCards(facts, [{id:"teamdee",provider:"meta",brand_id:"b_td",status:"connected"}], {creatives});
  for (const ordered of [cards,[...cards].reverse()]) {
    const rows = adsCreativeRows(ordered,{ start:"2026-09-01T00:00:00Z",end:"2026-09-20T00:00:00Z" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({spend:90, asset:{adId:"12"}});
  }
});
