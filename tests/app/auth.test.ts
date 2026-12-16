import { beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "../msw/server";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));

import { GET as login } from "@/app/api/auth/login/route";
import { GET as callback } from "@/app/api/auth/callback/github/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { env } from "@/lib/env";
import { getSession } from "@/lib/session";

const BASE = "http://localhost:3000";

beforeEach(() => {
  jar.clear();
  process.env.GITHUB_CLIENT_ID = "cid";
  process.env.GITHUB_CLIENT_SECRET = "csecret";
  process.env.AUTH_SECRET = "x".repeat(32);
  process.env.APP_BASE_URL = BASE;
  delete process.env.VCS_PROVIDER;
});

const cb = (qs: string) => callback(new Request(`${BASE}/api/auth/callback/github?${qs}`));

describe("env", () => {
  it("throws naming missing variable", () => {
    delete process.env.GITHUB_CLIENT_ID;
    expect(() => env()).toThrow(/GITHUB_CLIENT_ID/);
  });
  it("rejects short AUTH_SECRET without leaking it", () => {
    process.env.AUTH_SECRET = "short";
    expect(() => env()).toThrow(/AUTH_SECRET/);
    expect(() => env()).not.toThrow(/short/);
  });
  it("rejects unknown VCS_PROVIDER", () => {
    process.env.VCS_PROVIDER = "gitlab";
    expect(() => env()).toThrow(/VCS_PROVIDER/);
  });
});

describe("auth routes", () => {
  it("login stores state and redirects to github authorize", async () => {
    const res = await login();
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.origin + loc.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(loc.searchParams.get("scope")).toBe("repo read:org read:user");
    expect(loc.searchParams.get("redirect_uri")).toBe(`${BASE}/api/auth/callback/github`);
    const session = await getSession();
    expect(session.oauthState).toBe(loc.searchParams.get("state"));
  });

  it("callback rejects mismatched state without token exchange", async () => {
    await login();
    const exchange = vi.fn(() => HttpResponse.json({ access_token: "t" }));
    server.use(http.post("https://github.com/login/oauth/access_token", exchange));
    const res = await cb("state=bad&code=c");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${BASE}/login?error=state`);
    expect(exchange).not.toHaveBeenCalled();
    expect((await getSession()).oauthState).toBeUndefined();
  });

  it("callback rejects missing state", async () => {
    const res = await cb("code=c");
    expect(res.headers.get("location")).toBe(`${BASE}/login?error=state`);
  });

  it("callback redirects to error=auth when exchange fails", async () => {
    await login();
    const state = (await getSession()).oauthState!;
    server.use(
      http.post("https://github.com/login/oauth/access_token", () =>
        HttpResponse.json({ error: "bad_verification_code" }),
      ),
    );
    const res = await cb(`state=${state}&code=c`);
    expect(res.headers.get("location")).toBe(`${BASE}/login?error=auth`);
  });

  it("callback stores tokens and redirects to /repos", async () => {
    await login();
    const state = (await getSession()).oauthState!;
    server.use(
      http.post("https://github.com/login/oauth/access_token", () =>
        HttpResponse.json({ access_token: "tok" }),
      ),
      http.get("https://api.github.com/user", () =>
        HttpResponse.json({ login: "alice", name: "Alice", avatar_url: "a" }),
      ),
    );
    const res = await cb(`state=${state}&code=c`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${BASE}/repos`);
    const session = await getSession();
    expect(session.tokens?.accessToken).toBe("tok");
    expect(session.login).toBe("alice");
    expect(session.oauthState).toBeUndefined();
  });

  it("logout destroys session and redirects to /login", async () => {
    await login();
    const res = await logout();
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${BASE}/login`);
    expect((await getSession()).oauthState).toBeUndefined();
  });
});
