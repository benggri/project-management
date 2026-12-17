import { cookies } from "next/headers";
import { connection } from "next/server";
import { getIronSession, type IronSession, type SessionOptions } from "iron-session";
import type { TokenSet } from "@/lib/vcs";
import { env } from "@/lib/env";

export interface SessionData {
  provider?: "github";
  tokens?: TokenSet;
  login?: string;
  oauthState?: string;
}

export function sessionOptions(): SessionOptions {
  return {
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

export async function getSession(): Promise<IronSession<SessionData>> {
  // iron-session은 unseal 시 Date.now()를 호출하므로 런타임 prerender 전에 요청 시점으로 전환한다.
  await connection();
  return getIronSession<SessionData>(await cookies(), sessionOptions());
}
