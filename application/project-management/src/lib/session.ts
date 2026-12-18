import { cookies } from "next/headers";
import { connection } from "next/server";
import { getIronSession, type IronSession, type SessionOptions } from "iron-session";
import type { TokenSet } from "@/lib/vcs";
import { authMode, env, type AuthMode } from "@/lib/env";

export interface SessionData {
  provider?: "github";
  authMode?: AuthMode;
  tokens?: TokenSet;
  login?: string;
  oauthState?: string;
  pkceVerifier?: string;
}

// authMode가 없는 옛 세션은 OAuth 모드 세션이다.
export const sessionMatchesMode = (s: SessionData): boolean => (s.authMode ?? "oauth") === authMode();

// App 모드에서 refresh token 만료가 있을 때만 쿠키 수명(초)을 맞춘다. 그 외는 iron-session 기본값.
export function sessionTtl(tokens: TokenSet | undefined, now = Date.now()): number | undefined {
  if (authMode() !== "app" || tokens?.refreshExpiresAt === undefined) return undefined;
  return Math.max(60, Math.floor((tokens.refreshExpiresAt - now) / 1000));
}

export function sessionOptions(ttl?: number): SessionOptions {
  return {
    ...(ttl !== undefined && { ttl }),
    cookieName: "pm_session",
    password: env().authSecret,
    cookieOptions: {
      httpOnly: true,
      secure: new URL(env().appBaseUrl).protocol === "https:",
      sameSite: "lax",
      path: "/",
    },
  };
}

export async function getSession(ttl?: number): Promise<IronSession<SessionData>> {
  // iron-session은 unseal 시 Date.now()를 호출하므로 런타임 prerender 전에 요청 시점으로 전환한다.
  await connection();
  return getIronSession<SessionData>(await cookies(), sessionOptions(ttl));
}
