import {
  Gauge, LayoutList, Images, SlidersHorizontal, PenLine, CalendarDays, Globe, Route,
  RefreshCw, ReceiptText,
} from "lucide-react";

/* เมนูและเส้นทางของแอป "จังหวะ" — ที่เดียวที่บอกว่ามีหน้าอะไร (รื้อ UI 9 ธ.ค. 69)
   แยกจาก SSB Platform แล้ว: เลิกโครง 7 โมดูลของ platform (FINANCE/OEM/... ที่ล็อกไว้)
   แบ่งหมวดตาม "ระบบ" ของแอปนี้ — โฆษณา · การตลาด · เว็บไซต์ (2 อันหลังยังไม่สร้าง = soon)
   soon = โชว์ในเมนูให้เห็นทิศทาง แต่ไม่มี path ไม่มีหน้า · leadOnly = เห็นเฉพาะ team_lead */

const PERM = "marketing.dash.view";

export const NAV_SECTIONS = [
  {
    id: "ads", label: "โฆษณา",
    items: [
      { id: "mkt_ads", path: "/mkt/ads", label: "ภาพรวม", icon: Gauge, perm: PERM, view: "ads" },
      { id: "mkt_campaigns", path: "/mkt/campaigns", label: "แคมเปญ", icon: LayoutList, perm: PERM, view: "campaigns" },
      { id: "mkt_creatives", path: "/mkt/creatives", label: "Creative", icon: Images, perm: PERM, view: "creatives" },
      { id: "ads_optimize", path: "/mkt/optimize", label: "Optimize แอด", icon: SlidersHorizontal, perm: PERM, view: "optimize" },
    ],
  },
  {
    id: "marketing", label: "การตลาด",
    items: [
      { id: "content", label: "งานคอนเทนต์", icon: PenLine, soon: true },
      { id: "campaign_calendar", label: "ปฏิทินแคมเปญ", icon: CalendarDays, soon: true },
    ],
  },
  {
    id: "web", label: "เว็บไซต์",
    items: [
      { id: "web_overview", path: "/mkt/web/google", label: "รายงาน Google", icon: Globe, perm: PERM, view: "google" },
      { id: "web_sources", label: "ที่มาคนเข้าเว็บ", icon: Route, soon: true },
    ],
  },
  {
    id: "data", label: "ข้อมูลและบัญชี",
    items: [
      { id: "mkt_sync", path: "/mkt/ads/sync", label: "สถานะ Sync", icon: RefreshCw, perm: PERM, view: "sync" },
      /* ข้อมูลการเงิน — เห็นเฉพาะ team_lead (ข้อเคาะ 22 ก.ย. · RLS ฝั่งฐานคุมอีกชั้น) */
      { id: "mkt_billing", path: "/mkt/ads/billing", label: "บิลและกระทบยอด", icon: ReceiptText, perm: PERM, view: "billing", leadOnly: true },
    ],
  },
];

/** หน้าที่มีจริง (มี path) — router ใช้ */
export const ALL_NAV = NAV_SECTIONS.flatMap((s) => s.items).filter((n) => n.path);

/** หน้ารายงานที่ใช้ตัวกรองกลาง (ช่วงวัน · แบรนด์ ฯลฯ) ร่วมกัน */
export const REPORT_PATHS = ["/mkt/ads", "/mkt/campaigns", "/mkt/creatives", "/mkt/optimize"];

export const DEFAULT_ROUTE = "/mkt/ads";

/** Look up a nav entry by its route path. */
export function navByPath(pathname) {
  return ALL_NAV.find((n) => n.path === pathname);
}

/** view ที่จะส่งเข้า MarketingModule สำหรับ path นี้ */
export function viewByPath(pathname) {
  return navByPath(pathname)?.view ?? "work";
}
