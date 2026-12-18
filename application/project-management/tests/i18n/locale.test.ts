import { beforeEach, describe, expect, it, vi } from "vitest";

const set = vi.fn();
vi.mock("next/headers", () => ({ cookies: async () => ({ set }) }));

import { setLocaleAction } from "@/i18n/actions";
import { resolveLocale } from "@/i18n/locale";

describe("resolveLocale", () => {
  it.each([
    [undefined, null, "ko"],
    ["en", "ko", "en"],
    ["fr", "en-US,en;q=0.9", "en"],
    [undefined, "ko;q=0.1, en;q=0.9", "en"],
    [undefined, "fr, *", "ko"],
    [undefined, "en-GB", "en"],
    [undefined, "", "ko"],
    [undefined, "ko, en", "ko"],
    [undefined, "en;q=0, ko;q=0.1", "ko"],
  ])("cookie=%s accept-language=%s -> %s", (cookie, accept, expected) => {
    expect(resolveLocale(cookie, accept)).toBe(expected);
  });
});

describe("setLocaleAction", () => {
  beforeEach(() => set.mockClear());

  it("setLocale ignores unknown", async () => {
    const form = new FormData();
    form.set("locale", "fr");
    await setLocaleAction(null, form);
    await setLocaleAction(null, new FormData());
    expect(set).not.toHaveBeenCalled();
  });

  it("writes the cookie for a known locale", async () => {
    const form = new FormData();
    form.set("locale", "en");
    await setLocaleAction(null, form);
    expect(set).toHaveBeenCalledWith("pm-locale", "en", { maxAge: 31536000, path: "/", sameSite: "lax" });
  });
});
