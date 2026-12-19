import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ cookie: undefined as string | undefined, accept: null as string | null }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (h.cookie ? { value: h.cookie } : undefined) }),
  headers: async () => ({ get: () => h.accept }),
}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

import { getLocale, getT } from "@/i18n/server";

describe("server locale", () => {
  beforeEach(() => {
    h.cookie = undefined;
    h.accept = null;
  });

  it("prefers the cookie over Accept-Language", async () => {
    h.cookie = "en";
    h.accept = "ko-KR,ko;q=0.9";
    expect(await getLocale()).toBe("en");
  });

  it("falls back to Accept-Language, then to Korean", async () => {
    h.accept = "en-US,en;q=0.9";
    expect(await getLocale()).toBe("en");
    h.accept = null;
    expect(await getLocale()).toBe("ko");
  });

  it("returns a translator bound to the resolved locale", async () => {
    h.cookie = "en";
    const t = await getT();
    expect(t.t("forms.cancel")).toBe("Cancel");
  });
});
