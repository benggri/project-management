import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "../msw/server";

const jar = new Map<string, string>();
const maxAges: (number | undefined)[] = [];
const secures: (boolean | undefined)[] = [];
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string, opts?: { maxAge?: number; secure?: boolean }) => {
      maxAges.push(opts?.maxAge);
      secures.push(opts?.secure);
      jar.set(name, value);
    },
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
import { __resetRefreshForTests } from "@/lib/auth/refresh";

const BASE = "http://localhost:3000";

beforeEach(() => {
  jar.clear();
  maxAges.length = 0;
  secures.length = 0;
  __resetRefreshForTests();
  process.env.GITHUB_CLIENT_ID = "cid";
  process.env.GITHUB_CLIENT_SECRET = "csecret";
  process.env.AUTH_SECRET = "x".repeat(32);
  process.env.APP_BASE_URL = BASE;
  delete process.env.VCS_PROVIDER;
  delete process.env.GITHUB_APP_ID;
});

const appMode = () => {
  process.env.GITHUB_APP_ID = "12345";
  process.env.GITHUB_APP_PRIVATE_KEY = "pem";
  process.env.GITHUB_APP_SLUG = "my-app";
};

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

  it("login stores pkceVerifier in app mode", async () => {
    appMode();
    const res = await login();
    const loc = new URL(res.headers.get("location")!);
    expect(loc.searchParams.has("scope")).toBe(false);
    const session = await getSession();
    expect(session.pkceVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(loc.searchParams.get("code_challenge")).toBe(
      createHash("sha256").update(session.pkceVerifier!).digest("base64url"),
    );
    expect(loc.searchParams.get("code_challenge_method")).toBe("S256");
  });

  it("login and callback error paths keep an app session's refresh-based cookie lifetime", async () => {
    appMode();
    const s = await getSession();
    s.authMode = "app";
    s.tokens = { accessToken: "a", refreshToken: "r", expiresAt: Date.now() + 1000, refreshExpiresAt: Date.now() + 1_000_000 };
    await s.save();
    maxAges.length = 0;
    await login();
    expect(maxAges.at(-1)).toBeLessThanOrEqual(940);
    maxAges.length = 0;
    await cb("state=bad&code=c");
    expect(maxAges.at(-1)).toBeLessThanOrEqual(940);
  });

  it("login does not use PKCE in oauth mode", async () => {
    const loc = new URL((await login()).headers.get("location")!);
    expect(loc.searchParams.has("code_challenge")).toBe(false);
    expect((await getSession()).pkceVerifier).toBeUndefined();
  });

  it("callback passes verifier, stores authMode app and tokens, clears verifier", async () => {
    appMode();
    await login();
    const s0 = await getSession();
    const state = s0.oauthState!;
    const verifier = s0.pkceVerifier!;
    let body: Record<string, string> = {};
    server.use(
      http.post("https://github.com/login/oauth/access_token", async ({ request }) => {
        body = (await request.json()) as Record<string, string>;
        return HttpResponse.json({
          access_token: "ghu_a",
          refresh_token: "ghr_a",
          expires_in: 28800,
          refresh_token_expires_in: 15811200,
        });
      }),
      http.get("https://api.github.com/user", () =>
        HttpResponse.json({ login: "alice", name: "Alice", avatar_url: "a" }),
      ),
    );
    const res = await cb(`state=${state}&code=c`);
    expect(res.headers.get("location")).toBe(`${BASE}/repos`);
    expect(body.code_verifier).toBe(verifier);
    const session = await getSession();
    expect(session.authMode).toBe("app");
    expect(session.tokens?.accessToken).toBe("ghu_a");
    expect(session.tokens?.refreshToken).toBe("ghr_a");
    expect(session.tokens?.expiresAt).toBeGreaterThan(Date.now());
    expect(session.tokens?.refreshExpiresAt).toBeGreaterThan(Date.now());
    expect(session.pkceVerifier).toBeUndefined();
    expect(session.oauthState).toBeUndefined();
  });

  it("callback in app mode sets cookie lifetime from refresh token expiry", async () => {
    appMode();
    await login();
    const state = (await getSession()).oauthState!;
    server.use(
      http.post("https://github.com/login/oauth/access_token", () =>
        HttpResponse.json({
          access_token: "ghu_a",
          refresh_token: "ghr_a",
          expires_in: 28800,
          refresh_token_expires_in: 1000,
        }),
      ),
      http.get("https://api.github.com/user", () =>
        HttpResponse.json({ login: "alice", name: "Alice", avatar_url: "a" }),
      ),
    );
    await cb(`state=${state}&code=c`);
    expect(maxAges.at(-1)).toBeGreaterThan(900);
    expect(maxAges.at(-1)).toBeLessThanOrEqual(940);
  });

  it("callback in app mode without refresh expiry keeps the default cookie lifetime", async () => {
    appMode();
    await login();
    const state = (await getSession()).oauthState!;
    server.use(
      http.post("https://github.com/login/oauth/access_token", () => HttpResponse.json({ access_token: "ghu_a" })),
      http.get("https://api.github.com/user", () =>
        HttpResponse.json({ login: "alice", name: "Alice", avatar_url: "a" }),
      ),
    );
    await cb(`state=${state}&code=c`);
    expect(maxAges.at(-1)).toBe(14 * 24 * 3600 - 60);
  });

  it("callback in oauth mode stores authMode oauth", async () => {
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
    await cb(`state=${state}&code=c`);
    const session = await getSession();
    expect(session.authMode).toBe("oauth");
    expect(session.tokens).toEqual({ accessToken: "tok" });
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

    const expiredReq = (next?: string) =>
      new Request(`${BASE}/api/auth/session-expired${next === undefined ? "" : `?next=${encodeURIComponent(next)}`}`);
    const appTokens = (over = {}) => ({
      accessToken: "old",
      refreshToken: "r1",
      expiresAt: Date.now() + 60_000,
      refreshExpiresAt: Date.now() + 3_600_000,
      ...over,
    });
    const seedApp = async (tokens: object) => {
      appMode();
      const session = await getSession();
      session.authMode = "app";
      session.login = "alice";
      session.tokens = tokens as never;
      await session.save();
    };
    const refreshEndpoint = (body: object, status = 200) => {
      const calls: string[] = [];
      server.use(
        http.post(`${githubOAuthUrl()}/login/oauth/access_token`, async ({ request }) => {
          calls.push(await request.text());
          return HttpResponse.json(body, { status });
        }),
      );
      return calls;
    };
    const probeByToken = () =>
      server.use(
        http.get("https://api.github.com/user", ({ request }) =>
          request.headers.get("authorization")?.endsWith("old")
            ? new HttpResponse("x", { status: 401 })
            : HttpResponse.json({ login: "alice", name: "Alice", avatar_url: "a" }),
        ),
      );

    it("destroys session when probe returns 401", async () => {
      await seed(true);
      probe(401);
      const res = await sessionExpired(expiredReq());
      expect(res.headers.get("location")).toBe(`${BASE}/login?error=expired`);
      expect((await getSession()).tokens).toBeUndefined();
    });

    it("keeps session and goes to /repos when token is still valid", async () => {
      await seed(true);
      probe(200);
      const res = await sessionExpired(expiredReq());
      expect(res.headers.get("location")).toBe(`${BASE}/repos`);
      expect((await getSession()).tokens?.accessToken).toBe("tok");
    });

    it("goes to /login without tokens", async () => {
      await seed(false);
      const res = await sessionExpired(expiredReq());
      expect(res.headers.get("location")).toBe(`${BASE}/login`);
    });

    it("keeps session and goes to error=auth on non-auth probe failure", async () => {
      await seed(true);
      probe(500);
      const res = await sessionExpired(expiredReq());
      expect(res.headers.get("location")).toBe(`${BASE}/login?error=auth`);
      expect((await getSession()).tokens?.accessToken).toBe("tok");
    });

    it("keeps session and redirects to safe next when token is still valid", async () => {
      await seed(true);
      probe(200);
      const res = await sessionExpired(expiredReq("/repos/acme/app?tab=x"));
      expect(res.headers.get("location")).toBe(`${BASE}/repos/acme/app?tab=x`);
      probe(200);
      for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "/api/auth/logout"]) {
        jar.delete("pm_retry");
        const r = await sessionExpired(expiredReq(bad));
        expect(r.headers.get("location")).toBe(`${BASE}/repos`);
      }
    });

    it("second hit for the same next keeps session and stops with error=auth", async () => {
      await seed(true);
      probe(200);
      const first = await sessionExpired(expiredReq("/repos/acme/app"));
      expect(first.headers.get("location")).toBe(`${BASE}/repos/acme/app`);
      expect(jar.get("pm_retry")).toBe("/repos/acme/app");
      const second = await sessionExpired(expiredReq("/repos/acme/app"));
      expect(second.headers.get("location")).toBe(`${BASE}/login?error=auth`);
      expect(jar.has("pm_retry")).toBe(false);
      expect((await getSession()).tokens?.accessToken).toBe("tok");
    });

    it("retry cookie is secure only when APP_BASE_URL is https", async () => {
      process.env.APP_BASE_URL = "https://pm.example.com";
      await seed(true);
      probe(200);
      secures.length = 0;
      await sessionExpired(new Request(`https://pm.example.com/api/auth/session-expired?next=/repos/a`));
      expect(secures.at(-1)).toBe(true);
    });

    it("retry marker for a different next does not block and is replaced", async () => {
      await seed(true);
      probe(200);
      await sessionExpired(expiredReq("/repos/a"));
      const res = await sessionExpired(expiredReq("/repos/b"));
      expect(res.headers.get("location")).toBe(`${BASE}/repos/b`);
      expect(jar.get("pm_retry")).toBe("/repos/b");
    });

    it("app mode refreshes after confirming 401 and redirects to next", async () => {
      await seedApp(appTokens());
      probeByToken();
      const calls = refreshEndpoint({
        access_token: "ghu_new",
        refresh_token: "ghr_new",
        expires_in: 28800,
        refresh_token_expires_in: 15811200,
      });
      const res = await sessionExpired(expiredReq("/repos/acme/app"));
      expect(res.headers.get("location")).toBe(`${BASE}/repos/acme/app`);
      expect(calls).toHaveLength(1);
      const s = await getSession();
      expect(s.tokens?.accessToken).toBe("ghu_new");
      expect(s.tokens?.refreshToken).toBe("ghr_new");
      expect(s.login).toBe("alice");
      expect(maxAges.at(-2)).toBeGreaterThanOrEqual(15811200 - 62);
      expect(maxAges.at(-2)).toBeLessThanOrEqual(15811200 - 60);
      expect(maxAges.at(-1)).toBe(30);
    });

    it("app mode does not refresh when the token is still valid", async () => {
      await seedApp(appTokens());
      probe(200);
      const calls = refreshEndpoint({ access_token: "x" });
      const res = await sessionExpired(expiredReq("/repos"));
      expect(res.headers.get("location")).toBe(`${BASE}/repos`);
      expect(calls).toHaveLength(0);
      expect((await getSession()).tokens?.accessToken).toBe("old");
    });

    it("refresh auth failure destroys session → /login?error=expired", async () => {
      await seedApp(appTokens());
      probeByToken();
      refreshEndpoint({ error: "bad_refresh_token" });
      const res = await sessionExpired(expiredReq("/repos"));
      expect(res.headers.get("location")).toBe(`${BASE}/login?error=expired`);
      expect((await getSession()).tokens).toBeUndefined();
    });

    it("refresh transient failure keeps session → /login?error=auth", async () => {
      await seedApp(appTokens());
      probeByToken();
      refreshEndpoint({}, 502);
      const res = await sessionExpired(expiredReq("/repos"));
      expect(res.headers.get("location")).toBe(`${BASE}/login?error=auth`);
      expect((await getSession()).tokens?.accessToken).toBe("old");
    });

    it("passed refreshExpiresAt destroys session without refreshing", async () => {
      await seedApp(appTokens({ refreshExpiresAt: Date.now() - 1 }));
      probeByToken();
      const calls = refreshEndpoint({ access_token: "x" });
      const res = await sessionExpired(expiredReq("/repos"));
      expect(res.headers.get("location")).toBe(`${BASE}/login?error=expired`);
      expect(calls).toHaveLength(0);
      expect((await getSession()).tokens).toBeUndefined();
    });

    it("oauth mode unchanged: no refresh even with a refresh-like token", async () => {
      await seed(true);
      probe(401);
      const calls = refreshEndpoint({ access_token: "x" });
      const res = await sessionExpired(expiredReq("/repos"));
      expect(res.headers.get("location")).toBe(`${BASE}/login?error=expired`);
      expect(calls).toHaveLength(0);
    });

    it("mode mismatch goes to /login", async () => {
      await seed(true);
      appMode();
      const res = await sessionExpired(expiredReq("/repos"));
      expect(res.headers.get("location")).toBe(`${BASE}/login`);
    });
  });
});
