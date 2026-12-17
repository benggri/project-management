import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { env } from "@/lib/env";
import { getSession } from "@/lib/session";
import { getOAuthProvider } from "@/lib/vcs";

export async function GET() {
  await connection();
  const state = randomUUID();
  const session = await getSession();
  session.oauthState = state;
  await session.save();
  const url = getOAuthProvider().authorizeUrl({
    state,
    redirectUri: `${env().appBaseUrl}/api/auth/callback/github`,
  });
  return Response.redirect(url, 302);
}
