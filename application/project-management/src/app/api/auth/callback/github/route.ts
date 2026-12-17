import { connection } from "next/server";
import { env } from "@/lib/env";
import { getSession } from "@/lib/session";
import { createVcsClient, getOAuthProvider } from "@/lib/vcs";

export async function GET(req: Request) {
  await connection();
  const { appBaseUrl } = env();
  const redirect = (path: string) => Response.redirect(`${appBaseUrl}${path}`, 302);
  const params = new URL(req.url).searchParams;
  const state = params.get("state");
  const code = params.get("code");

  const session = await getSession();
  const expected = session.oauthState;
  session.oauthState = undefined;

  if (!state || !expected || state !== expected) {
    await session.save();
    return redirect("/login?error=state");
  }
  if (!code) {
    await session.save();
    return redirect("/login?error=auth");
  }

  try {
    const tokens = await getOAuthProvider().exchangeCode({
      code,
      redirectUri: `${appBaseUrl}/api/auth/callback/github`,
    });
    const viewer = await createVcsClient(tokens).getViewer();
    session.provider = "github";
    session.tokens = tokens;
    session.login = viewer.login;
  } catch {
    // VcsAuthError and transient failures alike: never leak details.
    await session.save();
    return redirect("/login?error=auth");
  }
  await session.save();
  return redirect("/repos");
}
