"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const HEADER_MENU_SLOT_ID = "header-menu-slot";

// 헤더(상위 레이아웃)와 저장소 사이드바(하위 레이아웃)가 서로 다른 트리라서, 헤더가 비워 둔 자리에 포털로 넣는다.
export function HeaderMenuSlot() {
  return <div id={HEADER_MENU_SLOT_ID} className="flex shrink-0 items-center empty:hidden md:hidden" />;
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}

export function HeaderMenuPortal({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(
    subscribe,
    () => document.getElementById(HEADER_MENU_SLOT_ID),
    () => null,
  );
  return slot ? createPortal(children, slot) : null;
}
