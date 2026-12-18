import { beforeEach, describe, expect, it, vi } from "vitest";

const destroy = vi.fn();
const session: { tokens?: { accessToken: string }; authMode?: "oauth" | "app"; destroy: typeof destroy } = { destroy };
let pmPath: string | null = null;
const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({ redirect: (u: string) => redirect(u) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(pmPath ? { "x-pm-path": pmPath } : {}) }));
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSession: async () => session,
}));
vi.mock("@/lib/vcs", async (orig) => ({
  ...(await orig<typeof import("@/lib/vcs")>()),
  createVcsClient: () => ({}),
}));

import { withVcs } from "@/lib/with-vcs";
import { VcsAuthError } from "@/lib/vcs/types";

beforeEach(() => {
  destroy.mockClear();
  redirect.mockClear();
  session.tokens = { accessToken: "t" };
  session.authMode = undefined;
  pmPath = null;
  delete process.env.GITHUB_APP_ID;
});

describe("withVcs", () => {
  it("redirects to /api/auth/session-expired?next=<x-pm-path> on VcsAuthError", async () => {
    pmPath = "/repos/acme/app?tab=x";
    await expect(withVcs(async () => { throw new VcsAuthError("401"); })).rejects.toThrow(
      `NEXT_REDIRECT:/api/auth/session-expired?next=${encodeURIComponent("/repos/acme/app?tab=x")}`,
    );
    expect(destroy).not.toHaveBeenCalled();
  });

  it("falls back to /repos when x-pm-path is missing", async () => {
    await expect(withVcs(async () => { throw new VcsAuthError("401"); })).rejects.toThrow(
      "NEXT_REDIRECT:/api/auth/session-expired?next=%2Frepos",
    );
  });

  it("withVcs redirects to /login on mode mismatch", async () => {
    session.authMode = "app";
    const fn = vi.fn();
    await expect(withVcs(fn)).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(fn).not.toHaveBeenCalled();
  });

  it("passes redirects thrown inside fn through untouched", async () => {
    await expect(withVcs(async () => { throw new Error("NEXT_REDIRECT:/elsewhere"); })).rejects.toThrow(
      "NEXT_REDIRECT:/elsewhere",
    );
  });

  it("redirects to /login without tokens", async () => {
    session.tokens = undefined;
    const fn = vi.fn();
    await expect(withVcs(fn)).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(fn).not.toHaveBeenCalled();
  });

  it("rethrows other errors and returns results", async () => {
    await expect(withVcs(async () => 1)).resolves.toBe(1);
    await expect(withVcs(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(destroy).not.toHaveBeenCalled();
  });
});
