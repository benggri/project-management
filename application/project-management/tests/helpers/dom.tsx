import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ReactNode } from "react";
import { afterEach, vi } from "vitest";
import { I18nProvider } from "@/tests/helpers/provider";
import { msg } from "@/i18n/types";
import type { WriteResult } from "@/lib/write/result";

// jsdom reports 0 for layout sizes; virtualized lists would render nothing.
Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 800 });
Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 1200 });
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

export const ALLOW = { allowed: true, via: "user" } as const;
export const DENY = { allowed: false, reason: msg("pm.permission.notEditableHere") } as const;
export const ok: WriteResult = { ok: true, message: msg("pm.board.sameStatus"), links: [] };
export const bad: WriteResult = { ok: false, code: "invalid", message: msg("write.conflict"), links: [] };

// Stand-in for next/link: `vi.mock("next/link", async () => (await import("@/tests/helpers/dom")).linkMock)`
export const linkMock = {
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
};

let root: Root | null = null;
export let host: HTMLElement;

async function teardown() {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
}

export async function mount(node: ReactNode, locale: "ko" | "en" = "en") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await teardown();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<I18nProvider locale={locale}>{node}</I18nProvider>));
  return host;
}

export const rerender = (node: ReactNode, locale: "ko" | "en" = "en") =>
  act(async () => root!.render(<I18nProvider locale={locale}>{node}</I18nProvider>));

export const byText = <T extends HTMLElement = HTMLElement>(sel: string, text: string) =>
  [...host.querySelectorAll<T>(sel)].find((e) => e.textContent?.trim() === text)!;
export const byLabel = (label: string) => host.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
export const q = <T extends Element = HTMLElement>(sel: string) => host.querySelector<T>(sel)!;
export const qa = <T extends Element = HTMLElement>(sel: string) => [...host.querySelectorAll<T>(sel)];

export const click = (el: Element) => act(async () => (el as HTMLElement).click());
export const submit = (form: HTMLFormElement) =>
  act(async () => void form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
export const open = (el: Element) =>
  act(async () => {
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"])
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
  });
export const key = (el: Element, k: string, init: KeyboardEventInit = {}) =>
  act(
    async () =>
      void el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init })),
  );

// Clicks a sortable column header `times` times and returns its aria-sort after each click.
export async function sortCycle(name: string, times: number) {
  const states: (string | null)[] = [];
  for (let i = 0; i < times; i++) {
    const button = qa("th button").find((b) => b.textContent === name)!;
    await click(button);
    states.push(button.closest("th")!.getAttribute("aria-sort"));
  }
  return states;
}

export function type(el: Element, value: string) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  return act(async () => {
    setter.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

afterEach(async () => {
  await teardown();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
