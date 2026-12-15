import { Button, TextField } from "../foundation/design/controls.jsx";
import { useState } from "react";
import { useAuth } from "../foundation/auth/AuthContext.jsx";
import { AppIdentity } from "./appIdentity.jsx";

/* Sign-in screen (Supabase email + password). Shown by AppShell when there's
   no session. Test users are seeded with roles (see supabase/SETUP.md). */

export default function Login() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await signIn(email.trim(), password);
    if (error) setError(error.message);
    setBusy(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 px-4 font-sans text-zinc-100">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-7">
        {/* โลโก้ SSB จริง + ชื่อระบบ (อาร์ต 10 ธ.ค. 69) — เดิมตัว S บนสี่เหลี่ยม + "SSB GROUP Platform" */}
        <AppIdentity logoHeight={26} className="app-id--login mb-6" />
        <h1 className="mb-4 text-zinc-100">เข้าสู่ระบบ</h1>

        <TextField label="อีเมล" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
          required autoComplete="username" className="mb-3" />
        <TextField label="รหัสผ่าน" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
          required autoComplete="current-password" className="mb-4" />

        {error && (
          <div className="mb-3 rounded-lg border border-rose-900 bg-rose-950 px-3 py-2 text-caption text-rose-300">
            {error}
          </div>
        )}

        <Button type="submit" variant="primary" size="large" className="w-full" busy={busy}>
          {busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
        </Button>
      </form>
    </div>
  );
}
