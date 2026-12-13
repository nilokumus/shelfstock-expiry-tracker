import { useState } from "react";
import { CakeSlice, LogIn, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { loginErrorMessage } from "@/lib/inventory";

export function LoginScreen() {
  const [mode, setMode] = useState<"giris" | "kayit">("giris");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const signIn = async (em: string, pw: string) => {
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: em, password: pw });
    setBusy(false);
    if (error) setErr(loginErrorMessage(error));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setInfo("");
    const em = email.trim().toLowerCase();
    if (mode === "giris") { if (!em || !password) return setErr("E-posta ve şifrenizi girin."); return signIn(em, password); }
    if (!name.trim() || !em || password.length < 6) return setErr("Ad, e-posta ve en az 6 karakterli şifre girin.");
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({ email: em, password, options: { data: { full_name: name.trim() }, emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (error) return setErr(error.message.includes("registered") ? "Bu e-posta zaten kayıtlı." : "Kayıt yapılamadı: " + error.message);
    if (!data.session) setInfo("Kayıt alındı. E-postanıza gelen onay bağlantısına tıkladıktan sonra giriş yapabilirsiniz.");
  };

  const input = "w-full rounded-lg border border-input bg-card px-3 py-2.5 text-sm text-foreground";
  return (
    <div className="grid min-h-screen place-items-center bg-linear-to-b from-secondary to-background px-4 py-10 font-sans">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-lg">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid size-12 place-items-center rounded-xl bg-primary text-primary-foreground"><CakeSlice className="size-6" /></div>
          <div>
            <h1 className="font-display text-2xl font-bold text-foreground">Pastane Depo</h1>
            <p className="text-sm text-muted-foreground">Yönetim Sistemi</p>
          </div>
        </div>
        <div className="mb-5 grid grid-cols-2 rounded-xl bg-muted p-1 text-sm font-semibold">
          {(["giris", "kayit"] as const).map((m) => (
            <button key={m} type="button" onClick={() => { setMode(m); setErr(""); }}
              className={`rounded-lg py-2 transition ${mode === m ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}>
              {m === "giris" ? "Giriş Yap" : "Kayıt Ol"}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="grid gap-3">
          {mode === "kayit" && <label className="grid gap-1 text-sm font-medium text-foreground">Ad Soyad<input className={input} value={name} onChange={(e) => setName(e.target.value)} /></label>}
          <label className="grid gap-1 text-sm font-medium text-foreground">E-posta<input type="email" className={input} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="grid gap-1 text-sm font-medium text-foreground">Şifre<input type="password" className={input} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {err && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">{err}</p>}
          {info && <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-secondary-foreground">{info}</p>}
          {mode === "kayit" && <p className="text-xs text-muted-foreground">Yeni hesaplar Stajyer olarak açılır; rütbeyi Müdür belirler.</p>}
          <button type="submit" disabled={busy} className="mt-1 disabled:opacity-60 flex items-center justify-center gap-2 rounded-lg bg-primary py-2.5 text-sm font-bold text-primary-foreground hover:brightness-110">
            {mode === "giris" ? <><LogIn className="size-4" />Giriş Yap</> : <><UserPlus className="size-4" />Kayıt Ol</>}
          </button>
        </form>
      </div>
    </div>
  );
}
