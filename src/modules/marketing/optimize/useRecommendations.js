import { useEffect, useMemo, useState } from "react";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { addDays, channels, campaignFacts } from "./optimizeAnalysis.js";
import { allocation, followRecommendations, pageRecommendations, tiredAds } from "./recommendations.js";
import { isIntervention, sameCampaign } from "./changeTracking.js";

const none = { pages:[],posts:[],sales:[] };
function useEvidence(demo, accounts, today, stamp) {
  const [state,set] = useState(null);
  const scope = JSON.stringify([demo,accounts,today,stamp]);
  useEffect(() => {
    let generation = 0;
    const refresh = async () => {
      const id = ++generation;
      try {
        const data = demo ? (await import("./demoPosts.js")).demoPosts(today)
          : !accounts.length ? none : await apiClient.ads.optimizeEvidence(accounts);
        if (![data.pages,data.posts,data.sales].every(Array.isArray)) throw new Error("EVIDENCE");
        if (generation===id) set({ scope,data });
      } catch {
        if (generation===id) set({ scope,data:none,failed:true });
      }
    };
    const changed = () => { set(null); void refresh(); };
    const timer = setInterval(() => { if (!document.hidden) void refresh(); },300000);
    void refresh();
    window.addEventListener("ssb:outcomes",changed);
    window.addEventListener("focus",refresh);
    return () => {
      generation++;
      clearInterval(timer);
      window.removeEventListener("ssb:outcomes",changed);
      window.removeEventListener("focus",refresh);
    };
  },[scope,demo,accounts,today]);
  return state?.scope===scope ? state : { data:none, loading:true };
}

export function useRecommendations({ demo, ads, brands, list, filters, w, cards, tracked, team, snapshot, user }) {
  const ids = JSON.stringify((ads.connections??[]).filter(c => c.status!=="disabled" &&
    brands.some(b=>b.id===c.brand_id) && (filters.channel==="all" || filters.channel===channels[c.provider])).map(c=>c.id).sort());
  const accounts = useMemo(()=>JSON.parse(ids),[ids]);
  const state = useEvidence(demo,accounts,w.today,JSON.stringify([user,ads.pilot?.loadedAt]));
  const { data } = state;
  const scoped = filters.tab || filters.fc || filters.fs || filters.q.trim();
  const scope = new Set(list.map(r=>JSON.stringify([r.brandId,r.account])));
  const allowed = p => brands.some(b=>b.id===p.brand) && (demo ? p.account==="demo" : accounts.includes(p.account)) &&
    (!scoped || scope.has(JSON.stringify([p.brand,p.account])));
  const meta = filters.channel==="all" || filters.channel===channels.meta;
  const pages = meta ? data.pages.filter(allowed) : [];
  const picks = pageRecommendations({ ...data,pages });
  const tired = snapshot.failed ? [] : list.flatMap(row=>tiredAds(row,w,picks.fresh));
  const fatigued = new Set(tired.map(t=>t.row));
  const pending = state.loading || !!team && !team.ready;
  const missing = snapshot.failed || !!team?.problem;
  const budgets = list.filter(r=>r.group!=="off").map(row=>{
    const wait = why=>({ row,direction:"wait",label:"รอดู",why });
    if (pending || missing || state.failed) return wait(pending ? "กำลังตรวจข้อมูล" : "ยังตรวจประวัติและยอดขายไม่ได้");
    if (filters.tab || filters.fs) return wait("กลับไประดับแคมเปญก่อนประเมินงบ");
    if (tracked.events.some(e=>sameCampaign(e,row) && e.day>=addDays(w.today,-7) && e.changes.some(isIntervention)))
      return wait("อยู่ในช่วงติดตามหลังปรับ");
    return allocation(row,w,data.sales,fatigued.has(row));
  }).sort((a,b)=>Number(a.direction==="wait")-Number(b.direction==="wait") || b.row.now.spend-a.row.now.spend);

  // The default four-day report is shorter than the 7+1+7 check. Always keep
  // recent decisions available, even when a filter shortens the spend window.
  const since = addDays(w.today,-21);
  const history = useMemo(()=>campaignFacts({ cards,connections:ads.connections,brands,demo,
    w:{ before:addDays(since,-7),end:addDays(w.today,-1) } }).all,
    [cards,ads.connections,brands,demo,since,w.today]);
  const events = tracked.events.filter(e=>e.day>=since && e.day<=w.today);
  const follow = missing || team && !team.ready ? [] : followRecommendations(events,history,list,w.today,data.sales);
  const connections = (ads.connections??[]).filter(c=>accounts.includes(c.id) && allowed({brand:c.brand_id,account:c.id}));
  return { ...picks, tired, pages, meta, budgets, follow, pending, failed:state.failed, missing, demo, connections,
    campaigns:list.filter(r=>r.node && r.provider==="meta" && !r.liveOnly && r.group!=="off") };
}
