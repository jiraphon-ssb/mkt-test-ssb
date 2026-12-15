import { lazy, Suspense, useLayoutEffect, useRef } from "react";
import { Routes, Route, Navigate, useLocation, useNavigationType } from "react-router-dom";
import { compactLayout } from "../foundation/design/compact.js";
import NavIsland from "./NavIsland.jsx";
import ReadOnlyBanner from "./ReadOnlyBanner.jsx";
import Login from "./Login.jsx";
import ErrorBoundary from "./ErrorBoundary.jsx";
import ModuleScaffold from "./ModuleScaffold.jsx";
import { ALL_NAV, DEFAULT_ROUTE } from "./routes.jsx";
import { useAuth } from "../foundation/auth/AuthContext.jsx";
import { can } from "../foundation/rbac/can.js";
import { DialogHost } from "../foundation/design/index.js";

// Code-split per module (React.lazy) — each screen loads on first visit, so the
// initial bundle stays light no matter how many modules the platform grows.
/* โปรเจกต์นี้มีเฉพาะโมดูล marketing — โมดูลการเงิน/OEM/CRM ยังอยู่ที่ platform
   nav ของโมดูลเหล่านั้นยังโชว์ (ให้เห็นภาพระบบเต็ม) แต่จะตกไป <ModuleScaffold/> */
const MarketingModule = lazy(() => import("../modules/marketing/MarketingModule.jsx"));
const NotificationsPage = lazy(() => import("./NotificationsPage.jsx"));

/* AppShell — กรอบนอกของแอป "จังหวะ" · ยังไม่ล็อกอิน = หน้า Login
   ไม่มี sidebar/topbar แล้ว (9 ธ.ค. 69): เนื้อหาเต็มจอ + ปุ่มลอยมุมขวาล่าง (NavIsland) ไปทุกหน้า */

// Elements that don't depend on the signed-in user (user-bound ones — vendor /
// cost master / ผังบัญชี — are built inside the component where `user` is known).
const MODULE_ELEMENTS = {
  mkt_ads: <MarketingModule view="ads" />,
  mkt_campaigns: <MarketingModule view="campaigns" />,
  mkt_creatives: <MarketingModule view="creatives" />,
  web_overview: <MarketingModule view="google" />,
  mkt_sync: <MarketingModule view="sync" />,
  mkt_billing: <MarketingModule view="billing" />,
};

function NoAccess() {
  return <div className="mx-auto max-w-md px-6 py-20 text-center">
    <h1 className="text-zinc-100">บัญชีนี้ยังไม่มีสิทธิ์เข้าถึง</h1>
    <p className="mt-2 text-body leading-reading text-zinc-400">ขอสิทธิ์จากหัวหน้าทีมการตลาด แล้วเข้าสู่ระบบใหม่</p>
  </div>;
}

export default function AppShell() {
  const { user, loading, signOut } = useAuth();
  const { pathname, search } = useLocation();
  const action = useNavigationType();
  const previousPath = useRef(pathname);
  useLayoutEffect(() => {
    if (pathname !== previousPath.current && action === "PUSH" && window.matchMedia?.(compactLayout).matches) {
      window.scrollTo(0, 0);
    }
    previousPath.current = pathname;
  }, [pathname, action]);

  /* เดโมนี้ไม่บังคับ Supabase — AuthContext จะแจกผู้ใช้เดโมให้เมื่อยังไม่ได้ตั้ง .env
     (ของจริงบนแพลตฟอร์มจะโชว์หน้าบอกให้ตั้งค่า แล้วปิดทางเข้า) */
  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-zinc-950 font-sans text-body text-zinc-400">กำลังโหลด…</div>;
  }
  if (!user) return <Login />;

  // หน้าที่ผู้ใช้เห็นได้ · หน้าแรก = ภาพรวมโฆษณา
  const allowed = ALL_NAV.filter((n) => can(user, n.perm));
  const defaultRoute = allowed.some((n) => n.path === DEFAULT_ROUTE)
    ? DEFAULT_ROUTE
    : allowed[0]?.path ?? null;   // ไม่มีสิทธิ์หน้าไหนเลย → หน้าบอกสิทธิ์ (เดิม "/ap" ที่ไม่มีแล้ว ทำให้ "*" เด้งวนไม่จบ)
  const home = defaultRoute ? <Navigate to={defaultRoute} replace /> : <NoAccess />;

  if (pathname.replace(/\/$/, "") === "/mkt/optimize" && allowed.some((n) => n.id === "mkt_campaigns")) {
    const params = new URLSearchParams(search);
    params.set("panel", "optimize");
    const channel = { meta: "Meta Ads", google: "Google Ads", openai: "ChatGPT Ads" };
    const old = params.get("network");
    if (Object.hasOwn(channel, old)) params.set("channel", channel[old]);
    params.delete("network");
    return <Navigate to={"/mkt/campaigns?" + params} replace />;
  }
  const elements = MODULE_ELEMENTS;

  return (
    <div className="ssb-shell flex min-h-screen w-full bg-zinc-950 text-zinc-100 font-sans antialiased">
      <DialogHost />
      <NavIsland user={user} onSignOut={signOut} />

      <div className="flex min-w-0 flex-1 flex-col">
        <ReadOnlyBanner />
        {/* ท้ายหน้าต้องพ้นปุ่มเมนูกลม: ปุ่มกินขอบล่าง 84px (สูง 60 + ห่างขอบ 24) → เว้นรวม 96px (padding หน้า 32 + pb-16)
            เดิม pb-8 (รวม 64) ปุ่มทับปุ่ม "หน้าถัดไป" ของแถบแบ่งหน้าที่ชิดขวาล่าง (9 ธ.ค. 69) · เดิมกว่านั้นเว้น 0 ทับป้ายแกนกราฟ */}
        <main className={`min-w-0 flex-1 pb-16 ${pathname.startsWith("/mkt/") ? "" : "px-5 pt-5"}`}>
          {/* กันจอขาว: โมดูลพัง/โหลด chunk ไม่ได้ → พังแค่พื้นที่เนื้อหา, key=pathname
              ให้ลองใหม่เมื่อเปลี่ยนหน้า */}
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<div className="py-20 text-center text-body text-zinc-400">กำลังโหลด…</div>}>
              <Routes>
                <Route path="/" element={home} />
                {/* shell-level page — เข้าจากกระดิ่ง ไม่อยู่ในเมนู */}
                <Route path="/notifications" element={<NotificationsPage />} />
                {allowed.map((n) => (
                  <Route
                    key={n.id}
                    path={n.path}
                    element={elements[n.id] ?? <ModuleScaffold nav={n} />}
                  />
                ))}
                <Route path="*" element={home} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
