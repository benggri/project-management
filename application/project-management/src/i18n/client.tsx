"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { createTranslatorFor, type Translator } from "./translator";
import type { Locale, Messages } from "./types";

const LocaleContext = createContext<Locale>("ko");
const MessagesContext = createContext<Messages | null>(null);

function HtmlLang({ locale }: { locale: Locale }) {
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return null;
}

// 서버가 현재 언어의 사전만 넘기므로 클라이언트 번들에는 사전이 들어가지 않는다.
export function I18nProvider({
  locale,
  messages,
  children,
}: Readonly<{ locale: Locale; messages: Messages; children: ReactNode }>) {
  return (
    <LocaleContext.Provider value={locale}>
      <MessagesContext.Provider value={messages}>
        <HtmlLang locale={locale} />
        {children}
      </MessagesContext.Provider>
    </LocaleContext.Provider>
  );
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

export function useT(): Translator {
  const locale = useLocale();
  const messages = useContext(MessagesContext);
  if (!messages) throw new Error("useT must be used inside I18nProvider");
  return useMemo(() => createTranslatorFor(locale, messages), [locale, messages]);
}
