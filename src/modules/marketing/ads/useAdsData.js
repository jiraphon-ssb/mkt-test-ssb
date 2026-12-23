/* useAdsData — แหล่งการ์ดแอดของทุกหน้า ads (ภาพรวม · แคมเปญ · Creative)
   ผู้ใช้ที่เข้าสู่ระบบอ่าน ad_daily_facts เท่านั้น โหมดเดโมใช้ข้อมูลตัวอย่าง
   เก็บยอดจริงในหน่วยความจำแยกตามผู้ใช้และโหลดใหม่เมื่อหมดอายุ
   โหลดค่าแอดเท่าที่หน้าใช้ (ตรวจการโหลด 10 ธ.ค. 69: เดิมทุกหน้าโหลด 200 วัน ~29k แถว ก่อนแสดงอะไรได้)
   — เริ่มที่ "เดือนนี้ + เทียบเดือนก่อน" · หน้าที่ขอช่วงเก่ากว่า (needFrom) โหลดเพิ่มเฉพาะส่วนที่ขาด ระหว่างนั้นหน้านั้นเห็น loading
   ยอดขาย/เป้ายังโหลดทั้งหน้าต่าง (แถวน้อย) · tests/adsFactsLazyLoad.test.jsx + tests/factsCoverage.test.js */
import { useEffect, useMemo, useState } from "react";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { useAuth } from "../../../foundation/auth/AuthContext.jsx";
import { useApp } from "../useMkt.jsx";
import { factsNeedFrom, isoDay, shiftDay } from "../adsScope.js";
import { adsCardsForSource, adsSourceAccess, creativeMediaKey, factsLoadRange, factsToAdCards, pilotSummary, withCreativeMedia } from "./adsFacts.js";
import { mergeGoals, mergedGoalRows } from "./goalOverrides.js";

export const PILOT_CACHE_MS = 5 * 60_000;
const fresh = (state) => state.status === "ready" && Date.now() - Date.parse(state.loadedAt) < PILOT_CACHE_MS &&
  isoDay(new Date(state.loadedAt)) === isoDay(new Date());
const BUDGET_DAYS = 21;
/** เวลาที่ดึงงบล่าสุด (หัวหน้า Optimize บอก "งบ ณ …" ตามจริง ไม่ทำเหมือนสด) */
export const latestObservedAt = (rows = []) => rows.reduce((max, r) => (r.observed_at && (!max || r.observed_at > max) ? r.observed_at : max), null);
const EMPTY = { status: "idle", facts: [], factsFrom: null, firstFactDate: undefined, extendError: null, media: null, mediaStatus: "idle", creatives: [], creativesFailed: false, salesFailed: false, goalsFailed: false, metaBudgets: [], budgetsFailed: false, budgetsAt: null, connections: [], sales: [], salesGoals: [], goalOverrides: [], error: null, loadedAt: null };
let cache = EMPTY;
let inflight = null;
let extending = null;
let wanted = null;
let mediaInflight = null;
/* ระหว่างโหลดรอบแรก: วันแรกที่รอบนั้นครอบ + ส่วนที่ขาดที่ยิงคู่ขนานไปแล้ว (หน้า lazy mount ทีหลังแถบนำทาง) */
let pendingFrom = null;
let gaps = [];   // วันแรกที่หน้าไหนสักหน้าเคยขอ — โหลดใหม่ (force) ต้องคงช่วงนี้ไว้ ไม่หดกลับ
const listeners = new Set();
const publish = (next) => { cache = next; listeners.forEach((fn) => fn(next)); };

let generation = 0;
let owner = null;
export function resetPilotCache(nextOwner = null) {
  generation++;
  owner = nextOwner;
  inflight = extending = mediaInflight = pendingFrom = wanted = null;
  gaps = [];
  publish(EMPTY);
}

