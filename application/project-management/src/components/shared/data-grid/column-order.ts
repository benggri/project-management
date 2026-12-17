"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

export function normalizeColumnOrder(saved: unknown, defaults: string[]): string[] {
  if (!Array.isArray(saved) || defaults.length === 0) return defaults;
  const known = new Set(defaults);
  const result: string[] = [];
  for (const id of saved) {
    if (typeof id === "string" && known.has(id) && !result.includes(id)) result.push(id);
  }
  defaults.forEach((id, index) => {
    if (!result.includes(id)) result.splice(Math.min(index, result.length), 0, id);
  });
  const first = defaults[0];
  return [first, ...result.filter((id) => id !== first)];
}

const CHANGE_EVENT = "pm:grid:columns-change";
const storageKey = (gridId: string) => `pm:grid:${gridId}:columns`;

function readRaw(gridId: string): string | null {
  try {
    return window.localStorage.getItem(storageKey(gridId));
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function sameOrder(a: string[], b: string[]) {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

export function useColumnOrder(gridId: string, defaults: string[]) {
  // 스냅샷은 원시 문자열이라 참조가 안정적이다. 배열은 raw가 바뀔 때만 다시 만든다.
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(gridId),
    () => null,
  );
  const defaultsKey = defaults.join("\u0000");
  const order = useMemo(() => {
    const ids = defaultsKey ? defaultsKey.split("\u0000") : [];
    let parsed: unknown = null;
    if (raw !== null) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
    }
    return normalizeColumnOrder(parsed, ids);
  }, [raw, defaultsKey]);

  const setOrder = useCallback(
    (next: string[]) => {
      try {
        window.localStorage.setItem(storageKey(gridId), JSON.stringify(next));
      } catch {}
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [gridId],
  );
  const reset = useCallback(() => {
    try {
      window.localStorage.removeItem(storageKey(gridId));
    } catch {}
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, [gridId]);

  const isDefault = useMemo(() => sameOrder(order, defaultsKey ? defaultsKey.split("\u0000") : []), [order, defaultsKey]);
  return { order, setOrder, reset, isDefault };
}
