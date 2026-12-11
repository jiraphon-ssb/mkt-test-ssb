/* useAdsData — แหล่งการ์ดแอดของทุกหน้า ads (ภาพรวม · แคมเปญ · Creative)
   Meta Pilot = ยอดจริงจาก ad_daily_facts — เป็นค่าเริ่มของทุกคนที่ล็อกอินจริง · ข้อมูลจำลองเหลือไว้ให้ team_lead สลับดูตอนสาธิต และโหมดเดโม
   ตัวเลือกจำไว้ในเครื่อง (localStorage) · ยอดจริงเก็บใน cache ระดับโมดูล ไม่โหลดซ้ำทุกครั้งที่สลับหน้า
   โหลดค่าแอดเท่าที่หน้าใช้ (ตรวจการโหลด 10 ธ.ค. 69: เดิมทุกหน้าโหลด 200 วัน ~29k แถว ก่อนแสดงอะไรได้)
   — เริ่มที่ "เดือนนี้ + เทียบเดือนก่อน" · หน้าที่ขอช่วงเก่ากว่า (needFrom) โหลดเพิ่มเฉพาะส่วนที่ขาด ระหว่างนั้นหน้านั้นเห็น loading
   ยอดขาย/เป้ายังโหลดทั้งหน้าต่าง (แถวน้อย) · tests/adsFactsLazyLoad.test.jsx + tests/factsCoverage.test.js */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { useAuth } from "../../../foundation/auth/AuthContext.jsx";
import { useApp } from "../useMkt.jsx";
import { factsNeedFrom, isoDay } from "../adsScope.js";
import { adsCardsForSource, adsSourceAccess, factsLoadRange, factsToAdCards, normalizeAdsSource, pilotSummary, withCreativeMedia } from "./adsFacts.js";
import { mergeGoals, mergedGoalRows } from "./goalOverrides.js";

const STORAGE_KEY = "ssb.ads.source";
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

