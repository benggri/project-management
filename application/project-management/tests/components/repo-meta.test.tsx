// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RepoMeta } from "@/components/dashboard/repo-meta";
import { I18nProvider } from "@/tests/helpers/provider";
import { createTranslator } from "@/i18n/translate";

let locale: "ko" | "en" = "en";
vi.mock("@/i18n/server", () => ({ getT: async () => createTranslator(locale) }));

afterEach(() => vi.restoreAllMocks());

describe("RepoMeta fetched time", () => {
  it.each([
    ["en", /^Fetched \d{2}:\d{2}/, "Fetched"],
    ["ko", /\d{2}:\d{2}.* 조회$/, "조회"],
  ] as const)("wraps the time in <time> around the %s wording without warnings", async (l, shape, word) => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    locale = l;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const element = await RepoMeta({ fullName: "o/r", isPrivate: false, defaultBranch: "main", commitSha: null, fetchedAt: "2026-12-19T09:05:00Z" });
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(<I18nProvider locale={l}>{element}</I18nProvider>));
    const time = host.querySelector("time")!;
    expect(time.textContent).toMatch(/\d{2}:\d{2}/);
    const text = host.querySelector("p")!.textContent!;
    expect(text).toContain(word);
    expect(text.split(" · ").pop()).toMatch(shape);
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });
});
