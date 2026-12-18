import { connection } from "next/server";
import { authMode, env } from "@/lib/env";
import { refreshExpired, refreshTokens, safeNext } from "@/lib/auth/refresh";
import { getSession, sessionMatchesMode, sessionOptions, sessionTtl } from "@/lib/session";
import { VcsAuthError, createVcsClient } from "@/lib/vcs";

export async function GET(request: Request) {
  await connection();
  const { appBaseUrl } = env();
  const redirect = (path: string) => Response.redirect(`${appBaseUrl}${path}`, 302);
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const session = await getSession();
  if (!session.tokens || !sessionMatchesMode(session)) return redirect("/login");
  // 이 GET은 외부에서 유발될 수 있으므로 토큰이 실제로 401을 받는 경우에만 갱신하거나 세션을 지운다.
  try {
    await createVcsClient(session.tokens).getViewer();
    return redirect(next);
  } catch (e) {
    if (!(e instanceof VcsAuthError)) return redirect("/login?error=auth");
  }
  const { refreshToken } = session.tokens;
  if (authMode() === "app" && refreshToken && !refreshExpired(session.tokens)) {
    try {
      const tokens = await refreshTokens(refreshToken);
      session.updateConfig(sessionOptions(sessionTtl(tokens)));
      session.tokens = tokens;
      await session.save();
      return redirect(next);
    } catch (e) {
      if (!(e instanceof VcsAuthError)) return redirect("/login?error=auth");
    }
  }
  session.destroy();
  return redirect("/login?error=expired");
}
