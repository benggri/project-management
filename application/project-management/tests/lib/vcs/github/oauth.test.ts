import { afterEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createGithubOAuth } from "@/lib/vcs/github/oauth";
import { VcsAuthError } from "@/lib/vcs/types";

const githubOAuth = createGithubOAuth({ clientId: "cid", clientSecret: "sec" });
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
