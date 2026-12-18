import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { createPkce } from "@/lib/auth/pkce";
import { authMode, env } from "@/lib/env";
import { getSession, sessionOptions, sessionTtl } from "@/lib/session";
import { getOAuthProvider } from "@/lib/vcs";

export async function GET() {
  await connection();
  const state = randomUUID();
  const session = await getSession();
  session.updateConfig(sessionOptions(sessionTtl(session.tokens)));
  session.oauthState = state;
  const pkce = authMode() === "app" ? createPkce() : undefined;
  session.pkceVerifier = pkce?.verifier;
  await session.save();
  const url = getOAuthProvider().authorizeUrl({
    state,
    redirectUri: `${env().appBaseUrl}/api/auth/callback/github`,
    codeChallenge: pkce?.challenge,
  });
  return Response.redirect(url, 302);
}
