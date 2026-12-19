// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const setLocale = vi.fn(async () => null);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/i18n/actions", () => ({ setLocaleAction: (...args: unknown[]) => setLocale(...(args as [])) }));

import { LocalTime } from "@/components/dashboard/local-time";
import { LocaleSwitcher } from "@/components/shell/locale-switcher";
import { I18nProvider } from "@/tests/helpers/provider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;

function mount(node: React.ReactNode) {
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() => root!.render(node));
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe("LocaleSwitcher", () => {
  it("LocaleSwitcher changes locale and refreshes", async () => {
    const container = mount(
      <I18nProvider locale="en">
        <LocaleSwitcher />
      </I18nProvider>,
    );
    const select = container.querySelector("select")!;
    expect(select.getAttribute("aria-label")).toBe("Language");
    expect(select.value).toBe("en");
    expect([...select.options].map((o) => o.textContent)).toEqual(["한국어", "English"]);
    expect([...select.options].map((o) => o.lang)).toEqual(["ko", "en"]);
    await act(async () => {
      select.value = "ko";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(setLocale).toHaveBeenCalledTimes(1);
    const form = (setLocale.mock.calls[0] as unknown as [unknown, FormData])[1];
    expect(form.get("locale")).toBe("ko");
    expect(refresh).toHaveBeenCalled();
  });
});

describe("LocaleSwitcher while saving", () => {
  it("ignores a second change until the first finishes and flags itself busy", async () => {
    let finish!: () => void;
    setLocale.mockImplementationOnce(() => new Promise<null>((r) => (finish = () => r(null))));
    const container = mount(
      <I18nProvider locale="en">
        <LocaleSwitcher />
      </I18nProvider>,
    );
    const select = container.querySelector("select")!;
    const change = (value: string) =>
      act(async () => {
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
    await change("ko");
    expect(select.getAttribute("aria-busy")).toBe("true");
    await change("en");
    expect(setLocale).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(select.getAttribute("aria-busy")).toBe("false");
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("LocalTime", () => {
  it("LocalTime formats with the provider locale", async () => {
    const iso = "2026-12-19T15:30:00Z";
    const spy = vi.spyOn(Date.prototype, "toLocaleTimeString");
    mount(
      <I18nProvider locale="en">
        <LocalTime iso={iso} />
      </I18nProvider>,
    );
    await act(async () => {});
    expect(spy).toHaveBeenCalledWith("en", expect.anything());
    spy.mockRestore();
  });
});