/** needFrom ของหน้าที่ต้องการค่าแอดทั้งหน้าต่าง (หน้าบิล) — ถูกตัดที่ขอบหน้าต่างใน clampNeedFrom */
export const FULL_FACTS_WINDOW = "0000-01-01";
/** หน้าต่างที่ระบบเก็บค่าแอดไว้ให้ดู (200 วัน — ครอบ backfill สูงสุด 180 วัน + ช่วงเทียบ) */
const windowFrom = (today) => factsLoadRange(today).from;
/** วันแรกที่หน้าต้องใช้ ตัดไม่ให้เก่ากว่าหน้าต่าง · ไม่ระบุ = ช่วงเริ่มต้นของหน้ารายงาน (เดือนนี้ + เทียบเดือนก่อน) */
export function clampNeedFrom(needFrom, today = isoDay(new Date())) {
  const from = needFrom ?? factsNeedFrom({ period: "mtd" }, today);
  const edge = windowFrom(today);
  return from < edge ? edge : from;
}
const dayBefore = (iso) => shiftDay(iso, -1);

/* โหลดส่วนที่ขาด [wanted, factsFrom) แล้วต่อท้าย — ไม่โหลดซ้ำส่วนที่มีแล้ว */
function extendFacts() {
  if (extending) return extending;
  const have = cache.factsFrom;
  if (cache.status !== "ready" || !wanted || !have || wanted >= have) return Promise.resolve(cache);
  const target = wanted, version = generation;
  publish({ ...cache, extendError: null });
  extending = (async () => {
    let ok = false;
    try {
      const more = await apiClient.ads.facts({ from: target, to: dayBefore(have) });
      // ระหว่างรอ มีการโหลดใหม่ทั้งชุด (force) → ชุดใหม่ครอบแล้ว ไม่ต้องต่อ
      if (version === generation && cache.factsFrom === have) publish({ ...cache, facts: [...more, ...cache.facts], factsFrom: target });
      ok = true;
    } catch (error) {
      if (version === generation) publish({ ...cache, extendError: error });
    } finally {
      if (version === generation) extending = null;
    }
    return version === generation && ok && wanted < cache.factsFrom ? extendFacts() : cache;   // มีหน้าขอเก่ากว่านี้ระหว่างรอ
  })();
  return extending;
}

/** ภาพครีเอทีฟ — โหลดเมื่อมีหน้าที่ใช้ภาพขอ (useAdsData({ media: true })) ครั้งเดียวต่อรอบข้อมูล */
export function loadCreativeMedia() {
  if (mediaInflight) return mediaInflight;
  if (cache.mediaStatus === "ready" || cache.mediaStatus === "error") return Promise.resolve(cache);
  const version = generation;
  publish({ ...cache, mediaStatus: "loading" });
  mediaInflight = (async () => {
    try {
      const rows = await apiClient.ads.creativeMedia();
      if (version !== generation) return cache;
      const media = new Map(rows.filter((r) => Array.isArray(r.media_assets)).map((r) => [creativeMediaKey(r), r.media_assets]));
      publish({ ...cache, media, mediaStatus: "ready" });
    } catch {
      if (version === generation) publish({ ...cache, mediaStatus: "error" });   // ตัวเลขยังถูก — หน้าบอกว่าภาพโหลดไม่สำเร็จ (mediaFailed)
    } finally {
      if (version === generation) mediaInflight = null;
    }
    return cache;
  })();
  return mediaInflight;
}

