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

vi.mock("next/server", async (orig) => ({
  ...(await orig<typeof import("next/server")>()),
  connection: async () => {},
}));

import { GET as login } from "@/app/api/auth/login/route";
import { GET as callback } from "@/app/api/auth/callback/github/route";
import { GET as sessionExpired } from "@/app/api/auth/session-expired/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { env, githubApiUrl, githubOAuthUrl } from "@/lib/env";
import { getSession, sessionOptions } from "@/lib/session";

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
  it("rejects APP_BASE_URL that is not an http(s) URL", () => {
    for (const bad of ["not a url", "ftp://example.com", "localhost:3000"]) {
      process.env.APP_BASE_URL = bad;
      expect(() => env()).toThrow(/APP_BASE_URL/);
    }
  });
  it("defaults and overrides GitHub API/OAuth URLs", () => {
    delete process.env.GITHUB_API_URL;
    delete process.env.GITHUB_OAUTH_URL;
    expect(githubApiUrl()).toBe("https://api.github.com");
    expect(githubOAuthUrl()).toBe("https://github.com");
    process.env.GITHUB_API_URL = "https://ghe.example.com/api/v3/";
    process.env.GITHUB_OAUTH_URL = "http://localhost:4010";
    expect(githubApiUrl()).toBe("https://ghe.example.com/api/v3");
    expect(githubOAuthUrl()).toBe("http://localhost:4010");
    delete process.env.GITHUB_API_URL;
    delete process.env.GITHUB_OAUTH_URL;
  });
  it("rejects invalid GITHUB_API_URL / GITHUB_OAUTH_URL", () => {
    process.env.GITHUB_API_URL = "ftp://x";
    expect(() => githubApiUrl()).toThrow(/GITHUB_API_URL/);
    process.env.GITHUB_OAUTH_URL = "not a url";
    expect(() => githubOAuthUrl()).toThrow(/GITHUB_OAUTH_URL/);
    delete process.env.GITHUB_API_URL;
    delete process.env.GITHUB_OAUTH_URL;
  });
  it("strips trailing slash from APP_BASE_URL", () => {
    process.env.APP_BASE_URL = "https://pm.example.com//";
    expect(env().appBaseUrl).toBe("https://pm.example.com");
  });
});

describe("session options", () => {
  it("sets hardened cookie options, secure only when APP_BASE_URL is https", () => {
    process.env.APP_BASE_URL = "https://pm.example.com";
    const secure = sessionOptions();
    expect(secure.cookieName).toBe("pm_session");
    expect(secure.cookieOptions).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", secure: true });
    process.env.APP_BASE_URL = "http://localhost:3100";
    expect(sessionOptions().cookieOptions?.secure).toBe(false);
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

  it.each([
    ["token endpoint", "https://github.com/login/oauth/access_token", "post"],
    ["user endpoint", "https://api.github.com/user", "get"],
  ] as const)("callback redirects to error=auth and clears state on %s 500", async (_n, url, method) => {
    await login();
    const state = (await getSession()).oauthState!;
    server.use(
      http.post("https://github.com/login/oauth/access_token", () =>
        HttpResponse.json({ access_token: "tok" }),
      ),
      http[method](url, () => new HttpResponse("boom", { status: 500 })),
    );
    const res = await cb(`state=${state}&code=c`);
    expect(res.headers.get("location")).toBe(`${BASE}/login?error=auth`);
    const session = await getSession();
    expect(session.oauthState).toBeUndefined();
    expect(session.tokens).toBeUndefined();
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
    const session = await getSession();
    expect(session.oauthState).toBeUndefined();
    expect(session.tokens).toBeUndefined();
    expect(session.login).toBeUndefined();
  });

  describe("session-expired", () => {
    const seed = async (tokens: boolean) => {
      const session = await getSession();
      if (tokens) session.tokens = { accessToken: "tok" };
      await session.save();
    };
    const probe = (status: number) =>
      server.use(
        http.get("https://api.github.com/user", () =>
          status === 200
            ? HttpResponse.json({ login: "alice", name: "Alice", avatar_url: "a" })
            : new HttpResponse("x", { status }),
        ),
      );

    it("destroys session when probe returns 401", async () => {
      await seed(true);
      probe(401);
      const res = await sessionExpired();
      expect(res.headers.get("location")).toBe(`${BASE}/login?error=expired`);
      expect((await getSession()).tokens).toBeUndefined();
    });

    it("keeps session and goes to /repos when token is still valid", async () => {
      await seed(true);
      probe(200);
      const res = await sessionExpired();
      expect(res.headers.get("location")).toBe(`${BASE}/repos`);
      expect((await getSession()).tokens?.accessToken).toBe("tok");
    });

    it("goes to /login without tokens", async () => {
      await seed(false);
      const res = await sessionExpired();
      expect(res.headers.get("location")).toBe(`${BASE}/login`);
    });

    it("keeps session and goes to error=auth on non-auth probe failure", async () => {
      await seed(true);
      probe(500);
      const res = await sessionExpired();
      expect(res.headers.get("location")).toBe(`${BASE}/login?error=auth`);
      expect((await getSession()).tokens?.accessToken).toBe("tok");
    });
  });
});
