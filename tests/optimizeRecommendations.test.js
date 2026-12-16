import { expect, it } from "vitest";
import { demoPosts } from "../src/modules/marketing/optimize/demoPosts.js";
import { addDays, windowOf } from "../src/modules/marketing/optimize/optimizeAnalysis.js";
import { allocation, followRecommendations, pageRecommendations, tiredAds } from "../src/modules/marketing/optimize/recommendations.js";
import { refreshPagePosts, splitViews, pagePost } from "../supabase/functions/_shared/pagePosts.js";
import { postText } from "../supabase/functions/_shared/postText.js";

const today = "2026-12-16";
const w = windowOf(today,4);
const at = Date.parse(today+"T12:00:00Z");
const post = {id:"37_8",permalink_url:"https://www.facebook.com/37/posts/8",full_picture:"https://x.fbcdn.net/image",
  created_time:"2026-12-15T06:00Z",is_eligible_for_promotion:true,message:"new"};
const metric = value => ({data:[{ name:"post_media_view",period:"lifetime",values:[{ value }] }]});
const snapshot = (posts,scopes=["pages_show_list","pages_read_engagement","read_insights"]) => {
  const writes = [], urls=[];
  const sync = refreshPagePosts({
    db:{rpc:async (name,args)=>{
      if (name==="ads_page_targets") return {data:[{page_id:"37",brand_id:"td"},{page_id:"44",brand_id:"jk"}]};
      writes.push(args);
      return {};
    }},
    connectionId:"a",token:"USER_SECRET",version:"v26.0",deadline:at+25000,now:()=>at,scopes,
    fetch:async (url,{headers})=>{
      urls.push(url);
      const ok = data=>({ok:true,status:200,json:async()=>data});
      if (url.includes("/44?")) throw new Error("TOKEN_SECRET");
      if (url.includes("/37?")) return ok({id:"37",name:"Good",access_token:"PAGE_SECRET"});
      if (headers.Authorization!=="Bearer PAGE_SECRET") throw new Error("wrong token");
      if (url.includes("/published_posts?")) return ok({data:posts,paging:{next:"https://graph.facebook.com/v26.0/37/more"}});
      if (url.endsWith("/more")) return ok({data:posts});
      return ok(metric({true:0,false:1800}));
    },
  });
  return {sync,writes,urls};
};

it("reads all mapped page feeds, keeps tokens server-side, follows pagination and isolates failures",async()=>{
  const {sync,writes,urls}=snapshot([post,{...post,id:"44_8"}]);
  expect(await sync).toMatchObject({total:2,checked:1,posts:1,reason:"PAGE_FAILED"});
  expect(urls.some(url=>url.endsWith("/more"))).toBe(true);
  expect(writes.find(x=>x.p_page==="37").p_posts).toMatchObject([{story:"37_8",organic:1800,paid:0}]);
  expect(JSON.stringify({writes,urls})).not.toMatch(/SECRET/);
  expect(pagePost({...post,is_hidden:true},"37",at)).toBeNull();
  expect(pagePost({...post,full_picture:"https://x.fbcdn.net/image?access_token=secret",permalink_url:"javascript:alert()"},"37",at))
    .toMatchObject({picture:null,link:null});
});
it("does not call Insights without permissions and never converts missing paid views to zero",async()=>{
  const {sync,urls,writes}=snapshot([post],["pages_show_list","pages_read_engagement"]);
  await sync;
  expect(urls.some(u=>u.includes("/insights"))).toBe(false);
  expect(writes.find(p=>p.p_page==="37").p_state).toBe("insights");
  for (const value of [1500,{false:1500},{false:-3,true:0},{false:null,true:0}]) expect(splitViews(metric(value))).toBeNull();
  const total = {name:"post_media_view",period:"lifetime",total_value:{breakdowns:[{
    dimension_keys:["is_from_ads"],results:[{dimension_values:["0"],value:290},{dimension_values:["1"],value:60}],
  }]}};
  expect(splitViews({data:[total]})).toEqual({organic:290,paid:60});
});

