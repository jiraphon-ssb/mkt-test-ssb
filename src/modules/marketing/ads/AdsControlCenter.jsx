import { fmtMoney, fmtNum } from "../dash/charts/theme.js";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { sourceChips } from "./adsSourceStrip.js";
import { DAILY_RUN_LABEL } from "../../../../supabase/functions/_shared/dailySchedule.js";
import { isoDay } from "../adsScope.js";
import { ArrowLeft, Check, CircleAlert, ExternalLink, KeyRound, Link2, LoaderCircle, Save, Scale } from "lucide-react";
import { apiClient } from "../../../foundation/data/apiClient.js";
import { useAuth } from "../../../foundation/auth/AuthContext.jsx";
import { BrandMark } from "./BrandMark.jsx";
import { Dropdown } from "../ui/Dropdown.jsx";
import { ConfirmDialog } from "../detail/Sheet.jsx";
import { ADS_PROVIDERS, DEFAULT_SOURCE_CONFIG, resultLabelFor, validateAdsConnection } from "./adsConnectorContract.js";
import { ApiKeyDialog } from "./ApiKeyDialog.jsx";
import { DAILY_MISSING_HOURS, DAILY_STALE_HOURS, adsDataHealth, reconciliationRows } from "./adsDataHealth.js";
import { oauthResultMessage, stripOAuthParams } from "./adsOAuthResult.js";
import { applyConnectionResult, applyReconciliation, enabledMappings, latestReconcileByConnection, needsPostScopeReconnect } from "./adsConnectionSync.js";
import { adsErrorText } from "./adsSyncMessages.js";
import { CreativeRulesEditor } from "../creatives/CreativeRulesEditor.jsx";
import { GoalSettingsPanel } from "./GoalSettingsPanel.jsx";
import { incompleteRules, normalizeCreativeRules, ruleTitle } from "../creatives/creativeRules.js";
import { normalizeOptimizeRules } from "../optimize/optimizeRules.js";
import "./adsSettings.css";

/* ช่องทางที่เปิดใช้จริงแล้ว — Google เปิด 8 ต.ค. 69 หลังต่อ Google Ads API ได้ · ChatGPT Ads เปิด 10 ธ.ค. 69 (เชื่อมด้วย API key) */
const READY_SOURCES = new Set(["meta", "google", "openai"]);
const SOURCE_DETAILS = {
  /* ภาษาคนใช้ ไม่ใช่ชื่อ field ของ API (ตรวจรอบ 28 ก.ย.) */
  meta: "ค่าแอด · การแสดงผล · คนทัก",
  google: "ค่าแอด · คนเข้าเว็บ · คอนเวอร์ชัน",
  tiktok: "ค่าแอด · วิดีโอ · Lead",
  shopee: "ค่าแอด · ออเดอร์ · ยอดขาย",
  openai: "ค่าแอด · การแสดงผล · คลิก · ผลลัพธ์ pixel",
};

/* ดึงวันละครั้ง 09:00 — ต่ำกว่า 26/50 ชม. ไม่มีผล (adsDataHealth ยกเป็นขั้นต่ำ) */
const DEFAULT_RULES = {
  staleHours: DAILY_STALE_HOURS,
  missingDataHours: DAILY_MISSING_HOURS,
};

const numberValue = (value) => Math.max(0, Number(value) || 0);
/* ค่าที่ใช้จริง = ค่าหลังยกขั้นต่ำ (adsDataHealth ก็ยกแบบนี้) — ค่าเก่าที่บันทึกไว้ต่ำกว่าขั้นต่ำ (ก่อนมีขั้นต่ำ)
   ต้องเทียบในรูปนี้ ไม่งั้นพิมพ์ค่าเดิมที่เห็นบนจอกลับ หน้ายังว่าแก้ค้าง (บั๊กที่อาร์ตเจอ 10 ธ.ค. 69) */
const withFloors = (rules) => ({
  ...rules,
  staleHours: Math.max(DAILY_STALE_HOURS, Number(rules.staleHours) || 0),
  missingDataHours: Math.max(DAILY_MISSING_HOURS, Number(rules.missingDataHours) || 0),
});

/* รายการช่องทาง (รอบ 2) — ตัวอักษรในกล่องสี (M G T S C) ไม่บอกอะไร ถอดออก · บรรทัดสองบอกสถานะของช่องทางนั้นแทน */
function SourceCard({ source, active, line, onSelect }) {
  return <button type="button" className="acc-source" aria-pressed={active} onClick={onSelect}>
    <strong>{source.name}</strong><small>{line}</small>
  </button>;
}

/* แบ่งกลุ่มแทนป้ายบนทุกการ์ด — ป้ายซ้ำ 5 ใบบอกสิ่งที่หัวกลุ่มบอกได้ครั้งเดียว */
function SourceGroup({ id, title, items, sourceId, setSourceId, lineFor }) {
  return <div className="acc-source-group" role="group" aria-labelledby={id}>
    <h3 id={id}>{title}</h3>
    {items.map((item) => <SourceCard key={item.id} source={item} active={item.id === sourceId} line={lineFor(item)} onSelect={() => setSourceId(item.id)} />)}
  </div>;
}

/* สถานะบัญชีจาก Meta (AdAccount.account_status) — เฉพาะที่ทำให้ตัวเลขใช้ไม่ได้ */
const META_ACCOUNT_STATUS = { 2: "Meta ปิดการใช้งานบัญชีนี้", 3: "บัญชีนี้ค้างชำระใน Meta", 100: "บัญชีนี้กำลังจะถูกปิดใน Meta", 101: "บัญชีนี้ปิดแล้วใน Meta" };
const localeText = (currency, timezone) => [currency, timezone].filter(Boolean).join(" · ");

/* ช่องทางที่เชื่อมด้วย OAuth (redirect ไปหน้าแพลตฟอร์ม) · ช่องทางที่เชื่อมด้วย API key (วาง key ในกล่อง ApiKeyDialog)
   ทั้งสองแบบได้ authorization + รายการบัญชีจาก ads-oauth-status เหมือนกัน → ใช้ตัวเลือกบัญชี/ลูปบันทึกชุดเดียว (LINKED_PROVIDERS) */
const OAUTH_PROVIDERS = new Set(["meta", "google"]);
const KEY_PROVIDERS = new Set(["openai"]);
const LINKED_PROVIDERS = new Set([...OAUTH_PROVIDERS, ...KEY_PROVIDERS]);
const PROVIDER_NAME = Object.fromEntries(ADS_PROVIDERS.map((item) => [item.id, item.name]));
/* ช่องทางที่มีชุดเหตุการณ์ผลลัพธ์เป็นภาษาคนแล้ว — ที่เหลือ (Google ฯลฯ) โชว์ชื่อเหตุการณ์ตามเดิม ไม่ให้ตัวเลือกกลายเป็น "ผลลัพธ์" ซ้ำกันทุกอัน */
const LABELLED_RESULTS = new Set(["meta", "openai"]);
/* ChatGPT Ads ไม่ให้เลือก attribution — OpenAI รายงานตามหน้าต่างเดียวนี้ (spec 2026-12-10) */
const FIXED_ATTRIBUTION = { openai: "คลิก 30 วัน + เห็น 1 วัน" };
/* ช่องพิมพ์รหัสบัญชีเอง — รหัส ChatGPT Ads ขึ้นต้น adacct_ (accountPrefix ว่าง จึงได้ "000000000" ที่ชวนกรอกผิด) */
const ACCOUNT_PLACEHOLDER = { openai: "adacct_…" };

