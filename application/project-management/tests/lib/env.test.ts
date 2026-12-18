import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appConfig, appInstallUrl, authMode, env } from "@/lib/env";

const KEY = "-----BEGIN PRIVATE KEY-----\nSECRETKEYVALUE\n-----END PRIVATE KEY-----";

beforeEach(() => {
  vi.stubEnv("GITHUB_CLIENT_ID", "cid");
  vi.stubEnv("GITHUB_CLIENT_SECRET", "csecret");
  vi.stubEnv("AUTH_SECRET", "x".repeat(32));
  vi.stubEnv("APP_BASE_URL", "http://localhost:3000");
  vi.stubEnv("GITHUB_APP_ID", "");
  vi.stubEnv("GITHUB_APP_PRIVATE_KEY", "");
  vi.stubEnv("GITHUB_APP_SLUG", "");
  vi.stubEnv("GITHUB_OAUTH_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

function appEnv() {
  vi.stubEnv("GITHUB_APP_ID", "12345");
  vi.stubEnv("GITHUB_APP_PRIVATE_KEY", KEY);
  vi.stubEnv("GITHUB_APP_SLUG", "my-app");
}

describe("authMode", () => {
  it("authMode returns app only when GITHUB_APP_ID set", () => {
    expect(authMode()).toBe("oauth");
    vi.stubEnv("GITHUB_APP_ID", "12345");
    expect(authMode()).toBe("app");
  });
});

describe("env in app mode", () => {
  it("env() is unchanged in oauth mode", () => {
    expect(() => env()).not.toThrow();
    expect(env()).toEqual({
      githubClientId: "cid",
      githubClientSecret: "csecret",
      authSecret: "x".repeat(32),
      appBaseUrl: "http://localhost:3000",
      vcsProvider: "github",
    });
    expect(() => appConfig()).toThrow();
  });

  it("env() throws Missing environment variable: GITHUB_APP_SLUG in app mode", () => {
    appEnv();
    vi.stubEnv("GITHUB_APP_SLUG", "");
    expect(() => env()).toThrow("Missing environment variable: GITHUB_APP_SLUG");
  });

  it("env() throws when private key is missing", () => {
    appEnv();
    vi.stubEnv("GITHUB_APP_PRIVATE_KEY", "");
    expect(() => env()).toThrow("Missing environment variable: GITHUB_APP_PRIVATE_KEY");
  });

  it("GITHUB_APP_ID is invalid", () => {
    appEnv();
    vi.stubEnv("GITHUB_APP_ID", "12a");
    expect(() => env()).toThrow("GITHUB_APP_ID is invalid");
  });

  it("GITHUB_APP_SLUG is invalid, without leaking the private key", () => {
    appEnv();
    vi.stubEnv("GITHUB_APP_SLUG", "Bad Slug");
    let msg = "";
    try {
      env();
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toBe("GITHUB_APP_SLUG is invalid");
    expect(msg).not.toContain("SECRETKEYVALUE");
  });

  it("appConfig returns the raw private key", () => {
    appEnv();
    expect(env().githubClientId).toBe("cid");
    expect(appConfig()).toEqual({ appId: "12345", privateKey: KEY, slug: "my-app" });
  });
});

describe("appInstallUrl", () => {
  it("does not need the private key", () => {
    vi.stubEnv("GITHUB_APP_ID", "12345");
    vi.stubEnv("GITHUB_APP_SLUG", "my-app");
    expect(appInstallUrl()).toBe("https://github.com/apps/my-app/installations/new");
    vi.stubEnv("GITHUB_APP_SLUG", "Bad Slug");
    expect(() => appInstallUrl()).toThrow("GITHUB_APP_SLUG is invalid");
  });

  it("is null in oauth mode", () => {
    expect(appInstallUrl()).toBeNull();
  });

  it("appInstallUrl uses /apps/ on github.com and /github-apps/ elsewhere", () => {
    appEnv();
    expect(appInstallUrl()).toBe("https://github.com/apps/my-app/installations/new");
    vi.stubEnv("GITHUB_OAUTH_URL", "http://localhost:3100");
    expect(appInstallUrl()).toBe("http://localhost:3100/github-apps/my-app/installations/new");
    vi.stubEnv("GITHUB_OAUTH_URL", "https://ghe.example.com/");
    expect(appInstallUrl()).toBe("https://ghe.example.com/github-apps/my-app/installations/new");
  });
});