it("ranks only organic first samples for the same page, account, format and age",()=>{
  const data=demoPosts(today);
  const first=pageRecommendations(data).fresh[0];
  expect(first).toMatchObject({status:"try",count:12,typical:2375});
  expect(pageRecommendations(data).fresh.map(p=>p.status)).toEqual(["try","hold","skip"]);
  for (const patch of [{paid:20},{eligible:null},{used:true},{recent:true},{eligible:false},{sampled:null},{organic:50}]) {
    const changed={...data,posts:[{...data.posts[0],...patch},...data.posts.slice(1)]};
    expect(pageRecommendations(changed).fresh.some(p=>p.status==="try")).toBe(false);
  }
  for (const patch of [{page:"999"},{account:"other"},{brand:"other"},{format:"video"},{paid:1},{sampled:null}]) {
    const changed={...data,posts:data.posts.map((p,i)=>i<3?p:{...p,...patch})};
    expect(pageRecommendations(changed).fresh[0].status).toBe("hold");
  }
  const stale = {...data,pages:[{...data.pages[0],checked:"2026-12-01T00:00:00Z"}]};
  expect(pageRecommendations(stale)).toMatchObject({fresh:[],past:[],briefs:[]});
});
it("uses only post-linked confirmed positive outcomes for re-tests and briefs",()=>{
  const data=demoPosts(today);
  const {past,briefs}=pageRecommendations(data);
  expect(past[0].sales).toMatchObject({orders:9,net:23700,contribution:11700});
  expect(briefs[0].title).toContain("รีวิวลูกค้า");
  for (const patch of [{story:null},{account:"other"},{brand:"wrong"},{refunds:7900},{costs:8000}]) {
    expect(pageRecommendations({...data,sales:data.sales.map(s=>({...s,...patch}))})).toMatchObject({past:[],briefs:[]});
  }
  data.posts[3].recent=true;
  expect(pageRecommendations(data).past).toHaveLength(0);
});

const facts = Array.from({length:8},(_,i)=>({day:addDays(w.before,i),spend:200,results:4,
  clicks:i<4?40:12,reach:200,impressions:650,ad:"ad1",creative:"control",story:"517_19",format:"image",adStatus:"ACTIVE",adChecked:today+"T01:00Z"}));
const campaign = { id:"c", account:"demo", brandId:"b_td", provider:"meta",currency:"THB",unit:"แชท",comparable:true,
  latest:{status:"ACTIVE"},now:{spend:800,results:16},prev:{spend:800,results:15},change:-6,rows:facts };