/* FILE_CONNECTION_EXISTS: ปุ่ม "ใช้ key นี้แทนบัญชีแบบไฟล์เดิม" · แถวไฟล์มากกว่า 1 = เลือกก่อน ไม่เดาให้ (spec: ผิดแล้วสองแถวถูกบวกกัน) */
function ReplaceFileAction({ provider, brand, candidates, labels, onReplace }) {
  const [picked, setPicked] = useState(candidates.length === 1 ? candidates[0] : "");
  return <span className="acc-replace">
    {candidates.length > 1 && <Dropdown className="acc-replace-dd" ariaLabel={`บัญชีแบบไฟล์ที่จะแทน ${brand.name}`} placeholder="เลือกบัญชีแบบไฟล์"
      value={picked} onChange={setPicked}
      options={candidates.map((id) => [id, <span key={id} className="acc-pick"><b>{labels?.[id]?.name || id}</b>{labels?.[id]?.accountId && <small>{labels[id].accountId}</small>}</span>])} />}
    <button type="button" disabled={!picked} onClick={() => onReplace(brand.id, picked)}>{provider === "google" ? "เชื่อม API ต่อจากไฟล์เดิม" : "ใช้ key นี้แทนบัญชีแบบไฟล์เดิม"}</button>
  </span>;
}

