"use client";

import { useSyncExternalStore } from "react";
import { useLocale } from "@/i18n/client";

const subscribe = () => () => {};

export function LocalTime({ iso }: { iso: string }) {
  const locale = useLocale();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const text = mounted ? new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : null;
  return <time dateTime={iso}>{text}</time>;
}
