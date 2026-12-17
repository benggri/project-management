"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

export function LocalTime({ iso }: { iso: string }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const text = mounted ? new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : null;
  return <time dateTime={iso}>{text}</time>;
}