function readSource() {
  try { return window.localStorage.getItem(STORAGE_KEY); } catch { return null; }   // ไม่เคยเลือก = null → ใช้ค่าเริ่มตามสิทธิ์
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
const dayBefore = (iso) => { const [y, m, d] = iso.split("-").map(Number); return isoDay(new Date(y, m - 1, d - 1)); };

/* โหลดส่วนที่ขาด [wanted, factsFrom) แล้วต่อท้าย — ไม่โหลดซ้ำส่วนที่มีแล้ว */
function extendFacts() {
  if (extending) return extending;
  const have = cache.factsFrom;
  if (cache.status !== "ready" || !wanted || !have || wanted >= have) return Promise.resolve(cache);
  const target = wanted;
  publish({ ...cache, extendError: null });
  extending = (async () => {
    let ok = false;
    try {
      const more = await apiClient.ads.facts({ from: target, to: dayBefore(have) });
      // ระหว่างรอ มีการโหลดใหม่ทั้งชุด (force) → ชุดใหม่ครอบแล้ว ไม่ต้องต่อ
      if (cache.factsFrom === have) publish({ ...cache, facts: [...more, ...cache.facts], factsFrom: target });
      ok = true;
    } catch (error) {
      publish({ ...cache, extendError: error });
    } finally {
      extending = null;
    }
    return ok && wanted < cache.factsFrom ? extendFacts() : cache;   // มีหน้าขอเก่ากว่านี้ระหว่างรอ
  })();
  return extending;
}

/** ภาพครีเอทีฟ — โหลดเมื่อมีหน้าที่ใช้ภาพขอ (useAdsData({ media: true })) ครั้งเดียวต่อรอบข้อมูล */
export function loadCreativeMedia() {
  if (mediaInflight) return mediaInflight;
  if (cache.mediaStatus === "ready" || cache.mediaStatus === "error") return Promise.resolve(cache);
  publish({ ...cache, mediaStatus: "loading" });
  mediaInflight = (async () => {
    try {
      const rows = await apiClient.ads.creativeMedia();
      const media = new Map(rows.filter((r) => Array.isArray(r.media_assets)).map((r) => [`${r.connection_id}|${r.external_ad_id}`, r.media_assets]));
      publish({ ...cache, media, mediaStatus: "ready" });
    } catch {
      publish({ ...cache, mediaStatus: "error" });   // ตัวเลขยังถูก — หน้าบอกว่าภาพโหลดไม่สำเร็จ (mediaFailed)
    } finally {
      mediaInflight = null;
    }
    return cache;
  })();
  return mediaInflight;
}

export async function loadPilotFacts({ force = false, from = null } = {}) {
  const today = isoDay(new Date());
  if (from) { const need = clampNeedFrom(from, today); if (!wanted || need < wanted) wanted = need; }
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
  if (!force && cache.status === "ready") return extendFacts();
  publish({ ...cache, status: "loading", error: null });
  inflight = (async () => {
    /* รอหนึ่ง microtask: หลายหน้าที่ mount พร้อมกัน (แถบนำทาง + หน้าที่เปิด) ขอวันแรกใน effect รอบเดียวกัน
       → เริ่มโหลดหลังทุกตัวขอครบ ได้รอบเดียวตั้งแต่วันที่เก่าสุด แทนโหลดสั้นแล้วต่ออีกรอบ */
    await null;
    const start = wanted ?? clampNeedFrom(null, today);
    pendingFrom = start; gaps = [];
    try {
      const range = { from: start, to: today };
      const salesRange = { from: windowFrom(today), to: today };
      /* ภาพครีเอทีฟพัง = ยอดยังดูได้ แต่ต้องไม่หายเงียบ (26 ก.ย.: เห็นจริง รายการขึ้นชิ้นไม่มีภาพและไม่รวมกันโดยไม่มีใครบอก) */
      let creativesFailed = false, salesFailed = false, goalsFailed = false, budgetsFailed = false;   // ยอดขาย/เป้าพังต้องไม่หายเงียบ (ทดสอบละเอียดรอบ 2)
      const [connections, facts, firstFactDate, creatives, sales, salesGoals, goalOverrides, metaBudgets] = await Promise.all([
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
      ]);
      /* ส่วนที่ขาดที่ยิงคู่ขนานไว้: รวมต่อกันจากใหม่ไปเก่า หยุดที่ตัวแรกที่พัง (ห้ามมีรูกลางช่วง) — ที่เหลือ extendFacts ลองอีกรอบ */
      let factsFrom = start, rows = facts;
      for (const gap of gaps) {
        const got = await gap.result;
        if (!got.ok) break;
        rows = [...got.rows, ...rows]; factsFrom = gap.from;
      }
      /* ภาพโหลดแยกและอาจกำลังโหลดอยู่ → คงสถานะเดิม · โหลดใหม่หลังดึงข้อมูล (force) = ภาพเดิมคงไว้ไม่ให้กะพริบ
         แต่ตั้งให้โหลดใหม่ (โฆษณาใหม่จากรอบดึงนี้จะได้มีภาพ) · เคยพัง = ลองใหม่ */
      const mediaStatus = !force || mediaInflight ? cache.mediaStatus : cache.media ? "stale" : "idle";
      /* ส่ง connections ทุก provider — เดิมกรองเหลือ Meta ตรงนี้ ทำให้ค่าแอด Google/ChatGPT ถูกตัดทิ้งก่อนถึงหน้าจอ
         จุดที่ต้องใช้เฉพาะ Meta (หน้าบิล & กระทบยอด) กรองเองที่ปลายทาง */
      publish({ status: "ready", facts: rows, factsFrom, firstFactDate, extendError: null, media: cache.media, mediaStatus, creatives, creativesFailed, salesFailed, goalsFailed, sales, salesGoals, goalOverrides, metaBudgets: metaBudgets ?? [], budgetsFailed, budgetsAt: latestObservedAt(metaBudgets), connections: connections ?? [], error: null, loadedAt: new Date().toISOString() });
    } catch (error) {
      publish({ ...EMPTY, status: "error", error });
    } finally {
      inflight = null; pendingFrom = null; gaps = [];
    }
    return extendFacts();   // ระหว่างโหลด มีหน้าขอช่วงเก่ากว่าที่เริ่มไว้
  })();
  return inflight;
}

/** needFrom = วันแรกที่หน้านี้ต้องใช้ (factsNeedFrom ของตัวกรองหน้า) · ไม่ระบุ = เดือนนี้ + เทียบเดือนก่อน */
export function useAdsData({ needFrom = null, media = false } = {}) {
  const { data } = useApp();
  const { user, demo } = useAuth();
  const [chosen, setChosen] = useState(readSource);
  const { source, canSwitch, canPreview } = adsSourceAccess({ demo, role: user?.role ?? null, stored: chosen });
  const [pilot, setPilot] = useState(cache);

  useEffect(() => { listeners.add(setPilot); return () => { listeners.delete(setPilot); }; }, []);
  const today = isoDay(new Date());
  const need = clampNeedFrom(needFrom, today);
  useEffect(() => { if (source === "meta_pilot") loadPilotFacts({ from: need }); }, [source, need]);
  const wantsMedia = media && source === "meta_pilot" && ["idle", "stale"].includes(pilot.mediaStatus);
  useEffect(() => { if (wantsMedia) loadCreativeMedia(); }, [wantsMedia]);

  const setSource = useCallback((next) => {
    const value = normalizeAdsSource(next);
    setChosen(value);
    try { window.localStorage.setItem(STORAGE_KEY, value); } catch { /* storage ถูกปิด — ใช้ค่าในหน่วยความจำ */ }
  }, []);

  const creatives = useMemo(() => withCreativeMedia(pilot.creatives ?? [], pilot.media, pilot.mediaStatus), [pilot.creatives, pilot.media, pilot.mediaStatus]);
  const realCards = useMemo(() => factsToAdCards(pilot.facts, pilot.connections, { today, creatives }), [pilot.facts, pilot.connections, today, creatives]);
  const cards = useMemo(() => source === "mock" ? data.cards : adsCardsForSource(data.cards, "meta_pilot", realCards), [source, data.cards, realCards]);
  const summary = useMemo(() => pilotSummary(pilot.connections, pilot.facts, { today, firstDate: pilot.firstFactDate }), [pilot, today]);
  /* ข้อมูลยังไม่ครอบช่วงที่หน้านี้ใช้ = ยังโหลด (หรือโหลดส่วนที่ขาดพัง) — ห้ามให้หน้าคิดตัวเลขจากข้อมูลไม่ครบ */
  const covered = pilot.status !== "ready" || (pilot.factsFrom != null && pilot.factsFrom <= need);
  const status = covered ? pilot.status : pilot.extendError ? "error" : "loading";
  const error = covered ? pilot.error : pilot.extendError;
  const goals = useMemo(() => mergedGoalRows(mergeGoals(pilot.salesGoals ?? [], pilot.goalOverrides ?? [])), [pilot.salesGoals, pilot.goalOverrides]);

  return {
    source, setSource, canSwitch, canPreview, canPilot: canSwitch, cards,
    sales: source === "meta_pilot" ? (pilot.sales ?? []) : [],   // ยอดขายจริงใช้กับยอดจริงเท่านั้น ห้ามผสมกับข้อมูลจำลอง
    // เป้าที่ทุกหน้าได้รับ = ค่าที่ merge แล้ว (ค่าที่แก้ในหน้าตั้งค่าชนะ) — หน้าอื่นไม่ต้องรู้ว่ามี override
    salesGoals: source === "meta_pilot" ? goals : [],
    connections: source === "meta_pilot" ? pilot.connections : null,
    metaBudgets: source === "meta_pilot" ? (pilot.metaBudgets ?? []) : [],   // งบจริงจาก Meta — โหมดตัวอย่างใช้งบจำลอง (optimize/demoBudgets.js)
    budgetsFailed: source === "meta_pilot" && Boolean(pilot.budgetsFailed), budgetsAt: source === "meta_pilot" ? (pilot.budgetsAt ?? null) : null,
    mockFallback: source === "mock",                   // ยอดใหม่ 62% เป็นค่าจำลอง — ห้ามใช้กับข้อมูลจริง
    pilot: { status, error, mediaStatus: pilot.mediaStatus, mediaFailed: pilot.mediaStatus === "error", loadedAt: pilot.loadedAt, creativesFailed: Boolean(pilot.creativesFailed), salesFailed: Boolean(pilot.salesFailed), goalsFailed: Boolean(pilot.goalsFailed), summary },
    reload: () => loadPilotFacts({ force: true }),
  };
}
