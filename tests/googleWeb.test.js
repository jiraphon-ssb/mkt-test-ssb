import { expect,it,vi } from "vitest";
import { readReports,reportRange,REPORT_SCOPES,TEAMDEE,hasReports } from "../supabase/functions/_shared/googleWeb.js";
import { googleAuthorizeUrl } from "../supabase/functions/_shared/googleOAuth.js";
import { planConnections } from "../supabase/functions/_shared/adsConnections.js";
import { collectGoogleFacts } from "../supabase/functions/_shared/adsSyncJob.js";

it("requests the three scopes explicitly for the chosen login",()=>{
  const url=new URL(googleAuthorizeUrl({state:"test",clientId:"app",redirectUri:"https://example.com",scopes:REPORT_SCOPES,loginHint:TEAMDEE.login}));
  expect(url.searchParams.get("login_hint")).toBe(TEAMDEE.login);
  expect(hasReports(url.searchParams.get("scope").split(" "))).toBe(true);
  expect(hasReports(REPORT_SCOPES.slice(1))).toBe(false);
});
it("uses completed Bangkok days and limits ranges",()=>{
  expect(reportRange(7,new Date("2026-12-13T18:00Z"))).toEqual({startDate:"2026-12-07",endDate:"2026-12-13"});
  expect(()=>reportRange(999)).toThrow();
});
it("keeps paid, organic and analytics metrics separate and isolates API failures",async()=>{
  const fetch=vi.fn(async(url,options)=>{
    const body=JSON.parse(options.body);
    if(url.includes("googleads.googleapis.com"))return Response.json([{results:[{metrics:{costMicros:"1234567",conversions:1.5}}]}]);
    if(url.includes("analyticsdata.googleapis.com"))return Response.json({rows:[{metricValues:[{value:"10"},{value:"9"},{value:"0"}]}]});
    if(body.dimensions?.includes("page"))return new Response("private",{status:403});
    return Response.json({rows:[{keys:["test"],clicks:0,ctr:0,position:1.9}]});
  });
  const {result}=await readReports({token:"private",days:7,fetch});
  expect(result.ads.rows[0]).toMatchObject({spend:1.234567,conversions:1.5,impressions:null});
  expect(result.ga.rows[0]).toMatchObject({sessions:10,activeUsers:9,keyEvents:0});
  expect(result.queries.rows[0]).toMatchObject({name:"test",clicks:0,position:1.9});
  expect(result.pages.error).toBe("DENIED");
  expect(JSON.stringify(result)).not.toContain("private");
  expect(fetch.mock.calls.some(([url])=>url.includes("https%3A%2F%2Fteam-dee.com%2F"))).toBe(true);
});
it("requires explicit replacement and reuses the original CSV connection",()=>{
  const args={provider:"google",mappings:{b_td:{accountId:TEAMDEE.customer,enabled:true}},
    existing:[{provider:"google",brand_id:"b_td",id:"file",external_account_id:"pending",config:{source:"file"}}],
    authorizedAccounts:[{external_account_id:TEAMDEE.customer,authorization_id:"auth"}]};
  expect(planConnections(args).errors[0].code).toBe("FILE_CONNECTION_EXISTS");
  const plan=planConnections({...args,replace:{b_td:"file"}});
  expect(plan.promotions[0]).toMatchObject({id:"file",external_account_id:TEAMDEE.customer});
  expect(plan.upserts).toEqual([]);
});
it("never writes ad rows over an imported Google account day",async()=>{
  const rows=["2026-12-07","2026-12-08"].map(date=>({segments:{date},adGroupAd:{ad:{id:"12"}},metrics:{costMicros:"1000000"}}));
  const {facts}=await collectGoogleFacts({customerId:"123",from:"2026-12-07",to:"2026-12-08",accessToken:"token",importedDays:new Set(["2026-12-07"]),fetch:async()=>Response.json([{results:rows}]),sleep:vi.fn()});
  expect(facts.map(r=>r.fact_date)).toEqual(["2026-12-08"]);
});
it("validates historical Optimize dates and bounds both windows in Bangkok", () => {
  const now = new Date("2026-12-13T18:00Z");
  const range = (n, end) => reportRange(n, now, true, end);
  expect(range(3, "2026-12-04")).toEqual({ startDate: "2026-12-02", endDate: "2026-12-04" });
  expect(range(1, "2026-12-13").startDate).toBe("2026-12-13");
  for (const end of ["2026-12-14", "2026-11-31", "2026-12-08'", "2026-01-01", null, 0, []]) {
    expect(() => range(5, end)).toThrow("INVALID_RANGE");
  }
  for (const n of [0, -1, 1.5, "7", 91]) expect(() => range(n)).toThrow("INVALID_RANGE");
  expect(() => range(90, "2026-11-01")).toThrow("INVALID_RANGE");
  expect(() => reportRange(7, now, false, "2026-12-01")).toThrow("INVALID_RANGE");
});
