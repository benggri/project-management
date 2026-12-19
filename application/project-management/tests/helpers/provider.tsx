import type { ReactNode } from "react";
import { I18nProvider as Provider } from "@/i18n/client";
import { dictionaries } from "@/i18n/translate";
import type { Locale } from "@/i18n/types";

// 실제 앱에서는 서버 레이아웃이 현재 언어의 사전을 넘긴다. 테스트는 같은 사전을 여기서 채운다.
export function I18nProvider({ locale, children }: Readonly<{ locale: Locale; children: ReactNode }>) {
  return (
    <Provider locale={locale} messages={dictionaries[locale]}>
      {children}
    </Provider>
  );
}
