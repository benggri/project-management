"use server";

import { cookies } from "next/headers";
import { isLocale, LOCALE_COOKIE, LOCALE_MAX_AGE } from "./locale";

export async function setLocaleAction(_prev: unknown, form: FormData): Promise<null> {
  const locale = form.get("locale");
  if (isLocale(locale)) {
    (await cookies()).set(LOCALE_COOKIE, locale, { maxAge: LOCALE_MAX_AGE, path: "/", sameSite: "lax" });
  }
  return null;
}
