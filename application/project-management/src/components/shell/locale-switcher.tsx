"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { nativeSelectClass } from "@/components/shared/field-styles";
import { setLocaleAction } from "@/i18n/actions";
import { useLocale, useT } from "@/i18n/client";
import { LOCALES } from "@/i18n/locale";
import { LOCALE_NAMES } from "@/i18n/messages/ko/locale-names";
import { cn } from "@/lib/utils";

export function LocaleSwitcher({ className }: { className?: string }) {
  const locale = useLocale();
  const { t } = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function change(value: string) {
    startTransition(async () => {
      const form = new FormData();
      form.set("locale", value);
      await setLocaleAction(null, form);
      router.refresh();
    });
  }

  return (
    <select
      aria-label={t("common.language")}
      aria-busy={pending}
      value={locale}
      disabled={pending}
      onChange={(e) => change(e.target.value)}
      className={cn(nativeSelectClass, className)}
    >
      {LOCALES.map((l) => (
        <option key={l} value={l} lang={l}>
          {LOCALE_NAMES[l]}
        </option>
      ))}
    </select>
  );
}
