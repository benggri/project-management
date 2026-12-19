import { msg } from "@/i18n/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WriteResult } from "@/lib/write/result";

const vcs = {};
const change = vi.fn<(...a: unknown[]) => Promise<WriteResult>>();
const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("@/i18n/server", () => ({ getLocale: async () => "ko" }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => redirect(u) }));
vi.mock("@/lib/with-vcs", () => ({ withVcs: async (fn: (v: unknown) => unknown) => fn(vcs) }));
vi.mock("@/lib/write/context", () => ({ loadRepoState: async () => ({ repo: "state" }) }));
vi.mock("@/lib/write/lifecycle", () => ({ changeLifecycle: (...a: unknown[]) => change(...a) }));
vi.mock("@/lib/write/revalidate", () => ({ revalidateRepoLayout: vi.fn(), wroteSomething: () => false }));

import { changeLifecycleAction } from "@/app/repos/[owner]/[repo]/docs/[...path]/actions";

const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const fields = { owner: "o", repo: "r", path: "docs/a.md", baseBlobSha: "s", method: "retire", reason: "x" };

beforeEach(() => {
  change.mockReset();
  redirect.mockClear();
});

describe("changeLifecycleAction", () => {
  it("passes form fields to changeLifecycle and omits absent ones", async () => {
    change.mockResolvedValue({ ok: true, message: msg("pm.passthrough", { text: "m" }), links: [] });
    const r = await changeLifecycleAction(null, form(fields));
    expect(r).toMatchObject({ ok: true });
    expect(change).toHaveBeenCalledWith(vcs, { repo: "state" }, {
      path: "docs/a.md",
      baseBlobSha: "s",
      method: "retire",
      title: undefined,
      body: undefined,
      target: undefined,
      reason: "x",
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("redirects when the result has redirectTo", async () => {
    change.mockResolvedValue({ ok: true, message: msg("pm.passthrough", { text: "m" }), links: [], redirectTo: "/repos/o/r/reviews/3" });
    await expect(changeLifecycleAction(null, form(fields))).rejects.toThrow("NEXT_REDIRECT:/repos/o/r/reviews/3");
  });

  it("does not redirect on failure", async () => {
    change.mockResolvedValue({ ok: false, code: "invalid", message: msg("pm.passthrough", { text: "m" }), links: [] });
    const r = await changeLifecycleAction(null, form(fields));
    expect(r.ok).toBe(false);
    expect(redirect).not.toHaveBeenCalled();
  });
});
