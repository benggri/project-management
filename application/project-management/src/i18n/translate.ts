import { en } from "./messages/en";
import { ko } from "./messages/ko";
import { createTranslatorFor, type Translator } from "./translator";
import type { Locale, Messages } from "./types";

export type { Translator };

export const dictionaries: Record<Locale, Messages> = { ko, en };
const cache = new Map<Locale, Translator>();

export function createTranslator(locale: Locale): Translator {
  const cached = cache.get(locale);
  if (cached) return cached;
  const translator = createTranslatorFor(locale, dictionaries[locale], ko);
  cache.set(locale, translator);
  return translator;
}
