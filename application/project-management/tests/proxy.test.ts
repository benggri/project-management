import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sealData, unsealData } from "iron-session";
import { NextRequest } from "next/server";

const refresh = vi.fn();
vi.mock("@/lib/vcs", async (orig) => ({
  ...(await orig<typeof import("@/lib/vcs")>()),
  getOAuthProvider: () => ({ refresh }),
}));

import { proxy, config } from "@/proxy";
import { __resetRefreshForTests } from "@/lib/auth/refresh";
import { VcsAuthError } from "@/lib/vcs/types";

const BASE = "https://pm.example.com";
const PASSWORD = "x".repeat(32);
const now = 1_800_000_000_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  vi.stubEnv("GITHUB_CLIENT_ID", "cid");
  vi.stubEnv("GITHUB_CLIENT_SECRET", "csecret");
  vi.stubEnv("AUTH_SECRET", PASSWORD);
  vi.stubEnv("APP_BASE_URL", BASE);
  vi.stubEnv("GITHUB_APP_ID", "12345");
  vi.stubEnv("GITHUB_APP_PRIVATE_KEY", "pem");
  vi.stubEnv("GITHUB_APP_SLUG", "my-app");
  refresh.mockReset();
  __resetRefreshForTests();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const tokens = (over = {}) => ({
  accessToken: "old",
  refreshToken: "r1",
  expiresAt: now + 5 * 60_000,
  refreshExpiresAt: now + 3_600_000,
  ...over,
});
const seal = (t: object, extra = {}) =>
  sealData({ authMode: "app", login: "alice", tokens: t, ...extra }, { password: PASSWORD });

async function req(path: string, sealed?: string, init: { headers?: Record<string, string>; method?: string } = {}) {
  const headers = new Headers(init.headers);
  if (sealed) headers.set("cookie", `other=1; pm_session=${sealed}; theme=dark`);
  return new NextRequest(`${BASE}${path}`, { method: init.method, headers });
}

// Relies on Next internal x-middleware-request-* headers for forwarded request headers (verified on Next 16.5).
const forwarded = (res: Response, name: string) => res.headers.get(`x-middleware-request-${name}`);
const setCookie = (res: Response) => res.headers.get("set-cookie") ?? "";
const sessionFrom = (cookieHeader: string) => {
  const m = /pm_session=([^;]*)/.exec(cookieHeader);
  return unsealData<{ tokens?: { accessToken: string }; login?: string }>(decodeURIComponent(m![1]), {
    password: PASSWORD,
  });
};

describe("proxy", () => {
  it("matcher excludes static assets, api/auth and login", () => {
    const re = new RegExp(`^${config.matcher[0]}$`);
    expect(re.test("/repos/acme/app")).toBe(true);
    expect(re.test("/_next/static/a.js")).toBe(false);
    expect(re.test("/api/auth/session-expired")).toBe(false);
    expect(re.test("/login")).toBe(false);
  });

  it("proxy does nothing in oauth mode", async () => {
    vi.stubEnv("GITHUB_APP_ID", "");
    const res = await proxy(await req("/repos", await seal(tokens({ expiresAt: now - 1 }))));
    expect(refresh).not.toHaveBeenCalled();
    expect(setCookie(res)).toBe("");
    expect(res.status).toBe(200);
  });

  it("proxy skips when token fresh", async () => {
    const res = await proxy(await req("/repos", await seal(tokens({ expiresAt: now + 11 * 60_000 }))));
    expect(refresh).not.toHaveBeenCalled();
    expect(setCookie(res)).toBe("");
  });

  it("proxy refreshes near expiry and sets both response cookie and forwarded request cookie", async () => {
    refresh.mockResolvedValue({
      accessToken: "new",
      refreshToken: "r2",
      expiresAt: now + 8 * 3_600_000,
      refreshExpiresAt: now + 7_200_000,
    });
    const res = await proxy(await req("/repos", await seal(tokens())));
    expect(refresh).toHaveBeenCalledWith("r1");
    const set = setCookie(res);
    expect((await sessionFrom(set)).tokens?.accessToken).toBe("new");
    expect((await sessionFrom(set)).login).toBe("alice");
    expect(set).toContain("Max-Age=7140");
    const fwd = forwarded(res, "cookie")!;
    expect((await sessionFrom(fwd)).tokens?.accessToken).toBe("new");
    expect(fwd).toContain("other=1");
    expect(fwd).toContain("theme=dark");
  });

  it("proxy keeps session on transient failure", async () => {
    refresh.mockRejectedValue(new Error("502"));
    const res = await proxy(await req("/repos", await seal(tokens())));
    expect(res.status).toBe(200);
    expect(setCookie(res)).toBe("");
    expect((await sessionFrom(forwarded(res, "cookie")!)).tokens?.accessToken).toBe("old");
  });

  it("proxy clears session on auth failure and redirects page requests to /login?error=expired", async () => {
    refresh.mockRejectedValue(new VcsAuthError("bad_refresh_token"));
    const res = await proxy(await req("/repos", await seal(tokens())));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`${BASE}/login?error=expired`);
    expect(setCookie(res)).toMatch(/pm_session=;/);
  });

  it("proxy treats passed refreshExpiresAt as auth failure without calling refresh", async () => {
    const res = await proxy(await req("/repos", await seal(tokens({ refreshExpiresAt: now - 1 }))));
    expect(refresh).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(`${BASE}/login?error=expired`);
  });

  it("proxy passes through a fresh access token even if refreshExpiresAt has passed", async () => {
    const res = await proxy(
      await req("/repos", await seal(tokens({ expiresAt: now + 11 * 60_000, refreshExpiresAt: now - 1 }))),
    );
    expect(refresh).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(setCookie(res)).toBe("");
  });

  it("proxy clears session without redirect for server action requests", async () => {
    refresh.mockRejectedValue(new VcsAuthError("bad_refresh_token"));
    const res = await proxy(
      await req("/repos", await seal(tokens()), { method: "POST", headers: { "next-action": "abc" } }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(setCookie(res)).toMatch(/pm_session=;/);
    const fwd = forwarded(res, "cookie")!;
    expect(fwd).not.toContain("pm_session");
    expect(fwd).toContain("theme=dark");
  });

  it("proxy sets x-pm-path", async () => {
    const res = await proxy(await req("/repos/acme/app?tab=x", undefined, { headers: { "x-pm-path": "/spoof" } }));
    expect(forwarded(res, "x-pm-path")).toBe("/repos/acme/app?tab=x");
  });

  it("proxy ignores sessions from another mode or with broken seal", async () => {
    const res = await proxy(await req("/repos", await seal(tokens(), { authMode: "oauth" })));
    expect(refresh).not.toHaveBeenCalled();
    expect(setCookie(res)).toBe("");
    const bad = await proxy(await req("/repos", "garbage"));
    expect(bad.status).toBe(200);
  });
});