const sales = facts.map((f,i)=>({day:f.day,spend:f.spend,account:"demo",campaign:"c",brand:"b_td",orders:2,gross:i<4?500:900,costs:100,refunds:0}));
it("pairs ad-level deterioration with an eligible unused same-page alternative",()=>{
  const {fresh}=pageRecommendations(demoPosts(today));
  expect(tiredAds(campaign,w,fresh)[0]).toMatchObject({drop:-70,frequency:3.25,replacement:{story:"517_1"}});
  expect(tiredAds({...campaign,account:"other"},w,fresh)[0].replacement).toBeFalsy();
  for (const change of [{reach:null},{adStatus:"PAUSED"},{reach:600},{impressions:199},{clicks:20},{ad:null}]) {
    expect(tiredAds({...campaign,rows:facts.map(f=>({...f,...change}))},w,fresh)).toEqual([]);
  }
  expect(tiredAds({...campaign,rows:facts.slice(1)},w,fresh)).toEqual([]);
  expect(tiredAds({...campaign,provider:"google"},w,fresh)).toEqual([]);
});
it("suggests a budget direction only for reconciled, comparable and sufficiently supported campaigns",()=>{
  expect(allocation(campaign,w,sales).direction).toBe("more");
  expect(allocation(campaign,w,sales.map(d=>({...d,costs:1000}))).direction).toBe("less");
  expect(allocation(campaign,w,sales,true).direction).toBe("wait");
  for (const change of [{currency:"USD"},{intervention:{}},{mixed:true},{now:{results:4,spend:800}},
    {comparable:false},{syncHeld:true},{latest:{learning:true}},{stale:true},{sourceIssue:true},{group:"off"}]) {
    expect(allocation({...campaign,...change},w,sales).direction).toBe("wait");
  }
  for (const changed of [sales.slice(1),[...sales,sales[0]],sales.map(s=>({...s,spend:201})),sales.map(s=>({...s,account:"wrong"}))]) {
    expect(allocation(campaign,w,changed).direction).toBe("wait");
  }
});
it("excludes the change day and renames, withholds a verdict for overlaps, low bases and incomplete windows",()=>{
  const event={day:addDays(today,-8),provider:"meta",account:"demo",campaign:"c",brandId:"b_td",changes:[{key:"team_budget",label:"งบ"}]};
  const rows=Array.from({length:15},(_,i)=>({...facts[0],day:addDays(event.day,i-7),spend:i===7?9999:i<7?200:120}));
  const check = (patch={},facts=rows)=>followRecommendations([{...event,...patch}],[{...campaign,rows:facts}],[campaign],today);
  expect(check()[0]).toMatchObject({tone:"try",result:{change:-40,before:{count:7},after:{count:7}}});
  expect(check({changes:[{key:"name"}]})).toEqual([]);
  expect(check({overlap:true})[0].tone).toBe("hold");
  expect(check({account:"other"})).toEqual([]);
  expect(check({},rows.slice(1))[0].tone).toBe("hold");
  expect(check({},rows.map(r=>({...r,results:1})))[0].label).toBe("ฐานน้อย");
});

it("lists eligible page names without tokens, deduplicating direct and Business access", async()=>{
  const { discoverPages }=await import("../supabase/functions/_shared/pagePosts.js");
  const urls=[];
  const result = await discoverPages({version:"v26.0",scopes:["business_management"],token:"USER_SECRET",fetch:async url=>{
    urls.push(url);
    const data=url.includes("/me/businesses") ? [{id:"9"}] :
      [{id:"21",name:"Brand",access_token:"PAGE_SECRET"},...(url.includes("client_pages") ? [{id:"22",name:"Second"}] : [])];
    return Response.json({data});
  }});
  expect(result).toEqual({partial:false,pages:[{id:"21",name:"Brand"},{id:"22",name:"Second"}]});
  expect(urls).toHaveLength(4);
  expect(JSON.stringify(urls)).not.toMatch(/access_token|SECRET/);
});

it("flags a cheaper result when the confirmed contribution fell, and never includes the change day",()=>{
  const event={day:addDays(today,-8),provider:"meta",account:"demo",campaign:"c",brandId:"b_td",
    changes:[{key:"team_budget",label:"งบ"}],manual:{kind:"budget",detail:"Optimize · เพิ่มงบ"}};
  const rows=Array.from({length:15},(_,i)=>({...facts[0],day:addDays(event.day,i-7),spend:i<7?200:120}));
  const linked=rows.map((r,i)=>({...sales[0],day:r.day,spend:r.spend,gross:i<7?800:i===7?99999:300}));
  const check = proof => followRecommendations([event],[{...campaign,rows}],[campaign],today,proof)[0];
  expect(check(linked)).toMatchObject({tone:"hold",label:"ต้นทุนต่อผลลด แต่เงินเหลือลดลง",outcome:"หลังหักต้นทุนและค่าแอด ฿3,500 → ฿560"});
  expect(check(linked.slice(1)).outcome).toContain("ยังไม่ครบ");
  expect(check(linked.map(d=>({...d,brand:"other"}))).outcome).toContain("ยังไม่ครบ");
});

