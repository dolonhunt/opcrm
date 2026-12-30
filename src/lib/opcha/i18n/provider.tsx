"use client";
// OP CHA — client i18n provider. Language persists to localStorage and the
// user profile; dates/numbers are formatted per spec §12 (bn-BD / en-GB /
// zh-CN, timeZone Asia/Dhaka).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { dict } from "./dict";
import type { Lang } from "./core";
import { DHAKA_TZ } from "../time";

const LOCALE: Record<Lang, string> = { bn: "bn-BD", en: "en-GB", zh: "zh-CN" };
const LS_KEY = "opcha.lang";

interface I18nCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  fmtDate: (iso: string | Date | null | undefined, withYear?: boolean) => string;
  fmtDateTime: (iso: string | Date | null | undefined) => string;
  fmtTime: (iso: string | Date | null | undefined) => string;
  fmtNum: (n: number) => string;
}

const Ctx = createContext<I18nCtx | null>(null);

export function OpchaI18nProvider({
  initialLang,
  children,
}: {
  initialLang: Lang;
  children: ReactNode;
}) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    const saved = window.localStorage.getItem(LS_KEY) as Lang | null;
    if (saved === "bn" || saved === "en" || saved === "zh") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safe language restore
      setLangState(saved);
    }
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    window.localStorage.setItem(LS_KEY, l);
    // fire-and-forget: persist preference on the profile
    void fetch("/api/opcha/profile", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lang: l }),
    }).catch(() => {});
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      let s = dict[lang][key] ?? dict.en[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
      }
      return s;
    },
    [lang]
  );

  const asDate = (iso: string | Date) => (typeof iso === "string" ? new Date(iso) : iso);

  const fmtDate = useCallback(
    (iso: string | Date | null | undefined, withYear = true) => {
      if (!iso) return "—";
      const d = asDate(iso);
      try {
        return new Intl.DateTimeFormat(LOCALE[lang], {
          timeZone: DHAKA_TZ,
          day: "numeric",
          month: "short",
          year: withYear ? "numeric" : undefined,
        }).format(d);
      } catch {
        return String(iso);
      }
    },
    [lang]
  );

  const fmtDateTime = useCallback(
    (iso: string | Date | null | undefined) => {
      if (!iso) return "—";
      const d = asDate(iso);
      try {
        return new Intl.DateTimeFormat(LOCALE[lang], {
          timeZone: DHAKA_TZ,
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }).format(d);
      } catch {
        return String(iso);
      }
    },
    [lang]
  );

  const fmtTime = useCallback(
    (iso: string | Date | null | undefined) => {
      if (!iso) return "—";
      const d = asDate(iso);
      try {
        return new Intl.DateTimeFormat(LOCALE[lang], {
          timeZone: DHAKA_TZ,
          hour: "2-digit",
          minute: "2-digit",
        }).format(d);
      } catch {
        return String(iso);
      }
    },
    [lang]
  );

  const fmtNum = useCallback((n: number) => new Intl.NumberFormat(LOCALE[lang]).format(n), [lang]);

  const value = useMemo(
    () => ({ lang, setLang, t, fmtDate, fmtDateTime, fmtTime, fmtNum }),
    [lang, setLang, t, fmtDate, fmtDateTime, fmtTime, fmtNum]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useI18n outside OpchaI18nProvider");
  return ctx;
}
