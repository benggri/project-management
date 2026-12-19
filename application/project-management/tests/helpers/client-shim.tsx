import { createTranslator } from "@/i18n/translate";
import type { Translator } from "@/i18n/translator";
import { useLocale, useT as useProvidedT } from "../../src/i18n/client";

export * from "../../src/i18n/client";

// 공급자 없이 렌더한 테스트는 서버가 사전을 넘기는 대신 두 언어 사전에서 직접 읽는다.
export function useT(): Translator {
  const locale = useLocale();
  try {
    return useProvidedT();
  } catch {
    return createTranslator(locale);
  }
}