it("keeps a published post visible when the Page omits an optional promotion field, without implying eligibility",async()=>{
  const requests = [], saved = [];
  const summary = await refreshPagePosts({
    db:{rpc:async (name,input)=>{
      if (name==="ads_page_targets") return {data:[{page_id:"37",brand_id:"td"}]};
      saved.push(input);
      return {};
    }},
    connectionId:"a",token:"USER_SECRET",version:"v26.0",deadline:at+25000,now:()=>at,
    scopes:["pages_show_list","pages_read_engagement"],
    fetch:async url=>{
      if (url.includes("/37?")) return Response.json({id:"37",name:"Good",access_token:"PAGE_SECRET"});
      requests.push(url);
      if (url.includes("is_eligible_for_promotion")) return Response.json({error:{code:100,message:"Unsupported field"}},{status:400});
      return Response.json({data:[{...post,is_eligible_for_promotion:undefined}]});
    },
  });
  expect(summary).toMatchObject({checked:1,posts:1,reason:"PAGE_INSIGHTS"});
  expect(requests).toHaveLength(2);
  expect(requests[1]).toContain("is_hidden");
  expect(saved[0].p_posts[0]).toMatchObject({story:"37_8",eligible:null});
});

it("does not split an emoji at the database caption limit or pass NUL or orphan surrogates to JSONB",()=>{
  const body = "ก".repeat(499)+"🎯ท้ายโพสต์";
  expect(body.slice(0,500).isWellFormed()).toBe(false);
  const saved = pagePost({...post,message:body},"37",at);
  expect(saved.caption).toBe("ก".repeat(499)+"🎯");
  expect(Array.from(saved.caption)).toHaveLength(500);
  expect(pagePost({...post,message:"A\u0000B\ud800C"},"37",at).caption).toBe("AB�C");
  for (const limit of [80,150,180,500]) {
    const expected = "ก".repeat(limit-1)+"🎯";
    expect(postText(expected+"ท้ายโพสต์",limit)).toBe(expected);
  }
});
it("retries only the rejected database operation once and never upgrades credentials",async()=>{
  const { pageDbRequest } = await import("../supabase/functions/_shared/pagePosts.js");
  const attempt = async codes=>{
    let calls = 0;
    const response = await pageDbRequest(async ()=>{
      const code = codes[calls++];
      return code ? {error:{code}} : {data:"ready"};
    },async()=>{});
    return [calls,response];
  };
  expect(await attempt(["PGRST303"])).toEqual([2,{data:"ready"}]);
  expect(await attempt(["PGRST303","PGRST303"])).toEqual([2,{error:{code:"PGRST303"}}]);
  for (const code of ["42501","PGRST102","P0001"]) expect(await attempt([code])).toEqual([1,{error:{code}}]);
});

it("counts only saved pages, and reports invalid JSON without returning provider or database details",async()=>{
  const writes = [];
  const summary = await refreshPagePosts({
    db:{rpc:async (name,input)=>{
      if (name==="ads_page_targets") return {data:[{page_id:"37",brand_id:"td"},{page_id:"44",brand_id:"td"}]};
      writes.push(input);
      return input.p_page==="37" ? {error:{code:"PGRST102",message:"DB_SECRET"}} : {};
    }},
    connectionId:"a",token:"USER_SECRET",version:"v26.0",deadline:at+25000,now:()=>at,
    scopes:["pages_show_list","pages_read_engagement"],
    fetch:async url=>{
      const id = url.includes("/37") ? "37" : "44";
      if (url.includes("/published_posts?")) return Response.json({data:[{...post,id:id+"_8"}]});
      return Response.json({id,name:"ก".repeat(149)+"🎯ชื่อ",access_token:"PAGE_SECRET"});
    },
  });
  expect(writes).toHaveLength(2);
  expect(writes.every(w=>w.p_name==="ก".repeat(149)+"🎯")).toBe(true);
  expect(summary).toEqual({total:2,checked:1,posts:1,reason:"PAGE_INVALID_PAYLOAD"});
  expect(JSON.stringify({summary,writes})).not.toContain("SECRET");
});
