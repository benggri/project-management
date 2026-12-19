"use client";

import { useSyncExternalStore } from "react";
import { useLocale } from "@/i18n/client";

const subscribe = () => () => {};

// template은 "{time}"을 담은 문구로, 언어마다 다른 어순을 그대로 둔 채 시각만 <time>으로 감싼다.
export function LocalTime({ iso, template }: Readonly<{ iso: string; template?: string }>) {
  const locale = useLocale();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const text = mounted ? new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : null;
  const time = <time dateTime={iso}>{text}</time>;
  if (!template) return time;
  const [before, after] = template.split("{time}");
  return (
    <>
      {before}
      {time}
      {after}
    </>
  );
}