export async function loadPilotFacts({ force = false, from = null } = {}) {
  const today = isoDay(new Date());
  if (from) { const need = clampNeedFrom(from, today); if (!wanted || need < wanted) wanted = need; }
  // A reload requested after a sync must not reuse a pre-sync response.
  if (force && (inflight || extending)) {
    generation++;
    inflight = extending = pendingFrom = mediaInflight = null;
    gaps = [];
  }
  if (inflight) {
    // รอบแรกยังไม่จบแต่มีหน้าขอเก่ากว่า → ยิงส่วนที่ขาดเลย (รอบแรกจะรวมก่อนประกาศ ready)
    if (pendingFrom && wanted < pendingFrom) {
      const gap = { from: wanted };
      gap.result = apiClient.ads.facts({ from: wanted, to: dayBefore(pendingFrom) }).then((rows) => ({ ok: true, rows }), () => ({ ok: false }));
      gaps.push(gap);
      pendingFrom = wanted;
    }
    return inflight;
  }
  if (!force && fresh(cache)) return extendFacts();
  const version = generation;
  publish({ ...cache, status: "loading", error: null });
  inflight = (async () => {
    /* รอหนึ่ง microtask: หลายหน้าที่ mount พร้อมกัน (แถบนำทาง + หน้าที่เปิด) ขอวันแรกใน effect รอบเดียวกัน
       → เริ่มโหลดหลังทุกตัวขอครบ ได้รอบเดียวตั้งแต่วันที่เก่าสุด แทนโหลดสั้นแล้วต่ออีกรอบ */
    await null;
    if (version !== generation) return cache;
    const start = wanted ?? clampNeedFrom(null, today);
    pendingFrom = start; gaps = [];
    try {
      const range = { from: start, to: today };
      const salesRange = { from: windowFrom(today), to: today };
      /* ภาพครีเอทีฟพัง = ยอดยังดูได้ แต่ต้องไม่หายเงียบ (26 ก.ย.: เห็นจริง รายการขึ้นชิ้นไม่มีภาพและไม่รวมกันโดยไม่มีใครบอก) */
      let creativesFailed = false, salesFailed = false, goalsFailed = false, budgetsFailed = false;   // ยอดขาย/เป้าพังต้องไม่หายเงียบ (ทดสอบละเอียดรอบ 2)
      const [connections, facts, firstFactDate, creatives, sales, salesGoals, goalOverrides, metaBudgets, runs] = await Promise.all([
        apiClient.ads.connections(), apiClient.ads.facts(range),
        // วันแรกที่มีค่าแอดจริง (แถวเดียว) — ถามไม่ได้ = undefined → ใช้วันแรกของที่โหลดมา (แบบเดิม)
        apiClient.ads.firstFactDate({ from: salesRange.from }).catch(() => undefined), apiClient.ads.creatives({ media: false }).catch(() => { creativesFailed = true; return []; }),   // creative พัง = ยังดูยอดได้ แต่ติดธงให้หน้าบอกผู้ใช้
        // ต้องรวม 'tmk' (ยอด JUNTAKARN) ด้วย ไม่งั้นแถบที่มาของตัวเลขบอกไม่ได้ว่าแหล่งของ JK สดแค่ไหน
        apiClient.ads.businessFacts({ ...salesRange, sources: ["crm", "tmk"] }).catch(() => { salesFailed = true; return []; }),                   // ยอดขายจริงยังไม่เชื่อม = ยังดูยอดแอดได้
        apiClient.ads.salesGoals().catch(() => { goalsFailed = true; return []; }),                                                           // เป้าจากระบบขาย (เฟส 3) ยังไม่มีก็ใช้เป้าในหน้าตั้งค่า
        apiClient.ads.goalOverrides().catch(() => { goalsFailed = true; return []; }),                                                        // เป้าที่คนแก้เอง — อ่านไม่ได้ก็ยังใช้เป้าจากระบบขายได้
        /* งบแคมเปญ Meta (หน้า Optimize · สเปก 2026-12-11) ย้อน 21 วัน = 7 วันตัดสิน + 7 วันวัดผล + ช่วงก่อนปรับ
           ตารางยังไม่มี/อ่านไม่ได้ = ค่าแอดยังดูได้ แต่ติดธงให้หน้า Optimize บอกผู้ใช้ */
        Promise.resolve().then(() => apiClient.ads.campaignBudgets({ since: isoDay(new Date(Date.now() - BUDGET_DAYS * 86_400_000)) })).catch(() => { budgetsFailed = true; return []; }),
        Promise.resolve().then(() => apiClient.ads.syncCoverage({ includeRejected: true, from: factsLoadRange(today, 32).from })).catch(() => null),
      ]);
      /* ส่วนที่ขาดที่ยิงคู่ขนานไว้: รวมต่อกันจากใหม่ไปเก่า หยุดที่ตัวแรกที่พัง (ห้ามมีรูกลางช่วง) — ที่เหลือ extendFacts ลองอีกรอบ */
      if (version !== generation) return cache;
      let factsFrom = start, rows = facts;
      for (const gap of gaps) {
        const got = await gap.result;
        if (version !== generation) return cache;
        if (!got.ok) break;
        rows = [...got.rows, ...rows]; factsFrom = gap.from;
      }
      /* ภาพโหลดแยกและอาจกำลังโหลดอยู่ → คงสถานะเดิม · โหลดใหม่หลังดึงข้อมูล (force) = ภาพเดิมคงไว้ไม่ให้กะพริบ
         แต่ตั้งให้โหลดใหม่ (โฆษณาใหม่จากรอบดึงนี้จะได้มีภาพ) · เคยพัง = ลองใหม่ */
      // รอบอัตโนมัติอาจเปลี่ยน URL แม้ creative_id เดิม หน้าเปิดค้างไว้ต้องโหลดภาพรอบใหม่ด้วย
      const mediaChanged = cache.loadedAt && cache.media && !creativesFailed && (creatives.length !== cache.creatives.length ||
        creatives.some((row, i) => row.media_refreshed_at !== cache.creatives[i].media_refreshed_at ||
          creativeMediaKey(row) !== creativeMediaKey(cache.creatives[i])));
      const mediaStatus = mediaInflight || (!force && !mediaChanged) ? cache.mediaStatus : cache.media ? "stale" : "idle";
      /* ส่ง connections ทุก provider — เดิมกรองเหลือ Meta ตรงนี้ ทำให้ค่าแอด Google/ChatGPT ถูกตัดทิ้งก่อนถึงหน้าจอ
         จุดที่ต้องใช้เฉพาะ Meta (หน้าบิล & กระทบยอด) กรองเองที่ปลายทาง */
      publish({ status: "ready", runs, facts: rows, factsFrom, firstFactDate, extendError: null, media: cache.media, mediaStatus, creatives, creativesFailed, salesFailed, goalsFailed, sales, salesGoals, goalOverrides, metaBudgets: metaBudgets ?? [], budgetsFailed, budgetsAt: latestObservedAt(metaBudgets), connections: connections ?? [], error: null, loadedAt: new Date().toISOString() });
    } catch (error) {
      if (version === generation) publish({ ...EMPTY, status: "error", error });
    } finally {
      if (version === generation) { inflight = null; pendingFrom = null; gaps = []; }
    }
    return extendFacts();   // ระหว่างโหลด มีหน้าขอช่วงเก่ากว่าที่เริ่มไว้
  })();
  return inflight;
}

