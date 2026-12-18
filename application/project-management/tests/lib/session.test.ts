import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sealData } from "iron-session";

vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("next/server", () => ({ connection: async () => {} }));

import { sessionMatchesMode, sessionOptions, sessionTtl, type SessionData } from "@/lib/session";

beforeEach(() => {
  vi.stubEnv("GITHUB_CLIENT_ID", "cid");
  vi.stubEnv("GITHUB_CLIENT_SECRET", "csecret");
  vi.stubEnv("AUTH_SECRET", "x".repeat(32));
  vi.stubEnv("APP_BASE_URL", "https://pm.example.com");
  vi.stubEnv("GITHUB_APP_ID", "");
});
afterEach(() => vi.unstubAllEnvs());

function appMode() {
  vi.stubEnv("GITHUB_APP_ID", "12345");
  vi.stubEnv("GITHUB_APP_PRIVATE_KEY", "pem");
  vi.stubEnv("GITHUB_APP_SLUG", "my-app");
}

describe("sessionMatchesMode", () => {
  it("sessionMatchesMode treats missing authMode as oauth", () => {
    expect(sessionMatchesMode({})).toBe(true);
    expect(sessionMatchesMode({ authMode: "app" })).toBe(false);
    appMode();
    expect(sessionMatchesMode({})).toBe(false);
    expect(sessionMatchesMode({ authMode: "app" })).toBe(true);
  });
});

describe("sessionTtl", () => {
  const now = 1_000_000_000_000;
  it("sessionTtl returns seconds until refresh expiry (min 60) in app mode, undefined otherwise", () => {
    const tokens = { accessToken: "a", refreshToken: "r", expiresAt: now, refreshExpiresAt: now + 3_600_500 };
    expect(sessionTtl(tokens, now)).toBeUndefined();
    appMode();
    expect(sessionTtl(tokens, now)).toBe(3600);
    expect(sessionTtl({ ...tokens, refreshExpiresAt: now + 5_000 }, now)).toBe(60);
    expect(sessionTtl({ ...tokens, refreshExpiresAt: now - 5_000 }, now)).toBe(60);
    expect(sessionTtl({ accessToken: "a" }, now)).toBeUndefined();
    expect(sessionTtl(undefined, now)).toBeUndefined();
  });
});

describe("sessionOptions", () => {
  it("passes ttl only when given", () => {
    expect(sessionOptions().ttl).toBeUndefined();
    expect(sessionOptions(3600).ttl).toBe(3600);
  });
});

describe("cookie size", () => {
  it("sealed app session stays under 4096 bytes", async () => {
    const now = Date.now();
    const data: SessionData = {
      provider: "github",
      authMode: "app",
      login: "a".repeat(39),
      tokens: {
        accessToken: "ghu_" + "x".repeat(36),
        refreshToken: "ghr_" + "x".repeat(76),
        expiresAt: now,
        refreshExpiresAt: now + 15_811_200_000,
      },
      oauthState: crypto.randomUUID(),
      pkceVerifier: "A".repeat(43),
    };
    const sealed = await sealData(data, { password: "x".repeat(32), ttl: 15_811_200 });
    const cookie = `pm_session=${sealed}; Max-Age=15811140; Path=/; HttpOnly; Secure; SameSite=lax`;
    expect(Buffer.byteLength(cookie)).toBeLessThan(4096);
  });
});
