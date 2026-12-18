import { afterEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubOAuth } from "@/lib/vcs/github/oauth";
import { VcsAuthError } from "@/lib/vcs/types";

const githubOAuth = createGithubOAuth({ clientId: "cid", clientSecret: "sec", mode: "oauth" });
const redirectUri = "http://localhost:3000/api/auth/callback/github";

describe("GITHUB_OAUTH_URL override", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the configured base for authorize and token endpoints", async () => {
    vi.stubEnv("GITHUB_OAUTH_URL", "http://localhost:4010/");
    const u = new URL(githubOAuth.authorizeUrl({ state: "s1", redirectUri }));
    expect(u.origin + u.pathname).toBe("http://localhost:4010/login/oauth/authorize");
    server.use(
      http.post("http://localhost:4010/login/oauth/access_token", () =>
        HttpResponse.json({ access_token: "gho_mock" }),
      ),
    );
    expect(await githubOAuth.exchangeCode({ code: "c", redirectUri })).toEqual({ accessToken: "gho_mock" });
  });
});

describe("github oauth", () => {
  it("authorizeUrl includes state, redirect_uri and scope", () => {
    const u = new URL(githubOAuth.authorizeUrl({ state: "s1", redirectUri }));
    expect(u.origin + u.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(u.searchParams.get("client_id")).toBe("cid");
    expect(u.searchParams.get("state")).toBe("s1");
    expect(u.searchParams.get("redirect_uri")).toBe(redirectUri);
    expect(u.searchParams.get("scope")).toBe("repo read:org read:user");
  });

  it("exchangeCode posts credentials and returns the token", async () => {
    let body: unknown;
    server.use(
      http.post("https://github.com/login/oauth/access_token", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ access_token: "gho_x" });
      }),
    );
    expect(await githubOAuth.exchangeCode({ code: "c1", redirectUri })).toEqual({
      accessToken: "gho_x",
    });
    expect(body).toEqual({
      client_id: "cid",
      client_secret: "sec",
      code: "c1",
      redirect_uri: redirectUri,
    });
  });

  it("exchangeCode throws VcsAuthError on error response", async () => {
    server.use(
      http.post("https://github.com/login/oauth/access_token", () =>
        HttpResponse.json({ error: "bad_verification_code" }),
      ),
    );
    await expect(githubOAuth.exchangeCode({ code: "x", redirectUri })).rejects.toBeInstanceOf(
      VcsAuthError,
    );
  });
});

