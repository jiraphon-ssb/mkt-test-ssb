/* ============================================================
   App — ลำดับ provider เดียวกับ platform/src/App.jsx
   ThemeProvider → AuthProvider → EntityProvider → AppShell
   (routing อยู่ใน AppShell · <BrowserRouter> mount ที่ main.jsx)

   ต่างจากแพลตฟอร์มจุดเดียว: ส่ง profiles เข้า AuthProvider เพื่อให้โหมดเดโม
   (ยังไม่ตั้ง .env) มีผู้ใช้ให้สลับ — ของจริง auth มาจาก Supabase session
   ============================================================ */

import { useEffect, useState } from "react";
import { ThemeProvider } from "./foundation/context/ThemeContext.jsx";
import { AuthProvider, useAuth } from "./foundation/auth/AuthContext.jsx";
import { EntityProvider } from "./foundation/context/EntityContext.jsx";
import { apiClient } from "./foundation/data/apiClient.js";
import AppShell from "./shell/AppShell.jsx";
import { AppProvider } from "./modules/marketing/useMkt.jsx";

const boot = apiClient.marketing.load();

// Wait for the authenticated session before calling mkt_load_state. Do not
// mount a workspace with the preceding user's data while a new read is pending.
function SessionWorkspace() {
  const { user, demo, loading } = useAuth();
  const owner = !demo && user ? user.id : null;
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    if (demo || loading) return;
    if (!owner) {
      apiClient.marketing.clear();
      setLoaded(null);
      return;
    }
    let active = true;
    apiClient.marketing.boot(owner)
      .catch(() => { /* The shell shows the read-only warning. */ })
      .finally(() => { if (active) setLoaded(owner); });
    return () => { active = false; };
  }, [owner, demo, loading]);
  if (owner && loaded !== owner) return <div role="status">กำลังโหลดข้อมูล…</div>;
  return <AppProvider key={owner ?? "local"} profileId={user?.mktProfileId} demo={!!demo}>
    <AppShell />
  </AppProvider>;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider profiles={boot.profiles}>
        <EntityProvider>
          <SessionWorkspace />
        </EntityProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
