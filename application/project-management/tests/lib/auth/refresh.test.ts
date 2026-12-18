import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("@/lib/vcs", async (orig) => ({
  ...(await orig<typeof import("@/lib/vcs")>()),
  getOAuthProvider: () => ({ refresh }),
}));

import { __resetRefreshForTests, needsRefresh, refreshExpired, refreshTokens, safeNext } from "@/lib/auth/refresh";

const next = { accessToken: "new", refreshToken: "r2", expiresAt: 9e12 };

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockReset();
  refresh.mockResolvedValue(next);
  __resetRefreshForTests();
});
afterEach(() => vi.useRealTimers());

describe("refreshTokens", () => {
  it("single-flight shares one refresh", async () => {
    const results = await Promise.all([refreshTokens("r1"), refreshTokens("r1"), refreshTokens("r1")]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(results).toEqual([next, next, next]);
  });

  it("late caller within 60s gets same tokens", async () => {
    await refreshTokens("r1");
    await vi.advanceTimersByTimeAsync(59_000);
    await expect(refreshTokens("r1")).resolves.toEqual(next);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("after 60s refreshes again", async () => {
    await refreshTokens("r1");
    await vi.advanceTimersByTimeAsync(60_000);
    await refreshTokens("r1");
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("failure is not remembered", async () => {
    refresh.mockRejectedValueOnce(new Error("boom"));
    await expect(refreshTokens("r1")).rejects.toThrow("boom");
    await expect(refreshTokens("r1")).resolves.toEqual(next);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});

describe("needsRefresh / refreshExpired", () => {
  const now = 1_000_000;
  it("needs refresh only with refreshToken and expiry within 10 minutes", () => {
    expect(needsRefresh(undefined, now)).toBe(false);
    expect(needsRefresh({ accessToken: "a" }, now)).toBe(false);
    expect(needsRefresh({ accessToken: "a", expiresAt: now }, now)).toBe(false);
    expect(needsRefresh({ accessToken: "a", refreshToken: "r", expiresAt: now + 600_000 }, now)).toBe(false);
    expect(needsRefresh({ accessToken: "a", refreshToken: "r", expiresAt: now + 599_999 }, now)).toBe(true);
    expect(needsRefresh({ accessToken: "a", refreshToken: "r", expiresAt: now - 1 }, now)).toBe(true);
  });

  it("refreshExpired when refreshExpiresAt has passed", () => {
    expect(refreshExpired({ accessToken: "a" }, now)).toBe(false);
    expect(refreshExpired({ accessToken: "a", refreshExpiresAt: now + 1 }, now)).toBe(false);
    expect(refreshExpired({ accessToken: "a", refreshExpiresAt: now }, now)).toBe(true);
  });
});

describe("safeNext", () => {
  it("safeNext rejects protocol-relative and api paths", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "/api/auth/logout", "evil", "", null]) {
      expect(safeNext(bad)).toBe("/repos");
    }
    expect(safeNext("/repos/acme/app?tab=x")).toBe("/repos/acme/app?tab=x");
  });
});
