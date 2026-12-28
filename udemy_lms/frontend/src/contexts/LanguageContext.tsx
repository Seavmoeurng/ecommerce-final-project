"use client";

import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { LANGUAGE_COOKIE, LOCALES, translate, type Language } from "@/lib/i18n";

interface LanguageContextValue {
  language: Language;
  /** For dates: the preferred locale, then fallbacks. */
  locale: string[];
  setLanguage: (language: Language) => void;
  t: (text: string, ...values: (string | number | null | undefined)[]) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export function LanguageProvider({
  initialLanguage,
  children,
}: {
  initialLanguage: Language;
  children: React.ReactNode;
}) {
  const [language, setState] = useState(initialLanguage);

  // A cookie, not local storage, so the server renders the right language from the first paint.
  const setLanguage = useCallback((next: Language) => {
    document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
    document.documentElement.lang = next;
    setState(next);
  }, []);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      locale: LOCALES[language],
      setLanguage,
      t: (text, ...values) => translate(language, text, ...values),
    }),
    [language, setLanguage]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useI18n(): LanguageContextValue {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("useI18n must be used inside LanguageProvider");
  return value;
}
