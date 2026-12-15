import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Bell, LayoutGrid, LogOut, Menu, Search, Settings2 } from "lucide-react";
import { compactLayout } from "../foundation/design/compact.js";
import { AppIdentity, APP_NAME } from "./appIdentity.jsx";
import { NAV_SECTIONS, navByPath } from "./routes.jsx";
import { can } from "../foundation/rbac/can.js";
import NotificationBell from "./NotificationBell.jsx";
import { BrandMark } from "../modules/marketing/ads/BrandMark.jsx";
import { paceLabel } from "../modules/marketing/ads/paceEngine.js";
import { useBrandChoice } from "./useBrandChoice.js";
import { usePageNotes } from "./usePageNotes.js";
import "./navIsland.css";

/* ปุ่มลอยมุมขวาล่าง แทน sidebar + topbar มือถือ (อาร์ตเคาะ 9 ธ.ค. 69 · mockup docs/mockups/nav-island-2026-12-09)
   ปุ่ม = แบบ B ปุ่มกลม (อาร์ตเลือก 9 ธ.ค. 69 · docs/mockups/nav-button-2026-12-09): ไอคอนของหน้าที่อยู่ · มุมปุ่ม = แบรนด์ที่ดู
   ชื่อหน้า · แบรนด์ · ⌘K อยู่ในป้ายที่โผล่ตอนชี้/โฟกัส · ปุ่มเล็กพอจนไม่ต้องย่อตอนเลื่อนแล้ว
   กดด้วยเมาส์ = ปุ่มยืดจากมุมขวาล่างเป็นแผง (clip-path) · ⌘K หรือ / = เปิดทันที ไม่มี animation (ใช้บ่อย ต้องไว)
   ในแผง: ค้นหา · หน้า (แบ่งหมวดตามระบบ) | แบรนด์ + จังหวะ · ผู้ใช้ ความสดของค่าแอด แจ้งเตือน ตั้งค่า ออก */

const PLAN_AT = 0.7;   // ตำแหน่งขีด "ควรถึงวันนี้" บนแถบ (สัดส่วนของความยาวแถบ)
const FULL = "inset(0px 0px 0px 0px round 24px)";
const EASE = "cubic-bezier(.32,.72,0,1)";
const thDay = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" });
const pctOf = (pace) => Math.floor(pace.paceValue * 100);   // ตัดทศนิยม ไม่ปัด (กติกาตัวเลขทั้งแอป)
const fillOf = (pace) => Math.min(1, Math.max(0, pace.paceValue * PLAN_AT));
/* ตัวย่อบนรูปผู้ใช้: ตัดคำนำหน้า "คุณ" (เดิมได้ "คุ" ทุกคน) */
const typingIn = (el) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const AllMark = ({ size }) => <span className="isl-all" style={{ width: size, height: size }} aria-hidden="true"><LayoutGrid size={Math.round(size / 2.2)} /></span>;
const Mark = ({ brand, size }) => brand ? <BrandMark brand={brand} size={size} /> : <AllMark size={size} />;

/* คอลัมน์หน้า — แยกเป็นคอมโพเนนต์เพื่อให้คิดคำข้างชื่อหน้า (usePageNotes) เฉพาะตอนแผงเปิด */
function PageList({ sections, soon, pathname, miss, isKb, brandId, pace, onGo }) {
  const notes = usePageNotes(brandId, pace);
  let i = 0;
  const rise = () => ({ className: "isl-rise", style: { "--i": i++ } });
  return <nav className="isl-col" aria-label="หน้า">
    {sections.map((s) => <section key={s.id}>
      <h2 {...rise()}>{s.label}</h2>
      <ul>{s.items.map((n) => {
        const Icon = n.icon, cur = n.path === pathname, note = notes[n.id];
        return <li key={n.id} {...rise()} className={`isl-rise${miss(n.label) ? " is-miss" : ""}`}>
          <Link to={n.path} className={`isl-go${isKb("page", n.id) ? " is-kb" : ""}`} aria-current={cur ? "page" : undefined} onClick={onGo}>
            <Icon aria-hidden="true" /><b>{n.label}</b>
            {note && <small className={note.tone ? `is-${note.tone}` : undefined} title={note.title}><span className="sr-only"> · </span>{note.text}</small>}
          </Link>
        </li>;
      })}</ul>
    </section>)}
    {soon.length > 0 && <section>
      <h2 {...rise()}>เร็วๆ นี้</h2>
      <ul {...rise()} className="isl-soon isl-rise">
        {soon.map((n) => { const Icon = n.icon; return <li key={n.id}><Icon aria-hidden="true" />{n.label}</li>; })}
      </ul>
    </section>}
  </nav>;
}

