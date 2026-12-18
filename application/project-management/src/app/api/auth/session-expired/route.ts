import { cookies } from "next/headers";
import { connection } from "next/server";
import { authMode, env } from "@/lib/env";
import { refreshExpired, refreshTokens, safeNext } from "@/lib/auth/refresh";
import { getSession, sessionMatchesMode, sessionOptions, sessionTtl } from "@/lib/session";
import { VcsAuthError, createVcsClient } from "@/lib/vcs";

const RETRY_COOKIE = "pm_retry";

export async function GET(request: Request) {
  await connection();
  const { appBaseUrl } = env();
  const redirect = (path: string) => Response.redirect(`${appBaseUrl}${path}`, 302);
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const session = await getSession();
  if (!session.tokens || !sessionMatchesMode(session)) return redirect("/login");
  // next로 돌려보낸 직후 같은 next에서 다시 401이면 되돌림 루프이므로 세션을 둔 채 멈춘다.
  const jar = await cookies();
  const retrying = jar.get(RETRY_COOKIE)?.value === next;
  jar.delete(RETRY_COOKIE);
  if (retrying) return redirect("/login?error=auth");
  const back = () => {
    const secure = sessionOptions().cookieOptions?.secure;
    jar.set(RETRY_COOKIE, next, { httpOnly: true, secure, path: "/", maxAge: 30, sameSite: "lax" });
    return redirect(next);
  };
  // 이 GET은 외부에서 유발될 수 있으므로 토큰이 실제로 401을 받는 경우에만 갱신하거나 세션을 지운다.
  try {
    await createVcsClient(session.tokens).getViewer();
    return back();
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
      return back();
    } catch (e) {
      if (!(e instanceof VcsAuthError)) return redirect("/login?error=auth");
    }
  }
  session.destroy();
  return redirect("/login?error=expired");
}
