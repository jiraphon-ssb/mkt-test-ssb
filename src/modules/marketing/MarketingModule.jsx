import { lazy, Suspense } from "react";
import { useLocation } from "react-router-dom";
import { useApp } from "./useMkt.jsx";
import { MktStyles, Toaster } from "./mktUi.jsx";
/* แท็บส่วนของโฆษณาย้ายไปเป็นเมนูใน เมนูปุ่มลอย แล้ว (รื้อ UI 9 ธ.ค. 69) — สไตล์หัวหน้า/ตัวกรองร่วมยังอยู่ในไฟล์นี้ */
import "./ads/adsSectionTabs.css";
import "./mktStyles.css";

const GoogleView = lazy(() => import("./web/GoogleView.jsx"));
const AdsView = lazy(() => import("./ads/AdsView.jsx").then((m) => ({ default: m.AdsView })));
const CampaignsView = lazy(() => import("./campaigns/CampaignsView.jsx").then((m) => ({ default: m.CampaignsView })));
const CreativeLibraryView = lazy(() => import("./creatives/CreativeLibraryView.jsx").then((m) => ({ default: m.CreativeLibraryView })));
const SyncStatusView = lazy(() => import("./ads/SyncStatusView.jsx").then((m) => ({ default: m.SyncStatusView })));
const BillingView = lazy(() => import("./ads/BillingView.jsx").then((m) => ({ default: m.BillingView })));

export default function MarketingModule({ view = "ads" }) {
  const { toastState, demo, readOnly } = useApp();
  const { search } = useLocation();
  const settingsOpen = view === "ads" && new URLSearchParams(search).get("panel") === "settings";
  return (
    <div className="mkt-root">
      <MktStyles />
      {demo && <div role="note" className="ads-demo-banner">โหมดตัวอย่าง · ข้อมูลจำลอง · การแก้ไขอยู่ในหน้านี้เท่านั้น</div>}
      {readOnly ? <div className="empty">ยังโหลดข้อมูลการตลาดไม่ได้ กรุณาลองเชื่อมต่อใหม่</div> : <div className={settingsOpen ? "" : "ads-suite"}>
        <Suspense fallback={<div className="empty">กำลังโหลด…</div>}>
          {view === "google" ? <GoogleView /> : view === "campaigns" ? <CampaignsView /> : view === "creatives" ? <CreativeLibraryView /> : view === "sync" ? <SyncStatusView /> : view === "billing" ? <BillingView /> : <AdsView />}
        </Suspense>
      </div>}
      <Toaster />
      {toastState && <div className={`toast on ${toastState.kind}`} key={toastState.id}>{toastState.msg}</div>}
    </div>
  );
}
