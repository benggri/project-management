import { beforeEach, describe, expect, it, vi } from "vitest";

const destroy = vi.fn();
const session: { tokens?: { accessToken: string }; destroy: typeof destroy } = { destroy };
const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({ redirect: (u: string) => redirect(u) }));
vi.mock("@/lib/session", () => ({ getSession: async () => session }));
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
});

describe("withVcs", () => {
  it("redirects to /api/auth/session-expired on VcsAuthError", async () => {
    await expect(withVcs(async () => { throw new VcsAuthError("401"); })).rejects.toThrow(
      "NEXT_REDIRECT:/api/auth/session-expired",
    );
    expect(destroy).not.toHaveBeenCalled();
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