describe("app mode", () => {
  const NOW = 1_700_000_000_000;
  const app = createGithubOAuth({ clientId: "cid", clientSecret: "sec", mode: "app", now: () => NOW });
  const TOKEN_URL = "https://github.com/login/oauth/access_token";

  it("app authorizeUrl omits scope and sends code_challenge with S256", () => {
    const u = new URL(app.authorizeUrl({ state: "s1", redirectUri, codeChallenge: "chal" }));
    expect(u.searchParams.has("scope")).toBe(false);
    expect(u.searchParams.get("code_challenge")).toBe("chal");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("client_id")).toBe("cid");
  });

  it("oauth authorizeUrl unchanged", () => {
    const o = createGithubOAuth({ clientId: "cid", clientSecret: "sec", mode: "oauth" });
    const u = new URL(o.authorizeUrl({ state: "s1", redirectUri }));
    expect(u.search).toBe(
      `?client_id=cid&redirect_uri=${encodeURIComponent(redirectUri)}&state=s1&scope=repo+read%3Aorg+read%3Auser`,
    );
  });

  it("app exchangeCode maps expires_in and refresh_token_expires_in to epoch ms", async () => {
    server.use(
      http.post(TOKEN_URL, () =>
        HttpResponse.json({
          access_token: "ghu_a",
          refresh_token: "ghr_a",
          expires_in: 28800,
          refresh_token_expires_in: 15811200,
        }),
      ),
    );
    expect(await app.exchangeCode({ code: "c", redirectUri })).toEqual({
      accessToken: "ghu_a",
      refreshToken: "ghr_a",
      expiresAt: NOW + 28800_000,
      refreshExpiresAt: NOW + 15811200_000,
    });
  });

  it("app exchangeCode without refresh fields returns access token only", async () => {
    server.use(http.post(TOKEN_URL, () => HttpResponse.json({ access_token: "ghu_a" })));
    expect(await app.exchangeCode({ code: "c", redirectUri })).toEqual({ accessToken: "ghu_a" });
  });

  it("exchangeCode sends code_verifier", async () => {
    let body: Record<string, string> = {};
    server.use(
      http.post(TOKEN_URL, async ({ request }) => {
        body = (await request.json()) as Record<string, string>;
        return HttpResponse.json({ access_token: "t" });
      }),
    );
    await app.exchangeCode({ code: "c", redirectUri, codeVerifier: "ver" });
    expect(body.code_verifier).toBe("ver");
  });

  it("refresh posts grant_type=refresh_token with client credentials", async () => {
    let body: unknown;
    server.use(
      http.post(TOKEN_URL, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({
          access_token: "ghu_new",
          refresh_token: "ghr_new",
          expires_in: 28800,
          refresh_token_expires_in: 15811200,
        });
      }),
    );
    const t = await app.refresh("ghr_old");
    expect(body).toEqual({
      client_id: "cid",
      client_secret: "sec",
      grant_type: "refresh_token",
      refresh_token: "ghr_old",
    });
    expect(t).toEqual({
      accessToken: "ghu_new",
      refreshToken: "ghr_new",
      expiresAt: NOW + 28800_000,
      refreshExpiresAt: NOW + 15811200_000,
    });
  });

  it("refresh maps bad_refresh_token to VcsAuthError without leaking tokens", async () => {
    server.use(http.post(TOKEN_URL, () => HttpResponse.json({ error: "bad_refresh_token" })));
    const err = await app.refresh("ghr_secret").catch((e) => e);
    expect(err).toBeInstanceOf(VcsAuthError);
    expect(err.message).not.toContain("ghr_secret");
  });

  it("refresh maps HTTP 400/401 to VcsAuthError", async () => {
    for (const status of [400, 401]) {
      server.use(http.post(TOKEN_URL, () => HttpResponse.json({}, { status })));
      await expect(app.refresh("ghr_x")).rejects.toBeInstanceOf(VcsAuthError);
    }
  });

  it("refresh maps 502, network error and non-JSON to plain Error", async () => {
    server.use(http.post(TOKEN_URL, () => new HttpResponse("bad gateway", { status: 502 })));
    const e502 = await app.refresh("ghr_secret").catch((e) => e);
    expect(e502).toBeInstanceOf(Error);
    expect(e502).not.toBeInstanceOf(VcsAuthError);
    expect(e502.message).not.toContain("ghr_secret");
    server.use(http.post(TOKEN_URL, () => new HttpResponse("<html>", { status: 200 })));
    const eHtml = await app.refresh("ghr_x").catch((e) => e);
    expect(eHtml).not.toBeInstanceOf(VcsAuthError);
    server.use(http.post(TOKEN_URL, () => HttpResponse.error()));
    const eNet = await app.refresh("ghr_x").catch((e) => e);
    expect(eNet).toBeInstanceOf(Error);
    expect(eNet).not.toBeInstanceOf(VcsAuthError);
  });

  it("refresh maps 503 with an error body to plain Error", async () => {
    server.use(http.post(TOKEN_URL, () => HttpResponse.json({ error: "temporarily_unavailable" }, { status: 503 })));
    const err = await app.refresh("ghr_x").catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(VcsAuthError);
  });

  it("refresh without refresh_token in a successful response is a plain Error", async () => {
    server.use(http.post(TOKEN_URL, () => HttpResponse.json({ access_token: "ghu_leak" })));
    const err = await app.refresh("ghr_x").catch((e) => e);
    expect(err).not.toBeInstanceOf(VcsAuthError);
    expect(err.message).toBe("invalid refresh response");
  });

  it("app authorizeUrl without codeChallenge throws", () => {
    expect(() => app.authorizeUrl({ state: "s", redirectUri })).toThrow();
  });

  it("refresh is not supported in oauth mode", async () => {
    const o = createGithubOAuth({ clientId: "cid", clientSecret: "sec", mode: "oauth" });
    await expect(o.refresh("x")).rejects.toThrow("refresh not supported");
  });
});
