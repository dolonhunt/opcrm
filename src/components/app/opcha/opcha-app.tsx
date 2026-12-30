"use client";
// OP CHA — root client app: session bootstrap, login gate, i18n + shell.
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { OpchaI18nProvider } from "@/lib/opcha/i18n";
import { api } from "@/lib/opcha/client";
import type { PublicUser } from "@/lib/opcha/types";
import { LoginScreen } from "./login";
import { OpchaShell } from "./shell";

export function OpchaApp() {
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    api<{ user: PublicUser | null }>("/auth/me")
      .then((d) => {
        if (alive) setUser(d.user);
      })
      .catch(() => {
        if (alive) setUser(null);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (user === undefined) {
    // boot skeleton
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-2xl font-bold text-white">
          OC
        </div>
        <Skeleton className="h-4 w-40" />
      </div>
    );
  }

  return (
    <OpchaI18nProvider initialLang={user?.lang ?? "en"}>
      {user ? (
        <OpchaShell user={user} onAuth={setUser} />
      ) : (
        <LoginScreen onLogin={setUser} />
      )}
    </OpchaI18nProvider>
  );
}
