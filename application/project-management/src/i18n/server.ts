import { cookies, headers } from "next/headers";
import { cache } from "react";
import { LOCALE_COOKIE, resolveLocale } from "./locale";
import { createTranslator, type Translator } from "./translate";
import type { Locale } from "./types";

export const getLocale = cache(async (): Promise<Locale> => {
  const [jar, h] = await Promise.all([cookies(), headers()]);
  return resolveLocale(jar.get(LOCALE_COOKIE)?.value, h.get("accept-language"));
});

export async function getT(): Promise<Translator> {
  return createTranslator(await getLocale());
}