function Connections({ brands, config, setConfig, toast, isLead, conflicts = {}, conflictLabels = {}, onReplaceFile }) {
  const [sourceId, setSourceId] = useState("meta");
  const [oauth, setOauth] = useState({ loading: true, authorizations: [], accounts: [], teamAccounts: [], error: null });
  const source = ADS_PROVIDERS.find((item) => item.id === sourceId);
  const mappings = config.mappings?.[sourceId] ?? {};
  const sourceConfig = { ...DEFAULT_SOURCE_CONFIG, ...(config.sources?.[sourceId] ?? {}) };
  const updateSource = (patch) => setConfig((current) => ({
    ...current, sources: { ...current.sources, [sourceId]: { ...sourceConfig, ...patch } },
  }));
  const updateMapping = (brandId, patch) => setConfig((current) => ({
    ...current,
    mappings: { ...current.mappings, [sourceId]: { ...mappings, [brandId]: { ...mappings[brandId], ...patch } } },
  }));

  /* โหลดสถานะของ provider ที่เลือกอยู่ — เดิมล็อกไว้ที่ meta ตายตัว พอเพิ่ม Google แล้วจะอ่านสถานะผิดบัญชี */
  /* คำตอบที่ไม่ใช่ของคำขอล่าสุดต้องทิ้ง — เคยเกิดจริง 8 ต.ค. 69: เปิดหน้า (ขอสถานะ Meta) แล้วกดการ์ด Google
     คำตอบของ Meta กลับมาช้ากว่าของ Google เลยเขียนทับ การ์ด Google ขึ้น "เชื่อมแล้ว 8 บัญชี" ทั้งที่ไม่เคยเชื่อม
     และปุ่ม "ยกเลิก" ใต้การ์ดนั้นจะไปยกเลิกการเชื่อม Meta
     สลับช่องทางแล้วล้างสถานะเดิมทันที ไม่โชว์ของช่องทางก่อนหน้าระหว่างรอ */
  const oauthRequest = useRef(0);
  const loadOAuth = async (provider = sourceId) => {
    const requestId = ++oauthRequest.current;
    setOauth({ loading: true, authorizations: [], accounts: [], teamAccounts: [], error: null });
    try {
      const result = await apiClient.ads.oauthStatus(provider);
      if (requestId !== oauthRequest.current) return;
      setOauth({ loading: false, authorizations: result.authorizations, accounts: result.accounts, teamAccounts: result.teamAccounts, error: null });
    } catch (error) {
      if (requestId !== oauthRequest.current) return;
      setOauth({ loading: false, authorizations: [], accounts: [], teamAccounts: [], error: adsErrorText(error, `ตรวจสถานะการเชื่อม ${PROVIDER_NAME[provider] ?? provider} ไม่สำเร็จ`) });
    }
  };
  useEffect(() => { if (LINKED_PROVIDERS.has(sourceId)) loadOAuth(sourceId); }, [sourceId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const keySource = KEY_PROVIDERS.has(sourceId);
  const [askKey, setAskKey] = useState(false);
  const connectProvider = async () => {
    if (keySource) { setAskKey(true); return; }   // API key: วางในกล่อง ไม่ redirect
    try {
      const returnTo = `${window.location.pathname}?panel=settings&tab=sources`;
      window.location.assign(await apiClient.ads.startOAuth(sourceId, returnTo));
    } catch (error) { toast?.(adsErrorText(error, `เริ่มเชื่อม ${source.name} ไม่สำเร็จ`), "bad"); }
  };
  /* กล่องยืนยันตัดการเชื่อม: { id, name } — OAuth ตัดทั้งการเชื่อม (authorization แรกตามเดิม) · API key ตัดทีละบัญชี (I4: 1 key = 1 บัญชีแอด) */
  const [askDisconnect, setAskDisconnect] = useState(null);
  const disconnectAuthorization = async (authorizationId) => {
    if (!authorizationId) return;
    try {
      // API key ไม่มีสิทธิ์ให้เพิกถอนที่ฝั่งแพลตฟอร์ม — ระบบลบ key ที่เก็บไว้เท่านั้น (คนใช้ลบ key ใน Ads Manager เอง)
      await apiClient.ads.disconnectOAuth(authorizationId, !keySource);
      await loadOAuth(sourceId);
      toast?.(`ยกเลิกการเชื่อมต่อ ${source.name} แล้ว`, "ok");
    } catch (error) { toast?.(adsErrorText(error, "ยกเลิกการเชื่อมต่อไม่สำเร็จ"), "bad"); }
  };
  const providerConnected = oauth.authorizations.some((item) => item.status === "connected");
  /* บัญชีที่เชื่อมด้วย key (key ละบัญชี) — ชื่อ/รหัสจากรายการบัญชีของการเชื่อมนั้น ไม่มีก็ใช้ที่ authorization จำไว้ */
  const keyAccounts = keySource ? oauth.authorizations.filter((item) => item.status === "connected").map((item) => {
    const found = oauth.accounts.find((account) => account.authorization_id === item.id);
    const accountId = found?.external_account_id ?? item.provider_user_id ?? null;
    return { id: item.id, name: found?.account_name || item.provider_user_name || accountId || source.name, accountId };
  }) : [];
  /* key ถูกเก็บแล้ว = โหลดสถานะใหม่ทันที ไม่ว่ากล่องจะปิดทางไหน (I2) · ถ้าสลับไปช่องทางอื่นแล้ว ไม่เขียนทับการ์ดที่เปิดอยู่ */
  const currentSource = useRef(sourceId);
  currentSource.current = sourceId;
  const keyDialogOpen = useRef(false);
  keyDialogOpen.current = askKey;
  const keyStored = (provider, account) => {
    if (currentSource.current === provider) loadOAuth(provider);
    // ปิดกล่องไปก่อนคำตอบมา = ไม่เห็นหน้าสำเร็จ — บอกด้วย toast แทน
    if (!keyDialogOpen.current) toast?.(`เชื่อม ${PROVIDER_NAME[provider] ?? provider} แล้ว${account?.name ? ` · ${account.name}` : ""} · เลือกบัญชีให้แบรนด์ในตารางแล้วกดบันทึก`, "ok");
  };
  const oauthSource = LINKED_PROVIDERS.has(sourceId);
  /* คำในแถวที่อ้างถึงแพลตฟอร์ม — เดิมเขียน "Meta" ตายตัว ซึ่งผิดเมื่อเลือก ChatGPT Ads / Google */
  const platformName = sourceId === "meta" ? "Meta" : source.name;
  /* team_lead ผูกบัญชีที่สมาชิกคนไหนเชื่อมไว้ก็ได้ · สมาชิกเห็นเฉพาะบัญชีจาก Meta ของตัวเอง
     บัญชีเดียวกันมาจากหลายคนได้ (ต่างคนต่างเชื่อม) — รายการเลือกต้องไม่ซ้ำ */
  const mappable = [...new Map((isLead ? oauth.teamAccounts : oauth.accounts).map((account) => [account.external_account_id, account])).values()];
  const accountById = new Map(mappable.map((account) => [account.external_account_id, account]));
  const canPick = isLead && oauthSource && mappable.length > 0;
  const lineFor = (item) => {
    if (!READY_SOURCES.has(item.id)) return "ยังไม่เปิดเชื่อม";
    const n = Object.values(config.mappings?.[item.id] ?? {}).filter((row) => row?.enabled && row.accountId).length;
    return n ? `ดึงข้อมูล ${n} แบรนด์` : "ยังไม่ผูกแบรนด์";
  };
  /* ใครใช้บัญชีไหน — บัญชีเดียวผูกสองแบรนด์ = ค่าแอดนับซ้ำสองที่ */
  const usedBy = new Map();
  for (const brand of brands) {
    const id = mappings[brand.id]?.accountId;
    if (id) usedBy.set(id, [...(usedBy.get(id) ?? []), brand.name]);
  }
  const rows = brands.map((brand) => {
    const row = mappings[brand.id] ?? {};
    const account = accountById.get(row.accountId);
    const currency = row.currency ?? sourceConfig.currency, timezone = row.timezone ?? sourceConfig.timezone;
    const fromMeta = account && (account.currency || account.timezone) ? { currency: account.currency ?? currency, timezone: account.timezone ?? timezone } : null;
    const mismatch = Boolean(fromMeta && (fromMeta.currency !== currency || fromMeta.timezone !== timezone));
    const issues = [];
    const others = (usedBy.get(row.accountId) ?? []).filter((name) => name !== brand.name);
    if (others.length) issues.push({ tone: "warn", text: `บัญชีนี้ผูกกับ ${others.join(", ")} ด้วย — ค่าแอดจะถูกนับซ้ำ` });
    if (oauthSource && !oauth.loading && mappable.length && row.accountId && !account) issues.push({ tone: "warn", text: "ไม่พบบัญชีนี้ในที่เชื่อมไว้ — เลือกใหม่จากรายการ" });
    if (sourceId === "meta" && META_ACCOUNT_STATUS[account?.account_status]) issues.push({ tone: "bad", text: META_ACCOUNT_STATUS[account.account_status] });
    if (mismatch) issues.push({ tone: "warn", text: `ตั้งไว้ ${localeText(currency, timezone)} · ${platformName} ใช้ ${localeText(fromMeta.currency, fromMeta.timezone)}`, fix: fromMeta });
    if (row.enabled) {
      const check = validateAdsConnection(sourceId, { ...row, timezone, currency });
      if (!check.ok) issues.push({ tone: "bad", text: `ยังดึงไม่ได้: ${check.errors.join(" · ")}` });
    }
    const candidates = row.connectionError === "FILE_CONNECTION_EXISTS" ? conflicts[sourceId]?.[brand.id] ?? [] : [];
    if (row.connectionError) issues.push({ tone: "bad", text: adsErrorText(row.connectionError), alert: true, replace: candidates.length ? candidates : null });
    return { brand, row, account, currency, timezone, fromMeta, mismatch, issues };
  });
  const enabledCount = rows.filter((r) => r.row.enabled && r.row.accountId).length;
  const issueCount = rows.filter((r) => r.issues.length).length;
  const pickAccount = (brand, row, accountId) => {
    const found = accountById.get(accountId);
    updateMapping(brand.id, {
      accountId, authorizationId: found?.authorization_id ?? row.authorizationId, oauthStatus: found ? "connected" : row.oauthStatus,
      accountName: found?.account_name ?? row.accountName,
      /* เงิน/เวลาตามบัญชีใน Meta — เดิมให้เลือกเองทุกแถว เลือก THB ทั้งที่บัญชีจ่าย USD ได้ */
      ...(found?.currency ? { currency: found.currency } : {}), ...(found?.timezone ? { timezone: found.timezone } : {}),
    });
  };
  const resultLabel = (event) => (LABELLED_RESULTS.has(source.id) ? resultLabelFor(source.id, event) : event);
  const attributionLabel = { platform_default: "ตามแพลตฟอร์ม", "7d_click_1d_view": "7d click / 1d view", "1d_click": "1d click" };
  const fixedAttribution = FIXED_ATTRIBUTION[sourceId] ?? null;

  const connection = oauthSource ? <div className={`acc-oauth ${providerConnected ? "connected" : ""}`}>
    <span className="acc-oauth-copy">
      <strong>{oauth.loading ? <><LoaderCircle className="spin" size={14} aria-hidden="true" /> กำลังตรวจสถานะ…</> : providerConnected ? `เชื่อม ${source.name} แล้ว` : `ยังไม่ได้เชื่อม ${source.name}`}</strong>
      <small>{oauth.error ? oauth.error : keySource && providerConnected ? `${keyAccounts.length} บัญชี · ระบบใช้ key อ่านรายงานอย่างเดียว` : providerConnected ? `เข้าถึง ${oauth.accounts.length} บัญชี${isLead && oauth.teamAccounts.length ? ` · ทั้งทีม ${oauth.teamAccounts.length}` : ""} · อ่านรายงานอย่างเดียว` : isLead && oauth.teamAccounts.length ? `สมาชิกเชื่อมไว้แล้ว ${oauth.teamAccounts.length} บัญชี · เชื่อมของคุณเพิ่มได้` : keySource ? "ระบบใช้ key อ่านรายงานอย่างเดียว · ไม่แก้โฆษณาหรืองบ" : sourceId === "google" ? "ระบบอ่านรายงานเท่านั้น · สิทธิ์ที่ Google ให้ขึ้นกับบทบาทในบัญชี" : "อ่านรายงานอย่างเดียว · แก้โฆษณาหรืองบไม่ได้"}</small>
    </span>
    {/* API key: ปุ่มวาง key อยู่ตลอด (เพิ่มบัญชีของแบรนด์อื่น / หมุน key ทับของเดิม) — ตัดการเชื่อมอยู่ที่รายการบัญชีข้างล่าง */}
    {!oauth.loading && (keySource
      ? <button type="button" className="acc-oauth-connect" onClick={connectProvider}><KeyRound size={14} aria-hidden="true" /> {providerConnected ? "เพิ่มหรือเปลี่ยน key" : "เชื่อมด้วย API key"}</button>
      : providerConnected
        ? <button type="button" className="acc-oauth-disconnect" onClick={() => setAskDisconnect({ id: oauth.authorizations[0]?.id, name: null })}>ตัดการเชื่อม</button>
        : <button type="button" className="acc-oauth-connect" onClick={connectProvider}><Link2 size={14} aria-hidden="true" /> เชื่อมบัญชี</button>)}
  </div> : <p className="acc-oauth acc-oauth--off">ยังไม่เปิดเชื่อมต่อแพลตฟอร์มนี้ · บันทึกการจับคู่เตรียมไว้ได้</p>;

  return <div className="acc-connection-layout">
    <nav className="acc-source-list" aria-label="แหล่งข้อมูลโฆษณา">
      <SourceGroup id="acc-src-ready" title="เชื่อมได้แล้ว" items={ADS_PROVIDERS.filter((item) => READY_SOURCES.has(item.id))} sourceId={sourceId} setSourceId={setSourceId} lineFor={lineFor} />
      <SourceGroup id="acc-src-next" title="ลำดับถัดไป" items={ADS_PROVIDERS.filter((item) => !READY_SOURCES.has(item.id))} sourceId={sourceId} setSourceId={setSourceId} lineFor={lineFor} />
    </nav>
    <section className="acc-conn-panel" aria-labelledby="acc-conn-title">
      <header className="acc-conn-head">
        <div><h2 id="acc-conn-title">{source.name}</h2><p>{READY_SOURCES.has(sourceId) ? `ดึง${SOURCE_DETAILS[sourceId]} วันละครั้ง ${DAILY_RUN_LABEL} น.` : SOURCE_DETAILS[sourceId]}</p></div>
        {connection}
      </header>
      {keySource && !oauth.loading && keyAccounts.length > 0 && <ul className="acc-keys" aria-label={`บัญชี ${source.name} ที่เชื่อมด้วย key`}>
        {keyAccounts.map((item) => <li key={item.id}>
          <span className="acc-keys-name"><b>{item.name}</b>{item.accountId && item.accountId !== item.name && <small>{item.accountId}</small>}</span>
          <button type="button" className="acc-oauth-disconnect" aria-label={`ตัดการเชื่อม ${item.name}`}
            onClick={() => setAskDisconnect({ id: item.id, name: item.name })}>ตัดการเชื่อม</button>
        </li>)}
      </ul>}
      {sourceId === "meta" && !oauth.loading && needsPostScopeReconnect(oauth.authorizations) && <div className="acc-callout acc-callout--action" role="status"><CircleAlert size={17} /><span><b>เชื่อม Meta ใหม่อีกครั้งเพื่อแสดงภาพโฆษณาจริง</b> · โฆษณาแบบบูสต์โพสต์เพจต้องใช้สิทธิ์อ่านเพจ (อ่านอย่างเดียว) ตอนนี้การ์ดจึงเป็นรูปโปรไฟล์เพจ · ตอนเชื่อม ให้กดยืนยันสิทธิ์เพจทุกเพจที่ยิงแอด และยืนยัน Business ที่เป็นเจ้าของเพจด้วย (เพจใต้ Business Manager ไม่โผล่ถ้าไม่ยืนยัน)</span><button type="button" className="acc-oauth-connect" onClick={connectProvider}><Link2 size={14} /> เชื่อมใหม่</button></div>}
      {!isLead && <p className="acc-note">หัวหน้าทีมเป็นคนผูกบัญชีกับแบรนด์ · คุณเชื่อม {source.name} ของตัวเองด้านบนได้ แล้วแจ้งหัวหน้าทีมว่าเชื่อมบัญชีไหนไว้</p>}

      <table className="acc-map">
        <caption>{enabledCount ? `ดึงข้อมูล ${enabledCount} จาก ${brands.length} แบรนด์` : "ยังไม่ได้เลือกบัญชีไหนให้ดึงข้อมูล"}{issueCount ? <span className="acc-map-issues"> · {issueCount} แบรนด์ต้องแก้</span> : null}</caption>
        <thead><tr><th scope="col">แบรนด์</th><th scope="col">บัญชีโฆษณา</th><th scope="col">เงิน · เวลา</th><th scope="col">ดึงข้อมูล</th></tr></thead>
        <tbody>{rows.map(({ brand, row, account, currency, timezone, fromMeta, mismatch, issues }) => <tr key={brand.id} aria-label={brand.name} className={`acc-mapping-row${row.enabled ? "" : " is-off"}${issues.length ? " has-issue" : ""}`}>
          <th scope="row"><span className="acc-brand-cell"><BrandMark brand={brand} size={28} /><span>{brand.name}</span></span></th>
          <td className="acc-account-cell">
            {canPick
              ? <Dropdown className="dd--block acc-pick-dd" ariaLabel={`บัญชีโฆษณา ${brand.name}`} placeholder="เลือกบัญชี" value={row.accountId ?? ""}
                  onChange={(value) => pickAccount(brand, row, value)}
                  options={[
                    ["", <span key="none" className="acc-pick acc-pick--none">ไม่ผูกบัญชี</span>],
                    ...(row.accountId && !account ? [[row.accountId, <span key="lost" className="acc-pick"><b>{row.accountId}</b><small>ไม่พบในบัญชีที่เชื่อม</small></span>]] : []),
                    ...mappable.map((a) => {
                      const taken = (usedBy.get(a.external_account_id) ?? []).filter((name) => name !== brand.name);
                      return [a.external_account_id, <span key={a.external_account_id} className="acc-pick"><b>{a.account_name || a.external_account_id}</b><small>{a.external_account_id}</small>{(a.connected_by || taken.length > 0) && <em className="acc-pick-meta">{[a.connected_by && `เชื่อมโดย ${a.connected_by}`, taken.length && `ใช้กับ ${taken.join(", ")}`].filter(Boolean).join(" · ")}</em>}</span>];
                    }),
                  ]} />
              : isLead
                ? <input className="acc-id-input" aria-label={`รหัสบัญชี ${brand.name}`} value={row.accountId ?? ""} placeholder={ACCOUNT_PLACEHOLDER[sourceId] ?? `${source.accountPrefix}000000000`} onChange={(event) => pickAccount(brand, row, event.target.value)} />
                : <span className="acc-pick">{row.accountId ? <><b>{account?.account_name || row.accountName || row.accountId}</b><small>{row.accountId}</small></> : <small>ยังไม่ผูกบัญชี</small>}</span>}
            {issues.length > 0 && <ul className="acc-issues">{issues.map((issue) => <li key={issue.text} className={issue.tone}>
              {/* role=alert เฉพาะข้อความ — ปุ่มแก้อยู่นอก live region (ไม่ให้ตัวอ่านหน้าจออ่านชื่อปุ่มเป็นส่วนของคำเตือน) */}
              {issue.alert ? <span role="alert">{issue.text}</span> : issue.text}
              {issue.fix && isLead && <button type="button" onClick={() => updateMapping(brand.id, issue.fix)}>ใช้ค่าจาก {platformName}</button>}
              {issue.replace && isLead && onReplaceFile && <ReplaceFileAction provider={sourceId} key={issue.replace.join()} brand={brand} candidates={issue.replace} labels={conflictLabels} onReplace={(brandId, connectionId) => onReplaceFile(sourceId, brandId, connectionId)} />}</li>)}</ul>}
          </td>
          <td className="acc-locale">
            {fromMeta && !mismatch
              ? <span title={`ตามบัญชีใน ${source.name}`}>{localeText(fromMeta.currency, fromMeta.timezone)}</span>
              : !account && isLead
                ? <span className="acc-locale-pick"><Dropdown className="dd--block" ariaLabel={`Currency ${brand.name}`} options={[["THB", "THB"], ["USD", "USD"]]} value={currency} onChange={(value) => updateMapping(brand.id, { currency: value })} /><Dropdown className="dd--block" ariaLabel={`Timezone ${brand.name}`} options={[["Asia/Bangkok", "Asia/Bangkok"], ["UTC", "UTC"]]} value={timezone} onChange={(value) => updateMapping(brand.id, { timezone: value })} /></span>
                : <span>{localeText(currency, timezone)}</span>}
          </td>
          <td className="acc-fetch"><label className="acc-switch"><input type="checkbox" disabled={!isLead} checked={Boolean(row.enabled)} onChange={(event) => updateMapping(brand.id, { enabled: event.target.checked })} /><span className="ads-sr-only">ดึงข้อมูล {brand.name}</span></label></td>
        </tr>)}</tbody>
      </table>

      <details className="acc-source-options"><summary><span>ตั้งค่าการดึง</span><small>ย้อนหลัง {sourceConfig.backfillDays} วัน · Attribution {fixedAttribution ?? attributionLabel[sourceConfig.attribution] ?? sourceConfig.attribution} · วัดผลจาก{resultLabel(sourceConfig.leadEvent ?? source.leadEvents[0])}</small></summary><div className="acc-source-config">
        <label><span>ย้อนหลัง</span><Dropdown className="dd--block" ariaLabel="ย้อนหลัง" options={[["30", "30 วัน"], ["90", "90 วัน"], ["180", "180 วัน"]]} value={String(sourceConfig.backfillDays)} onChange={(value) => updateSource({ backfillDays: Number(value) })} /></label>
        {fixedAttribution
          ? <div className="acc-fixed-field"><span>Attribution</span><b>{fixedAttribution}</b><small>ตามที่ {source.name} รายงาน · เปลี่ยนไม่ได้</small></div>
          : <label><span>Attribution</span><Dropdown className="dd--block" ariaLabel="Attribution" options={Object.entries(attributionLabel)} value={sourceConfig.attribution} onChange={(value) => updateSource({ attribution: value })} /></label>}
        <label><span>ผลลัพธ์ที่ใช้วัด</span><Dropdown className="dd--block" ariaLabel="ผลลัพธ์ที่ใช้วัด" options={source.leadEvents.map((event) => [event, resultLabel(event)])} value={sourceConfig.leadEvent ?? source.leadEvents[0]} onChange={(value) => updateSource({ leadEvent: value })} /></label>
        <p className="acc-source-foot">ดึงอัตโนมัติวันละครั้ง {DAILY_RUN_LABEL} น. (เวลาไทย) · กดดึงเองได้ที่หน้า Sync · <a href={source.doc} target="_blank" rel="noreferrer">เอกสาร API ของ {source.name} <ExternalLink size={12} aria-hidden="true" /></a></p>
      </div></details>
    </section>
    {askDisconnect && <ConfirmDialog options={{
      title: askDisconnect.name ? `ตัดการเชื่อม ${askDisconnect.name}?` : `ตัดการเชื่อม ${source.name}?`,
      message: keySource
        ? "ระบบจะลบ key ที่เก็บไว้และหยุดดึงค่าแอดของบัญชีนี้ · ถ้าไม่ใช้ key นี้แล้วให้ลบใน Ads Manager ด้วย"
        : `ระบบจะเพิกถอนสิทธิ์อ่านรายงานที่ให้ไว้กับ ${source.name} และดึงค่าแอดจาก ${oauth.accounts.length} บัญชีในการเชื่อมนี้ไม่ได้จนกว่าจะเชื่อมใหม่ · การจับคู่แบรนด์ในหน้านี้ยังอยู่`,
      confirmLabel: `ตัดการเชื่อม ${source.name}`, cancelLabel: "ยกเลิก", danger: true,
    }} onResolve={(ok) => { const target = askDisconnect; setAskDisconnect(null); if (ok) disconnectAuthorization(target.id); }} />}
    {askKey && <ApiKeyDialog providerName={source.name}
      connectFn={(key) => apiClient.ads.connectKey(sourceId, key)}
      onKeyStored={(account) => keyStored(sourceId, account)}
      onClose={() => setAskKey(false)}
      onConnected={(account) => {
        setAskKey(false);
        toast?.(`เชื่อม ${source.name} แล้ว${account?.name ? ` · ${account.name}` : ""} · เลือกบัญชีให้แบรนด์ในตารางแล้วกดบันทึก`, "ok");
      }} />}
  </div>;
}

/* ความสดของข้อมูลรายช่องทาง (รอบ 3) — เฉพาะช่องทางที่เชื่อมจริงได้แถวของตัวเอง
   ช่องทางที่ยังไม่เชื่อมรวมเป็นบรรทัดเดียว (เดิม "ข้อมูลจำลอง · ยังไม่ได้เชื่อมบัญชีจริง" ซ้ำ 4 แถว)
   ไม่มีป้ายสถานะรวมมุมกล่อง — หัวหน้าบอกแล้ว */
function HealthSummary({ config }) {
  const health = adsDataHealth(config);
  const real = health.sources.filter((source) => source.state !== "mock");
  const mock = health.sources.filter((source) => source.state === "mock");
  return <section className="acc-block" aria-labelledby="acc-fresh-title">
    <header className="acc-block-head"><div><h2 id="acc-fresh-title">ความสดของข้อมูล</h2><p>ดึงวันละครั้ง {DAILY_RUN_LABEL} น. · เกณฑ์ล่าช้า/ขาดหายตั้งที่แท็บกฎ</p></div></header>
    {real.length > 0 && <ul className="acc-health-list" aria-label="สถานะข้อมูลแต่ละช่องทาง">{real.map((source) => <li key={source.provider}>
      <span>{source.name}</span><span className={`acc-state ${STATE_TONE[source.state] ?? "idle"}`}>{source.label}</span><small>{source.detail}</small></li>)}</ul>}
    {mock.length > 0 && <p className="acc-health-mock">{mock.map((source) => source.name).join(" · ")} ยังไม่เชื่อม — ใช้ข้อมูลจำลอง</p>}
  </section>;
}
const STATE_TONE = { healthy: "ok", stale: "warn", syncing: "warn", waiting: "warn", unverified: "warn", missing: "bad", error: "bad" };

/* เฉพาะกฎที่โค้ดใช้จริง: ล่าช้า/ขาดหาย (adsDataHealth) · ผลต่างยอด (ads-reconcile)
   pace · เพดานเกินงบ · ROAS ต่ำต่อเนื่อง เคยมีช่องแต่ไม่มีโค้ดไหนอ่าน — ถอดออก 17 ก.ย. (ค่าเดิมใน settings ยังอยู่ ไม่กระทบ) */
const RULE_FIELDS = [
  ["staleHours", "ข้อมูลเริ่มล่าช้า", "ชม.", `ไม่มีข้อมูลใหม่นานเกินนี้ = ล่าช้า · ต่ำสุด ${DAILY_STALE_HOURS} ชม. เพราะดึงวันละครั้ง`, DAILY_STALE_HOURS],
  ["missingDataHours", "ข้อมูลขาดหาย", "ชม.", `นานเกินนี้ = ข้อมูลขาด · ต่ำสุด ${DAILY_MISSING_HOURS} ชม.`, DAILY_MISSING_HOURS],
  ["reconciliationTolerance", "ผลต่างยอดที่ยอมรับ", "%", "ค่าแอดในระบบกับในแพลตฟอร์มต่างกันได้ไม่เกินนี้ (ใช้ในแท็บตรวจยอด)"],
];

/* แท็บกฎ (รอบ 3) — ถอดกล่อง "กฎที่ระบบต้องรักษา" (รายการตายตัว ไม่มีใครแก้/ทำอะไรกับมันได้)
   ช่องกรอกมีหน่วยอยู่ในกล่อง (เดิม "ชม." ล้นออกนอกการ์ด) · กล่องเดียวต่อเรื่อง */
/* เกณฑ์ Optimize (11 ธ.ค.) — หน้า Optimize แอด + หน้าแคมเปญใช้ชุดเดียวกัน · % เก็บเป็นสัดส่วน แสดงเป็นเลขเต็ม
   [key, ชื่อ, หน่วย, คำอธิบาย, scale (100 = แสดงเป็น %)] */
const OPTIMIZE_FIELDS = [
  ["increaseBelow", "เพิ่มงบเมื่อต้นทุนไม่เกิน", "เท่า", "ของต้นทุนต่อผลลัพธ์เฉลี่ยแบรนด์ (0.3–1)", 1],
  ["decreaseAbove", "ลดงบเมื่อแพงกว่าเฉลี่ย", "เท่า", "ตั้งแต่กี่เท่าของเฉลี่ยแบรนด์ (1.1–5)", 1],
  ["pauseAbove", "ปิดเมื่อแพงกว่าเฉลี่ย", "เท่า", "ต้องมากกว่าเกณฑ์ลดงบ ไม่งั้นใช้ค่าเริ่ม", 1],
  ["increaseStep", "เพิ่มงบครั้งละ", "%", "ปัดขึ้นหลักสิบบาท (5–50%)", 100],
  ["decreaseStep", "ลดงบครั้งละ", "%", "ปัดลงหลักสิบบาท (5–50%)", 100],
  ["minUtilization", "เพิ่มได้เมื่อใช้งบถึง", "%", "ใช้งบต่อวันไม่ถึงนี้ เพิ่มงบไม่ช่วย (50–100%)", 100],
  ["minDailyBudget", "งบต่อวันขั้นต่ำ", "บาท", "ลดงบไม่ต่ำกว่านี้ — ขั้นต่ำของบัญชี Meta", 1],
];
const shownRule = (value, scale) => (value === "" || value == null ? "" : Math.round(Number(value) * scale * 100) / 100);

function OptimizeRulesEditor({ rules, setRules, disabled }) {
  return <section className="acc-block" aria-labelledby="acc-opt-title">
    <header className="acc-block-head"><div><h2 id="acc-opt-title">เกณฑ์ Optimize</h2><p>เกณฑ์เดิมสำหรับประเมินงบ Meta · คิว Optimize แอดใช้เกณฑ์ตรวจส่วนตัวในหน้าแคมเปญ</p></div></header>
    <div className="acc-rule-list">{OPTIMIZE_FIELDS.map(([key, label, unit, help, scale]) => <label className="acc-rule" key={key}>
      <span><strong>{label}</strong><small>{help}</small></span>
      <span className="acc-input-unit"><input type="number" min={0} step={scale === 100 ? 1 : 0.05} disabled={disabled} value={shownRule(rules[key], scale)}
        onChange={(e) => { const raw = e.target.value; setRules((current) => ({ ...current, [key]: raw === "" ? "" : Number(raw) / scale })); }} /><b>{unit}</b></span>
    </label>)}</div>
  </section>;
}

function Rules({ rules, setRules, creativeRules, setCreativeRules, optimizeRules, setOptimizeRules, brands, isLead }) {
  return <div className="acc-stack">
    <section className="acc-block" aria-labelledby="acc-rules-title">
      <header className="acc-block-head"><div><h2 id="acc-rules-title">เกณฑ์ข้อมูล</h2><p>ใช้ตัดสินป้ายสถานะข้อมูลทุกหน้า และผลตรวจยอด</p></div></header>
      <div className="acc-rule-list">{RULE_FIELDS.map(([key, label, unit, help, floor = 0]) => <label className="acc-rule" key={key}>
        <span><strong>{label}</strong><small>{help}</small></span>
        <span className="acc-input-unit"><input type="number" min={floor} disabled={!isLead} value={Math.max(floor, Number(rules[key]) || 0)} onChange={(e) => setRules((current) => ({ ...current, [key]: numberValue(e.target.value) }))} /><b>{unit}</b></span>
      </label>)}</div>
    </section>
    <OptimizeRulesEditor rules={optimizeRules} setRules={setOptimizeRules} disabled={!isLead} />
    <CreativeRulesEditor rules={creativeRules} setRules={setCreativeRules} brands={brands} disabled={!isLead} />
  </div>;
}

const money = (value) => fmtMoney(value);
const pctText = (check) => check.diffPct == null ? "เทียบไม่ได้" : `${fmtNum(check.diffPct, 2)}%`;
/** สถานะต่อบัญชี: คำ + โทน (จุดสี) */
const reconState = (row) => row.ready ? ["ok", "ใช้ได้"]
  : !row.mappingValid ? ["warn", "จับคู่ไม่ครบ"]
    : !row.connected ? ["idle", "รอเชื่อมบัญชี"]
      : row.checks.some((check) => check.status === "failed") ? ["bad", "ยอดไม่ตรง"] : ["idle", "รอตรวจยอด"];

function Reconciliation({ config, brands, toast, isLead }) {
  /* ผลจริงจากฐาน (run โหมด reconcile + สถานะ connection) ทับ config ใน state — โหมดเดโมใช้ config เดิม */
  const { demo } = useAuth();
  const [live, setLive] = useState({ connections: null, runs: [] });
  const [checking, setChecking] = useState(false);
  const loadLive = async () => {
    try {
      const [connections, runs] = await Promise.all([apiClient.ads.connections(), apiClient.ads.reconciliations()]);
      setLive({ connections: connections.filter((c) => c.provider === "meta"), runs: runs ?? [] });
    } catch { /* เดโม/ยังไม่ deploy — ใช้ค่าใน settings ตามเดิม */ }
  };
  useEffect(() => { if (!demo) loadLive(); }, [demo]); // eslint-disable-line react-hooks/exhaustive-deps
  const merged = useMemo(() => applyReconciliation(
    live.connections ? applyConnectionResult(config, { connections: live.connections }) : config,
    latestReconcileByConnection(live.runs),
  ), [config, live]);
  const checkNow = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const { results } = await apiClient.ads.reconcile();
      const passed = results.filter((item) => item.ok && item.summary?.passed).length;
      toast?.(passed === results.length ? `ตรวจยอดผ่านทั้ง ${passed} บัญชี` : `ตรวจยอดแล้ว · ผ่าน ${passed}/${results.length} บัญชี`, passed === results.length ? "ok" : "bad");
      await loadLive();
    } catch (error) {
      toast?.(adsErrorText(error, "ตรวจยอดไม่สำเร็จ"), "bad");
    } finally {
      setChecking(false);
    }
  };
  const rows = reconciliationRows(merged, brands);
  const tolerance = config.rules?.reconciliationTolerance ?? 1;
  const okCount = rows.filter((row) => row.ready).length;
  const badCount = rows.filter((row) => reconState(row)[0] === "bad").length;
  const checkedAt = rows.map((row) => row.checkedAt).filter(Boolean).sort().at(-1);
  /* รอบ 3: ตารางจริง — ตัวเลขสองฝั่งมีหัวคอลัมน์ (เดิม "฿18,180.04 / ฿18,180.04 · ต่าง 0.00%" ไม่รู้ฝั่งไหนของใคร)
     เกณฑ์เป็นข้อความในคำอธิบาย ไม่ใช่ป้ายเม็ดยา · ตัวเลขชิดขวา */
  return <div className="acc-stack">
    <section className="acc-block" aria-labelledby="acc-recon-title">
      <header className="acc-block-head">
        <div><h2 id="acc-recon-title">ตรวจยอดค่าแอด</h2><p>เทียบค่าแอดในระบบกับในแพลตฟอร์ม ย้อนหลัง 7 และ 30 วัน (ไม่รวมวันนี้) · ต่างได้ไม่เกิน {tolerance}%</p></div>
        <div className="acc-block-actions">
          {checkedAt && <small>ตรวจล่าสุด {new Date(checkedAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })}</small>}
          {isLead && !demo && <button type="button" className="acc-btn" onClick={checkNow} disabled={checking} aria-busy={checking}>{checking ? <LoaderCircle size={14} className="spin" aria-hidden="true" /> : <Scale size={14} aria-hidden="true" />} {checking ? "กำลังตรวจ…" : "ตรวจยอดตอนนี้"}</button>}
        </div>
      </header>
      {rows.length ? <div className="acc-recon-scroll"><table className="acc-recon" aria-labelledby="acc-recon-title">
        <caption><span>{okCount === rows.length ? `ตรงกันครบ ${okCount} จาก ${rows.length} บัญชี` : `ตรงกัน ${okCount} จาก ${rows.length} บัญชี`}{badCount > 0 && <b className="acc-recon-bad"> · ยอดไม่ตรง {badCount} บัญชี</b>}</span></caption>
        <thead>
          <tr><th scope="col" rowSpan={2}>บัญชี</th><th scope="colgroup" colSpan={3}>7 วันล่าสุด</th><th scope="colgroup" colSpan={3}>30 วันล่าสุด</th><th scope="col" rowSpan={2}>สถานะ</th></tr>
          <tr>{[0, 1].map((n) => <Fragment key={n}><th scope="col">ในระบบ</th><th scope="col">แพลตฟอร์ม</th><th scope="col">ต่าง</th></Fragment>)}</tr>
        </thead>
        <tbody>{rows.map((row) => {
          const [tone, label] = reconState(row);
          return <tr key={row.key}>
            <th scope="row"><b>{row.brand}</b><small>{row.provider} · {row.accountId}</small></th>
            {row.checks.map((check) => check.status === "pending"
              ? <Fragment key={check.window}><td>—</td><td>—</td><td>—</td></Fragment>
              : <Fragment key={check.window}><td>{money(check.local)}</td><td>{money(check.remote)}</td><td className={check.status === "failed" ? "is-bad" : undefined}>{pctText(check)}</td></Fragment>)}
            <td><span className={`acc-state ${tone}`}>{label}</span></td>
          </tr>;
        })}</tbody>
      </table></div> : <p className="acc-empty-line">ยังไม่มีบัญชีให้ตรวจ — เปิดสวิตช์ “ดึงข้อมูล” ของบัญชีที่แท็บบัญชีก่อน</p>}
    </section>
    <HealthSummary config={merged} />
  </div>;
}

