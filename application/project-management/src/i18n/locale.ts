import type { Locale } from "./types";

export const LOCALES: readonly Locale[] = ["ko", "en"];
export const LOCALE_COOKIE = "pm-locale";
export const LOCALE_MAX_AGE = 31536000;

export const isLocale = (value: unknown): value is Locale => value === "ko" || value === "en";

function fromAcceptLanguage(header: string | null): Locale | null {
  let best: { locale: Locale; q: number } | null = null;
  for (const item of (header ?? "").split(",")) {
    const [range, ...params] = item.trim().split(";");
    const primary = range.trim().toLowerCase().split("-")[0];
    if (!isLocale(primary)) continue;
    const qParam = params.map((p) => p.trim()).find((p) => p.toLowerCase().startsWith("q="));
    const q = qParam === undefined ? 1 : Number(qParam.slice(2));
    if (!Number.isFinite(q) || q <= 0) continue;
    if (!best || q > best.q) best = { locale: primary, q };
  }
  return best?.locale ?? null;
}

export function resolveLocale(cookie: string | undefined, acceptLanguage: string | null): Locale {
  if (isLocale(cookie)) return cookie;
  return fromAcceptLanguage(acceptLanguage) ?? "ko";
}