export default function NavIsland({ user, onSignOut }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const brand = useBrandChoice();
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [query, setQuery] = useState("");
  const [kb, setKb] = useState(-1);
  const [snap, setSnap] = useState(false);   // เปิด-ปิดด้วยคีย์บอร์ด = ปุ่มสลับทันที ไม่ค่อยๆ จาง (ไม่มีช่วงที่มุมจอว่าง)
  const pillRef = useRef(null), panelRef = useRef(null), inputRef = useRef(null);
  const anim = useRef(null), token = useRef(0), animateNext = useRef(false);
  const state = useRef({});
  state.current = { shown, leaving, query };

  /* ── หน้า: หน้าที่ใช้ได้ตามสิทธิ์ (บิล = team_lead) · ระบบที่ยังไม่มี รวมไว้ "เร็วๆ นี้" ── */
  const lead = user?.role === "team_lead";
  const sections = NAV_SECTIONS.map((s) => ({ ...s, items: s.items.filter((n) => !n.soon && can(user, n.perm) && (!n.leadOnly || lead)) }))
    .filter((s) => s.items.length > 0);
  const soon = NAV_SECTIONS.flatMap((s) => s.items).filter((n) => n.soon);
  const here = pathname === "/notifications" ? { label: "แจ้งเตือน", icon: Bell } : navByPath(pathname) ?? { label: APP_NAME, icon: LayoutGrid };
  const PageIcon = here.icon;

  /* ── ค้นหา: ตัวที่ไม่ตรงจางลง (ไม่หายไป ตำแหน่งไม่กระโดด) · ลูกศรเดินผ่านหน้าแล้วต่อด้วยแบรนด์ ── */
  const q = query.trim().toLowerCase();
  const miss = (label) => !!q && !label.toLowerCase().includes(q);
  const targets = [
    ...sections.flatMap((s) => s.items).filter((n) => !miss(n.label)).map((n) => ({ kind: "page", id: n.id, path: n.path })),
    ...brand.options.filter((b) => !miss(b.name)).map((b) => ({ kind: "brand", id: b.id })),
  ];
  const active = targets[kb] ?? null;
  const isKb = (kind, id) => active?.kind === kind && active.id === id;

  const canAnimate = () => typeof panelRef.current?.animate === "function" && !reducedMotion() && !window.matchMedia?.(compactLayout).matches;
  const pillInset = () => {
    const P = panelRef.current.getBoundingClientRect(), r = pillRef.current.getBoundingClientRect();
    return `inset(${r.top - P.top}px ${P.right - r.right}px ${P.bottom - r.bottom}px ${r.left - P.left}px round ${r.height / 2}px)`;
  };
  const liveClip = () => (anim.current?.playState === "running" ? getComputedStyle(panelRef.current).clipPath : null);

  const open = useCallback((animated) => {
    const s = state.current;
    if (s.shown && !s.leaving) return;
    token.current += 1;                       // ยกเลิกการปิดที่ค้างอยู่ (กดกลับกลางคัน)
    animateNext.current = animated;
    setQuery(""); setKb(-1); setLeaving(false); setShown(true); setSnap(!animated);
    if (s.shown) animateNext.current = animated ? "reverse" : false;
  }, []);

  const close = useCallback((animated) => {
    const s = state.current;
    if (!s.shown || s.leaving) return;
    const mine = ++token.current;
    const done = () => {
      if (token.current !== mine) return;
      /* ไม่ cancel ตรงนี้: fill "forwards" ต้องค้างกรอบปุ่มไว้จนแผงถูกถอดออกจริง
         (เคย cancel ก่อน → clip หลุด แผงเต็มโผล่ 2 เฟรมก่อนหาย = กระพริบที่อาร์ตเห็น) */
      anim.current = null;
      setShown(false); setLeaving(false); setSnap(!animated);
      pillRef.current?.focus({ preventScroll: true, focusVisible: !animated });
    };
    if (!animated || !canAnimate()) { done(); return; }
    const from = liveClip() || FULL;
    anim.current?.cancel();
    setLeaving(true);
    const a = anim.current = panelRef.current.animate([{ clipPath: from }, { clipPath: pillInset() }], { duration: 300, easing: EASE, fill: "forwards" });
    a.onfinish = done;
    setTimeout(done, 380);   // แท็บที่ถูกซ่อนหยุดเวลา animation → onfinish อาจไม่มา: แผงต้องไม่ค้าง
  }, []);

  /* เปิดแล้ว: ยืดจากกรอบปุ่ม → กรอบแผง (มุมขวาล่างอยู่กับที่) · เนื้อหาไล่ขึ้นทีละแถว · โฟกัสช่องค้นหา */
  useLayoutEffect(() => {
    if (!shown || leaving) return;
    const panel = panelRef.current, how = animateNext.current;
    animateNext.current = false;
    if (how && canAnimate()) {
      const from = how === "reverse" ? liveClip() || pillInset() : pillInset();
      anim.current?.cancel();
      panel.classList.add("is-pre");
      anim.current = panel.animate([{ clipPath: from }, { clipPath: FULL }], { duration: 420, easing: EASE });
      void panel.offsetWidth;
      panel.classList.remove("is-pre");
      panel.classList.add("is-anim");
    } else {
      anim.current?.cancel(); anim.current = null;
      panel.classList.remove("is-anim");
    }
    inputRef.current?.focus({ preventScroll: true });
  }, [shown, leaving]);

  /* ปุ่มสลับทันทีแล้ว คืน transition ปกติ (hover/กด) ในอีก 2 เฟรม */
  useEffect(() => {
    if (!snap) return;
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => setSnap(false)); });
    return () => cancelAnimationFrame(id);
  }, [snap]);

  /* คีย์ลัดทั้งแอป: ⌘K/Ctrl+K เปิด-ปิด · / เปิด (ถ้าไม่ได้พิมพ์อยู่) · Esc ล้างคำค้นก่อน แล้วค่อยปิด · Tab วนในแผง */
  useEffect(() => {
    const onKey = (e) => {
      const s = state.current, el = document.activeElement;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (s.shown && !s.leaving) close(false); else open(false); }
      else if (e.key === "/" && !s.shown && !typingIn(el)) { e.preventDefault(); open(false); }
      else if (e.key === "Escape" && s.shown && !s.leaving) { e.preventDefault(); if (s.query) { setQuery(""); setKb(-1); } else close(false); }
      else if (e.key === "Tab" && s.shown && panelRef.current) {
        const f = [...panelRef.current.querySelectorAll("input, button, a[href]")];
        const i = f.indexOf(el);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1)?.focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0]?.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  const go = (path, animated) => { navigate(path); close(animated); };
  const pickBrand = (id) => { brand.choose(id); setQuery(""); setKb(-1); };
  const onSearchKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setKb((i) => Math.min(targets.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setKb((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const t = targets[Math.max(0, kb)];
      if (t?.kind === "page") go(t.path, false); else if (t) pickBrand(t.id);
    }
  };

  /* ลำดับไล่ขึ้น: แต่ละคอลัมน์ไล่จากบนลงล่างพร้อมกัน (คอลัมน์หน้านับเองใน PageList) */
  let ri = 0;
  const rise = () => ({ className: "isl-rise", style: { "--i": ri++ } });
  const pickedPace = brand.paceOf(brand.current);

  return <>
    <button ref={pillRef} type="button" className={`isl-pill${shown && !leaving ? " is-gone" : ""}${snap ? " is-snap" : ""}`}
      aria-haspopup="dialog" aria-expanded={shown && !leaving} aria-controls="isl-panel" aria-keyshortcuts="Meta+K Control+K" onClick={() => open(true)}>
      <span className="isl-open" aria-hidden="true"><Menu size={18} />เมนู</span>
      <span className="isl-ico" key={here.label} aria-hidden="true"><PageIcon /></span>
      <span className="isl-badge" key={brand.current} aria-hidden="true"><Mark brand={brand.picked} size={20} /></span>
      {/* ป้ายเป็นลูกของปุ่ม = ชื่อปุ่มสำหรับโปรแกรมอ่านจอด้วย · pointer-events none ไม่ขยายพื้นที่กด */}
      <span className="isl-tip">
        <span className="sr-only">เปิดเมนู · อยู่หน้า </span>
        <b>{here.label}</b><span className="isl-tip-brand"> · {brand.picked?.name ?? "ทุกแบรนด์"}</span><kbd>⌘K</kbd>
      </span>
    </button>

    {shown && <>
      <div className={`isl-scrim${leaving ? "" : " is-on"}`} onClick={() => close(true)} aria-hidden="true" />
      <div ref={panelRef} id="isl-panel" className={`isl-panel${leaving ? " is-leaving" : ""}`} role="dialog" aria-modal="true" aria-label="เมนู">
        {/* บอกว่าอยู่ระบบไหน — โลโก้ SSB + ชื่อระบบ (อาร์ต 10 ธ.ค. 69) */}
        <AppIdentity logoHeight={16} className="isl-id isl-rise" />
        <label className="isl-search isl-rise" style={{ "--i": 0 }}>
          <Search aria-hidden="true" />
          <input ref={inputRef} type="text" value={query} placeholder="ไปหน้าไหน" autoComplete="off" spellCheck={false}
            aria-label="ค้นหาหน้าหรือแบรนด์" onChange={(e) => { setQuery(e.target.value); setKb(e.target.value.trim() ? 0 : -1); }} onKeyDown={onSearchKey} />
          <kbd>⌘K</kbd>
        </label>

        <div className="isl-body">
          <PageList sections={sections} soon={soon} pathname={pathname} miss={miss} isKb={isKb} brandId={brand.current} pace={pickedPace}
            onGo={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; close(true); }} />

          <div className="isl-col" role="group" aria-label="แบรนด์">
            <h2 {...rise()}><span>แบรนด์</span><small>ยอดเดือนนี้เทียบจังหวะ</small></h2>
            <ul>{brand.options.map((b) => {
              const pace = brand.paceOf(b.id);
              const label = pace ? `${b.name} · ยอด ${pctOf(pace)}% ของจังหวะ · ${paceLabel(pace.paceState, "higher", pace.paceValue)}` : b.name;
              return <li key={b.id} {...rise()} className={`isl-rise${miss(b.name) ? " is-miss" : ""}`}>
                <button type="button" className={`isl-brand${isKb("brand", b.id) ? " is-kb" : ""}`} aria-pressed={b.id === brand.current}
                  aria-label={label} onClick={() => pickBrand(b.id)}>
                  <Mark brand={b.id === "all" ? null : b} size={28} /><b>{b.name}</b>
                  {pace ? <>
                    <span className="isl-bar" aria-hidden="true"><i style={{ width: `${fillOf(pace) * 100}%` }} /><s /></span>
                    <em>{pctOf(pace)}%</em>
                  </> : null}
                </button>
              </li>;
            })}</ul>
          </div>
        </div>

        <div className="isl-foot isl-rise" style={{ "--i": 9 }}>
          {/* ชื่อผู้ใช้ + ตำแหน่งเอาออก (อาร์ต 10 ธ.ค. 69 "ลบ") — แถวล่างเหลือความสดของค่าแอด + ปุ่ม */}
          {brand.spendThrough && <p className="isl-fresh" title="ดึงข้อมูลใหม่ทุกเช้า"><i aria-hidden="true" />ค่าแอดถึง {thDay(brand.spendThrough)}</p>}
          <div className="isl-tools">
            <NotificationBell />
            <Link to="/mkt/ads?panel=settings" aria-label="ตั้งค่าโฆษณา" title="ตั้งค่าโฆษณา" onClick={() => close(false)}><Settings2 aria-hidden="true" /></Link>
            {onSignOut && <button type="button" aria-label="ออกจากระบบ" title="ออกจากระบบ" onClick={onSignOut}><LogOut aria-hidden="true" /></button>}
          </div>
        </div>
      </div>
    </>}
  </>;
}
