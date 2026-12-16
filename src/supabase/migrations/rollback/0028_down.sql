-- Archive the post attribution records before removing this feature.
do $$ begin
  if exists(select from ads_ops.page_links) or exists(select from ads_ops.page_scans)
    or exists(select from ads_ops.post_sales) then raise exception 'Page history present'; end if;
end $$;
drop function public.mkt_optimize_evidence(uuid[]), public.mkt_post_sale(uuid,text);
drop view ads_ops.story_candidates;
drop function public.ads_page_targets(uuid), public.ads_page_snapshot(uuid,text,text,text,timestamptz,text,jsonb);
drop function public.ads_link_page(uuid,text,text,uuid);
drop view ads_ops.page_targets;
drop index if exists public.ad_creatives_by_story;
drop table ads_ops.post_sales, ads_ops.page_posts, ads_ops.page_scans, ads_ops.page_links;
