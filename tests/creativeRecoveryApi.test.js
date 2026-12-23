import { createClient } from "@supabase/supabase-js";
import { beforeAll, afterAll, beforeEach, it, expect, vi } from "vitest";

const local = vi.hoisted(() => ({ requireLead: vi.fn(), decrypt: vi.fn() }));
vi.mock("../supabase/functions/_shared/adsOAuth.ts", () => ({
  corsHeaders: () => ({}), requireTeamLead: local.requireLead, decryptTokenFor:local.decrypt,
  graphVersion:()=>"v26.0", activeMemberUserIds:async()=>new Set(["member"]),
  json:(_req, data, status=200)=>Response.json(data,{status}),
}));
const connectionId = "00000000-0000-4000-8000-000000000001";
let handler;
const graph = vi.fn();
beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: fn => {handler=fn;} });
  vi.stubGlobal("fetch", graph);
  await import("../supabase/functions/ads-creative-media/index.ts");
});
beforeEach(() => { vi.resetAllMocks(); });
afterAll(() => vi.unstubAllGlobals());

function mockDb({ status="connected", user="member", known=false, fact=false }={}) {
  const reads = [];
  const db = createClient("https://mock.invalid","fixture",{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:async(url,init)=>{
      const {pathname,searchParams:q}=new URL(url);
      const table = pathname.split("/").pop();
      reads.push({table,method:init.method,query:Object.fromEntries(q)});
      if(table==="ad_connections")return Response.json([{ id:connectionId,status,provider:"meta",authorization_id:"auth",external_account_id:"act_123" }]);
      if(table==="ad_provider_authorizations")return Response.json([{provider:"meta",status:"connected",user_id:user,scopes:["ads_read"]}]);
      if(table==="ad_creatives" && known)return Response.json([{connection_id:connectionId,external_ad_id:"42",external_creative_id:"9",media_assets:[]}]);
      if(table==="ad_daily_facts" && fact)return Response.json([{ad_id:"42"}]);
      return Response.json([]);
    }},
  });
  local.requireLead.mockResolvedValue({db});
  local.decrypt.mockResolvedValue("fixture");
  return reads;
}
const request = (creativeId=null)=>handler(new Request("https://example.invalid",{
  method:"POST",body:JSON.stringify({connectionId,ads:[{adId:"42",creativeId}]}),
}));

it("สิทธิ์ไม่พอ บัญชีปิด เจ้าของออกจากทีม หรือรหัสไม่ตรง ต้องหยุดก่อนใช้ token",async()=>{
  local.requireLead.mockRejectedValueOnce(new Error("TEAM_LEAD_REQUIRED"));
  expect((await request()).status).toBe(403);
  for(const patch of [{status:"disabled"},{user:"gone"},{},{fact:true}]){
    mockDb(patch);
    expect((await request("9")).ok).toBe(false);
  }
  expect(local.decrypt).not.toHaveBeenCalled();
  expect(graph).not.toHaveBeenCalled();
});

it.each([true,false])("ตรวจบัญชีและรหัส ad ก่อนส่งภาพ อ่านอย่างเดียว (มี creative %s)",async known=>{
  const reads=mockDb({known,fact:!known});
  graph.mockResolvedValue(Response.json({id:"42",account_id:"123",creative:{id:"9",image_url:"https://s.fbcdn.net/photo.jpg"}}));
  const response=await request(known?"9":null);
  expect(response.status).toBe(200);
  const body=await response.json();
  expect(body.items[0]).toMatchObject({adId:"42",media:[{imageUrl:"https://s.fbcdn.net/photo.jpg"}]});
  expect(JSON.stringify(body)).not.toContain("fixture");
  expect(reads.every(r=>r.method==="GET")).toBe(true);
  const target=reads.at(-1);
  expect(target.query.connection_id).toBe("eq."+connectionId);
  if(known)expect(target.query).toMatchObject({external_ad_id:"eq.42",external_creative_id:"eq.9"});
  else expect(target.query).toMatchObject({level:"eq.ad",ad_id:"eq.42"});
});
