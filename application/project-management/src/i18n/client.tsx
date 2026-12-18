"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { createTranslator, type Translator } from "./translate";
import type { Locale } from "./types";

const LocaleContext = createContext<Locale>("ko");

function HtmlLang({ locale }: { locale: Locale }) {
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return null;
}

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <LocaleContext.Provider value={locale}>
      <HtmlLang locale={locale} />
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

export function useT(): Translator {
  const locale = useLocale();
  return useMemo(() => createTranslator(locale), [locale]);
}