/** needFrom = วันแรกที่หน้านี้ต้องใช้ (factsNeedFrom ของตัวกรองหน้า) · ไม่ระบุ = เดือนนี้ + เทียบเดือนก่อน */
export function useAdsData({ needFrom = null, media = false } = {}) {
  const { data } = useApp();
  const { user, demo } = useAuth();
  const { source, canSwitch, canPreview } = adsSourceAccess({ demo, role: user?.role ?? null });
  const session = demo || !user ? null : user.id ?? user.role;
  const [state, setPilot] = useState(cache);
  const pilot = owner === session && session ? state : EMPTY;
  const today = isoDay(new Date());
  const need = clampNeedFrom(needFrom, today);
  useEffect(() => {
    listeners.add(setPilot);
    if (owner !== session) resetPilotCache(session);
    else setPilot(cache);
    if (session) loadPilotFacts({ from: need });
    return () => { listeners.delete(setPilot); };
  }, [session, need]);
  useEffect(() => {
    if (!session || pilot.status !== "ready") return undefined;
    const refresh = () => {
      if (owner === session && !document.hidden && !fresh(cache)) loadPilotFacts({ from: need });
    };
    const timer = setTimeout(refresh, Math.max(0, Date.parse(pilot.loadedAt) + PILOT_CACHE_MS - Date.now()));
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [session, need, pilot.status, pilot.loadedAt]);
  const wantsMedia = !!session && media && source === "meta_pilot" && ["idle", "stale"].includes(pilot.mediaStatus);
  useEffect(() => { if (wantsMedia) loadCreativeMedia(); }, [wantsMedia]);


  const creatives = useMemo(() => withCreativeMedia(pilot.creatives ?? [], pilot.media, pilot.mediaStatus), [pilot.creatives, pilot.media, pilot.mediaStatus]);
  const summary = useMemo(() => pilotSummary(pilot.connections, pilot.facts, { today, firstDate: pilot.firstFactDate, runs: pilot.runs }), [pilot.connections, pilot.facts, pilot.firstFactDate, pilot.runs, today]);
  const realCards = useMemo(() => {
    const rows = factsToAdCards(pilot.facts, pilot.connections, { today, creatives });
    const problems = new Set(summary.accountHealth.filter((a) => a.problem).map((a) => a.id));
    return problems.size ? rows.map((row) => problems.has(row.connection_id) && !row.sourceIssue
      ? { ...row, sourceIssue: "ยังยืนยันข้อมูลล่าสุดของบัญชีนี้ไม่ได้", syncHeld: true } : row) : rows;
  }, [pilot.facts, pilot.connections, today, creatives, summary]);
  const cards = useMemo(() => source === "mock" ? data.cards : adsCardsForSource(data.cards, "meta_pilot", realCards), [source, data.cards, realCards]);
  /* ข้อมูลยังไม่ครอบช่วงที่หน้านี้ใช้ = ยังโหลด (หรือโหลดส่วนที่ขาดพัง) — ห้ามให้หน้าคิดตัวเลขจากข้อมูลไม่ครบ */
  const covered = pilot.status !== "ready" || (pilot.factsFrom != null && pilot.factsFrom <= need);
  const status = covered ? pilot.status : pilot.extendError ? "error" : "loading";
  const error = covered ? pilot.error : pilot.extendError;
  const goals = useMemo(() => mergedGoalRows(mergeGoals(pilot.salesGoals ?? [], pilot.goalOverrides ?? [])), [pilot.salesGoals, pilot.goalOverrides]);

  return {
    source, canSwitch, canPreview, canPilot: canSwitch, cards,
    sales: source === "meta_pilot" ? (pilot.sales ?? []) : [],   // ยอดขายจริงใช้กับยอดจริงเท่านั้น ห้ามผสมกับข้อมูลจำลอง
    // เป้าที่ทุกหน้าได้รับ = ค่าที่ merge แล้ว (ค่าที่แก้ในหน้าตั้งค่าชนะ) — หน้าอื่นไม่ต้องรู้ว่ามี override
    salesGoals: source === "meta_pilot" ? goals : [],
    connections: source === "meta_pilot" ? pilot.connections : null,
    metaBudgets: source === "meta_pilot" ? (pilot.metaBudgets ?? []) : [],   // งบจริงจาก Meta — โหมดตัวอย่างใช้งบจำลอง (optimize/demoBudgets.js)
    budgetsFailed: source === "meta_pilot" && Boolean(pilot.budgetsFailed), budgetsAt: source === "meta_pilot" ? (pilot.budgetsAt ?? null) : null,
    mockFallback: source === "mock",                   // ยอดใหม่ 62% เป็นค่าจำลอง — ห้ามใช้กับข้อมูลจริง
    pilot: { status, error, mediaStatus: pilot.mediaStatus, mediaFailed: pilot.mediaStatus === "error", loadedAt: pilot.loadedAt, creativesFailed: Boolean(pilot.creativesFailed), salesFailed: Boolean(pilot.salesFailed), goalsFailed: Boolean(pilot.goalsFailed), summary },
    reload: () => session ? loadPilotFacts({ force: true }) : Promise.resolve(EMPTY),
  };
}
