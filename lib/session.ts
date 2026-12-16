import { cookies } from "next/headers";
import { getIronSession, type IronSession, type SessionOptions } from "iron-session";
import type { TokenSet } from "@/lib/vcs";
import { env } from "@/lib/env";

export interface SessionData {
  provider?: "github";
  tokens?: TokenSet;
  login?: string;
  oauthState?: string;
}

export async function getSession(): Promise<IronSession<SessionData>> {
  const options: SessionOptions = {
    cookieName: "pm_session",
    password: env().authSecret,
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    },
  };
  return getIronSession<SessionData>(await cookies(), options);
}
