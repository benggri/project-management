"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const HEADER_MENU_SLOT_ID = "header-menu-slot";

// 헤더(상위 레이아웃)와 저장소 사이드바(하위 레이아웃)가 서로 다른 트리라서, 헤더가 등록한 자리에 포털로 넣는다.
let slotEl: HTMLElement | null = null;
const listeners = new Set<() => void>();

function register(el: HTMLElement | null) {
  slotEl = el;
  listeners.forEach((l) => l());
}

// 자리는 하나뿐이라는 전제: 다른 자리가 이미 등록됐다면 먼저 정리되는 자리가 현재 자리를 지우지 않는다.
function unregister(el: HTMLElement) {
  if (slotEl === el) register(null);
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function HeaderMenuSlot() {
  const ref = (el: HTMLDivElement | null) => {
    if (!el) return;
    register(el);
    return () => unregister(el);
  };
  return <div ref={ref} id={HEADER_MENU_SLOT_ID} className="flex shrink-0 items-center empty:hidden md:hidden" />;
}

export function HeaderMenuPortal({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(subscribe, () => slotEl, () => null);
  return slot ? createPortal(children, slot) : null;
}