const TAB_NOTE = {
  sources: "จับคู่บัญชีโฆษณากับแบรนด์ แล้วเปิดสวิตช์ \"ดึงข้อมูล\" ของบัญชีที่ให้ระบบดึงค่าแอดทุกวัน",
  rules: "เกณฑ์ที่ระบบใช้บอกว่าข้อมูลล่าช้าหรือขาด และกฎคัดครีเอทีฟที่ใช้กรองในหน้าคลัง Creative",
  reconcile: "ตัวเลขจะเปิดใช้ได้เมื่อข้อมูลสด และค่าแอดในระบบตรงกับยอดในแพลตฟอร์ม",
};

export function AdsControlCenter({ brands, saved, onSave, toast, ads = null }) {
  const initial = useMemo(() => saved ?? {}, [saved]);
  const requestedTab = new URLSearchParams(window.location.search).get("tab");
  const [tab, setTab] = useState(["sources", "goals", "rules", "reconcile"].includes(requestedTab) ? requestedTab : "sources");
  /* กลับจาก Meta OAuth: callback แนบ ?oauth=success|error มา → แจ้งผลครั้งเดียวแล้วล้าง param ออกจาก URL */
  useEffect(() => {
    const result = oauthResultMessage(window.location.search);
    if (!result) return;
    toast?.(result.text, result.kind);
    setTab(result.tab);
    window.history.replaceState(null, "", stripOAuthParams(window.location.href));
  }, [toast]);
  const [config, setConfig] = useState(() => ({ mappings: initial.mappings ?? {}, sources: initial.sources ?? {} }));
  const [rules, setRules] = useState(() => withFloors({ ...DEFAULT_RULES, reconciliationTolerance: 1, ...(initial.rules ?? {}) }));
  const [creativeRules, setCreativeRules] = useState(() => normalizeCreativeRules(initial.creativeRules));
  const [optimizeRules, setOptimizeRules] = useState(() => normalizeOptimizeRules(initial.optimizeRules));
  const { demo, user } = useAuth();
  const isLead = user?.role === "team_lead";
  const [linking, setLinking] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const pendingProviders = useRef(new Set());
  const saving = useRef(false);
  /* FILE_CONNECTION_EXISTS ต่อช่องทาง: { [providerId]: { [brandId]: candidates } } · ชื่อของแถวไฟล์ไว้ให้เลือกอ่านออก (ไม่ใช่ uuid) */
  const [conflicts, setConflicts] = useState({});
  const [conflictLabels, setConflictLabels] = useState({});
  /* บันทึก settings ก่อนเสมอ แล้วค่อยให้ backend สร้าง ad_connections จาก mapping Meta (ตรวจบัญชีกับ OAuth ของผู้บันทึก)
     ผูกไม่สำเร็จ = ค่าที่กรอกยังอยู่ครบ แจ้งเหตุผลรายแบรนด์ในแถว mapping
     replaceByProvider: อาร์ตกด "ใช้ key นี้แทนบัญชีแบบไฟล์เดิม" → ส่ง replace[brandId] = connection id ของแถวไฟล์ แล้วบันทึกซ้ำ */
  const save = async (replaceByProvider = {}) => {
    /* targets: แท็บเป้าถอดแล้ว (ข้อมูลจริงใช้เป้าระบบขาย) — เก็บค่าเดิมไว้ให้โหมดข้อมูลจำลองอ่านต่อ ไม่ลบทิ้ง */
    const next = { mappings: config.mappings, sources: config.sources, targets: initial.targets ?? {}, rules, creativeRules: normalizeCreativeRules(creativeRules), optimizeRules: normalizeOptimizeRules(optimizeRules), updatedAt: new Date().toISOString() };
    if (saving.current || !isLead) return;
    saving.current = true;
    setLinking(true);
    setSaveError(null);
    const pending = incompleteRules(creativeRules);
    let confirmed = false;
    let merging = false;
    let merged = next;
    const linked = [];
    const nextConflicts = {};
    try {
      const ack = onSave(next);
      if (ack?.then) await ack;
      confirmed = true;
      if (!demo) for (const providerId of LINKED_PROVIDERS) {
        const rows = next.mappings?.[providerId] ?? {};
        const enabled = Object.values(enabledMappings(next, providerId));
        const changed = snap(rows) !== snap(initial.mappings?.[providerId]) || snap(next.sources?.[providerId]) !== snap(initial.sources?.[providerId]);
        const needsLink = enabled.some((row) => !row.connectionId);
        if (replaceByProvider[providerId] || needsLink || (changed && (enabled.length || Object.values(rows).some((row) => row?.connectionId)))) {
          pendingProviders.current.add(providerId);
        }
      }
      for (const providerId of [...pendingProviders.current]) {
        const rows = merged.mappings?.[providerId] ?? {};
        const result = await apiClient.ads.saveConnections(rows, merged.sources?.[providerId] ?? {}, providerId, { replace: replaceByProvider[providerId] ?? {} });
        merged = applyConnectionResult(merged, result, providerId);
        if (!result.errors?.length) pendingProviders.current.delete(providerId);
        const fileRows = (result.errors ?? []).filter((error) => error.code === "FILE_CONNECTION_EXISTS" && error.candidates?.length);
        if (fileRows.length) nextConflicts[providerId] = Object.fromEntries(fileRows.map((error) => [error.brandId, error.candidates]));
        const ready = Object.values(merged.mappings?.[providerId] ?? {}).filter((row) => row?.enabled && row.connectionId && !row.connectionError).length;
        linked.push({ name: PROVIDER_NAME[providerId] ?? providerId, ready, errors: result.errors.length });
      }
      if (!linked.length) {
        if (pending.length) {
          const names = pending.map((rule) => `"${rule.name?.trim() || ruleTitle({ ...rule, value: null })}"`).join(" · ");
          toast?.(`บันทึกแล้ว · กฎคัดครีเอทีฟ ${names} ยังไม่ใส่ค่าเกณฑ์ จึงยังไม่ถูกใช้กรอง`, "bad");
        } else toast?.(demo ? "บันทึกในโหมดตัวอย่างแล้ว" : "บันทึกการตั้งค่าค่าแอดแล้ว", "ok");
        return;
      }
      setConflicts(nextConflicts);
      /* แถวไฟล์ให้เลือกมากกว่า 1 → อ่านชื่อบัญชีมาให้เลือกได้ (อ่านไม่ได้ก็ยังเลือกจากรหัสได้) */
      if (Object.values(nextConflicts).some((byBrand) => Object.values(byBrand).some((ids) => ids.length > 1))) {
        apiClient.ads.connections()
          .then((rows) => setConflictLabels(Object.fromEntries((rows ?? []).map((row) => [row.id, { name: row.account_name, accountId: row.external_account_id }]))))
          .catch(() => {});
      }
      setConfig((current) => ({ ...current, mappings: merged.mappings }));
      merging = true;
      await onSave({ ...next, mappings: merged.mappings });
      ads?.reload?.();
      const problems = linked.reduce((n, item) => n + item.errors, 0);
      const detail = linked.map((item) => `${item.name} ${item.ready}`).join(" · ");
      if (problems) setSaveError(`ผูกบัญชีไม่สำเร็จ ${problems} แบรนด์ ตรวจรายละเอียดในแท็บบัญชี`);
      toast?.(problems ? `บันทึกกฎแล้ว · ผูกบัญชีได้ ${detail} · มีปัญหา ${problems} แบรนด์` : `บันทึกแล้ว · ผูกบัญชีพร้อมดึงข้อมูล ${detail}`, problems ? "bad" : "ok");
    } catch (error) {
      const text = error?.message === "ADS_CONTROL_CONFLICT" ? "มีผู้แก้ไขการตั้งค่าแล้ว กรุณาโหลดใหม่ก่อนบันทึก"
        : !confirmed ? "บันทึกการตั้งค่าไม่สำเร็จ ค่าที่แก้ยังอยู่ในหน้านี้"
        : merging ? "ระบบผูกบัญชีตอบกลับแล้ว แต่บันทึกผลการผูกบัญชีไม่สำเร็จ"
        : `บันทึกการตั้งค่าแล้ว แต่ผูกบัญชีไม่สำเร็จ · ${adsErrorText(error, "ลองอีกครั้ง")}`;
      setSaveError(text);
      toast?.(text, "bad");
    } finally {
      saving.current = false;
      setLinking(false);
    }
  };
  const currentConfig = { ...config, rules };
  const health = adsDataHealth(currentConfig);
  /* ข้อมูลจริง: ป้ายหัวหน้าอ่านความสดค่าแอดจากแหล่งเดียวกับแถบสถานะข้อมูล (ตรวจรอบ 28 ก.ย.: เดิมคิดจากค่าที่บันทึกไว้ 21 ก.ย.
     ขึ้น "ข้อมูลขาด" ตลอด ขณะหน้าสถานะ Sync ขึ้น "ข้อมูลใช้ได้") · กดไปดูรายละเอียดที่หน้าสถานะ Sync */
  const liveMeta = ads?.source === "meta_pilot" && ads.pilot?.status === "ready"
    ? sourceChips({ summary: ads.pilot.summary ?? {}, sales: ads.sales ?? [], salesGoals: ads.salesGoals ?? [], today: isoDay(new Date()) })[0] : null;
  /* ระหว่างโหลด/โหลดไม่สำเร็จ ห้ามตกไปอ่านค่าที่บันทึกไว้นานแล้ว — เคยขึ้น "ข้อมูลขาด" สีแดงแวบก่อนเป็น "ข้อมูลใช้ได้" (10 ธ.ค. 69) */
  const pilotStatus = ads?.source === "meta_pilot" ? ads.pilot?.status : null;
  const pill = ["idle", "loading"].includes(pilotStatus) ? { state: "checking", label: "กำลังตรวจข้อมูล…" }
    : pilotStatus === "error" ? { state: "unknown", label: "ตรวจสถานะไม่ได้" }
    : liveMeta ? { state: { ok: "healthy", warn: "stale", muted: "missing" }[liveMeta.tone] ?? "missing",
    label: liveMeta.tone === "ok" ? "ข้อมูลใช้ได้" : liveMeta.tone === "warn" ? "ค่าแอดยังไม่สด" : "ยังไม่มีค่าแอด" } : health;
  /* dirty ต่อส่วน (22 ก.ย. — อาร์ตถามเรื่องปุ่มเซฟ): ปุ่มเดียวครอบแท็บ บัญชี+กฎ · เทียบกับค่าที่บันทึกล่าสุด
     สะอาด = ปุ่มบอก "บันทึกแล้ว" กดไม่ได้ · แก้ค้าง = จุดบนแท็บนั้น + ถามก่อนออกจากหน้า */
  // JSONB may reorder keys on readback. Compare settings by their values.
  const snap = (value) => JSON.stringify(value ?? {}, (_key, v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((key) => [key, v[key]])) : v);
  const baseRules = useMemo(() => withFloors({ ...DEFAULT_RULES, reconciliationTolerance: 1, ...(initial.rules ?? {}) }), [initial]);
  const dirtySources = snap(config.mappings) !== snap(initial.mappings) || snap(config.sources) !== snap(initial.sources);
  const dirtyRules = snap(rules) !== snap(baseRules) || snap(normalizeCreativeRules(creativeRules)) !== snap(normalizeCreativeRules(initial.creativeRules))
    || snap(normalizeOptimizeRules(optimizeRules)) !== snap(normalizeOptimizeRules(initial.optimizeRules));
  const dirty = dirtySources || dirtyRules || !!saveError;
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const confirmLeave = (event) => {
    if (dirty && !window.confirm("มีการแก้ไขที่ยังไม่บันทึก — ออกโดยไม่บันทึกใช่ไหม")) event.preventDefault();
  };
  const [actionsEl, setActionsEl] = useState(null);
  const savedAt = initial.updatedAt ? new Date(initial.updatedAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : null;
  /* แท็บ = แท็บจริง (tablist) ไม่ใช่ปุ่มในกล่องสีเทา · ไม่มีเลข 1-4 นำหน้า (ไม่ใช่ wizard ที่ต้องทำตามลำดับ) · ไม่มีไอคอน */
  const TABS = [["sources", "บัญชี"], ["goals", "เป้า"], ["rules", "กฎ"], ["reconcile", "ตรวจยอด"]];
  const onTabKey = (event) => {
    const at = TABS.findIndex(([id]) => id === tab);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const [next] = TABS[(to + TABS.length) % TABS.length];
    setTab(next);
    document.getElementById(`acc-tab-${next}`)?.focus();
  };
  const status = <span className={`acc-health-pill ${pill.state}`}>{pill.label}</span>;
  return <main className="aw acc">
    {/* หัวหน้าแบบเดียวกับหน้าสถานะ Sync / บิล: ชื่อหน้า + บรรทัดรอง (สถานะข้อมูล) ซ้าย · ปุ่มบันทึกขวา
        เดิม: ลิงก์กลับ | เส้นคั่น | หัวข้อ | ป้ายเม็ดยา แถวเดียว + เส้นใต้ + แท็บในกล่องเทาอีกชั้น */}
    <header className="acc-header">
      <Link to="/mkt/ads" className="acc-back" onClick={confirmLeave}><ArrowLeft size={14} aria-hidden="true" /> ภาพรวมโฆษณา</Link>
      <div className="acc-head-row">
        <div className="acc-title">
          <h1>ตั้งค่าข้อมูลโฆษณา</h1>
          <p className="acc-status">{liveMeta ? <Link to="/mkt/ads/sync" className="acc-health-link" title="ดูรายละเอียดที่หน้าสถานะ Sync">{status}</Link> : status}</p>
        </div>
        {/* ปุ่มบันทึกอยู่ที่นี่ที่เดียวทุกแท็บ — แท็บเป้าส่งปุ่มของตัวเองขึ้นมาวางช่องนี้ (บันทึกแยกตาราง) */}
        <div className="acc-actions" ref={setActionsEl}>
          {tab !== "goals" && <>
            <small className="acc-save-note">{linking ? "รอผลการบันทึก" : dirty ? "มีการแก้ไขยังไม่บันทึก" : savedAt ? `บันทึกล่าสุด ${savedAt}` : "ยังไม่เคยบันทึก"}</small>
            <button type="button" className="acc-save" onClick={() => save()} disabled={linking || !isLead || !dirty} aria-busy={linking}
              title={!isLead ? "เฉพาะหัวหน้าทีมบันทึกการตั้งค่าได้" : dirty ? "บันทึกแท็บบัญชีและกฎ" : "ไม่มีการแก้ไขค้าง"}>
              {linking ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : dirty ? <Save size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />} {linking ? "กำลังบันทึก…" : saveError ? "ลองบันทึกอีกครั้ง" : dirty ? "บันทึก" : "บันทึกแล้ว"}</button>
          </>}
        </div>
      </div>
    </header>
    <div className="acc-tabs" role="tablist" aria-label="หมวดการตั้งค่าภาพรวมโฆษณา">
      {TABS.map(([id, label]) => {
        const tabDirty = (id === "sources" && dirtySources) || (id === "rules" && dirtyRules);
        const on = tab === id;
        return <button type="button" role="tab" key={id} id={`acc-tab-${id}`} aria-selected={on} aria-controls="acc-panel" tabIndex={on ? 0 : -1}
          onClick={() => setTab(id)} onKeyDown={onTabKey}>
          {label}{tabDirty && <><i className="acc-dot" aria-hidden="true" /><span className="ads-sr-only"> (ยังไม่บันทึก)</span></>}
        </button>;
      })}
    </div>
    {saveError && <div role="alert" className="ads-source-note warn">{saveError}</div>}
    <div className="acc-panel" inert={linking || undefined} role="tabpanel" id="acc-panel" aria-labelledby={`acc-tab-${tab}`}>
      {/* คำอธิบายเปลี่ยนตามแท็บ — บรรทัดเดียว */}
      <p className="acc-tab-note" role="note">{tab === "goals"
        ? <>เป้าดึงจากระบบขายทุกวัน · ช่องที่แก้ที่นี่ใช้แทนค่าที่ดึงมา · <span className="nobr">ความครบดูที่ <Link to="/mkt/ads/sync">สถานะ Sync</Link></span></>
        : TAB_NOTE[tab]}</p>
      {tab === "sources" && <Connections brands={brands} config={config} setConfig={setConfig} toast={toast} isLead={isLead}
        conflicts={conflicts} conflictLabels={conflictLabels}
        onReplaceFile={(providerId, brandId, connectionId) => { if (!linking) save({ [providerId]: { [brandId]: connectionId } }); }} />}
      {tab === "goals" && <GoalSettingsPanel brands={brands} isLead={isLead} toast={toast} actionsSlot={actionsEl} />}
      {tab === "rules" && <Rules rules={rules} setRules={setRules} creativeRules={creativeRules} setCreativeRules={setCreativeRules} optimizeRules={optimizeRules} setOptimizeRules={setOptimizeRules} brands={brands} isLead={isLead} />}
      {tab === "reconcile" && <Reconciliation config={currentConfig} brands={brands} toast={toast} isLead={isLead} />}
    </div>
  </main>;
}
