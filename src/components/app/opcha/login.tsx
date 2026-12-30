"use client";
// OP CHA — sign-in screen with one-tap demo accounts (each role seeded).
import { useState } from "react";
import { Loader2, LogIn } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import type { PublicUser } from "@/lib/opcha/types";

export const DEMO_PASSWORD = "opcha2026";

const DEMO_ACCOUNTS: { email: string; name: string; role: string }[] = [
  { email: "hasnain@opcha.com", name: "Hasnain", role: "admin" },
  { email: "ruhul@opcha.com", name: "Ruhul", role: "ops" },
  { email: "rahim@opcha.com", name: "Rahim", role: "sales" },
  { email: "jahanara@opcha.com", name: "Jahanara", role: "member" },
  { email: "mahmud@opcha.com", name: "Mahmud", role: "viewer" },
];

const ROLE_TONE: Record<string, string> = {
  admin: "bg-emerald-600 text-white",
  ops: "bg-teal-600 text-white",
  sales: "bg-amber-600 text-white",
  member: "bg-slate-600 text-white",
  viewer: "bg-slate-400 text-white",
};

// Demo quick-login is exposed ONLY outside production or when explicitly
// enabled (NEXT_PUBLIC_OPCHA_DEMO=1). A live CRM on a public URL must not
// offer one-tap logins.
const showDemo = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_OPCHA_DEMO === "1";

export function LoginScreen({ onLogin }: { onLogin: (u: PublicUser) => void }) {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(showDemo ? DEMO_PASSWORD : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn(em: string, pw: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ user: PublicUser }>("/auth/login", {
        method: "POST",
        json: { email: em, password: pw },
      });
      onLogin(res.user);
    } catch {
      setError(t("login.invalid"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-muted/40 px-4 py-10">
      {/* brand */}
      <div className="flex flex-col items-center gap-2">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-2xl font-bold text-white shadow-sm">
          OC
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{t("app.name")}</h1>
        <p className="text-sm text-muted-foreground">{t("login.subtitle")}</p>
      </div>

      <Card className="w-full max-w-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("login.title")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void signIn(email.trim().toLowerCase(), password);
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="oc-email">{t("login.email")}</Label>
              <Input
                id="oc-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                className="h-11"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="oc-pw">{t("login.password")}</Label>
              <Input
                id="oc-pw"
                type="password"
                autoComplete="current-password"
                className="h-11"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
            <Button type="submit" className="h-11 w-full" disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              {t("login.btn")}
            </Button>
          </form>

          <div className="space-y-2 pt-1">
            {showDemo ? (
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((a) => (
                <Button
                  key={a.email}
                  type="button"
                  variant="outline"
                  className="h-11 justify-start gap-2 text-xs"
                  disabled={busy}
                  onClick={() => {
                    setEmail(a.email);
                    void signIn(a.email, DEMO_PASSWORD);
                  }}
                >
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${ROLE_TONE[a.role] ?? ""}`}>
                    {t(`role.${a.role}`)}
                  </span>
                  {a.name}
                </Button>
              ))}
            </div>
            ) : null}
          </div>
        </CardContent>
      </Card>
      <p className="text-center text-xs text-muted-foreground/70">{t("app.tagline")}</p>
    </div>
  );
}
