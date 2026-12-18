import { NextResponse, type NextRequest } from "next/server";
import { sealData, unsealData } from "iron-session";
import { authMode, env } from "@/lib/env";
import { needsRefresh, refreshExpired, refreshTokens } from "@/lib/auth/refresh";
import { sessionMatchesMode, sessionOptions, sessionTtl, type SessionData } from "@/lib/session";
import { VcsAuthError } from "@/lib/vcs";

const COOKIE = "pm_session";
const DEFAULT_TTL = 1209600; // iron-session 기본값(14일)

function replaceCookie(header: string | null, sealed: string | null): string {
  const rest = (header ?? "").split("; ").filter((p) => p && !p.startsWith(`${COOKIE}=`));
  return (sealed === null ? rest : [...rest, `${COOKIE}=${encodeURIComponent(sealed)}`]).join("; ");
}

export async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-pm-path", request.nextUrl.pathname + request.nextUrl.search);
  const pass = () => NextResponse.next({ request: { headers } });
  if (authMode() !== "app") return pass();

  const raw = request.cookies.get(COOKIE)?.value;
  if (!raw) return pass();
  const options = sessionOptions();
  let data: SessionData;
  try {
    data = await unsealData<SessionData>(raw, { password: options.password });
  } catch {
    return pass();
  }
  const tokens = data.tokens;
  if (!tokens || !sessionMatchesMode(data)) return pass();
  const expired = refreshExpired(tokens);
  if (!expired && !needsRefresh(tokens)) return pass();

  let fresh: typeof tokens | null = null;
  if (!expired) {
    try {
      fresh = await refreshTokens(tokens.refreshToken!);
    } catch (e) {
      if (!(e instanceof VcsAuthError)) return pass();
    }
  }

  if (fresh) {
    const ttl = sessionTtl(fresh);
    const sealed = await sealData({ ...data, tokens: fresh }, { password: options.password, ttl });
    headers.set("cookie", replaceCookie(headers.get("cookie"), sealed));
    const res = pass();
    const age = ttl ?? DEFAULT_TTL;
    res.cookies.set(COOKIE, sealed, { ...options.cookieOptions, maxAge: age > 60 ? age - 60 : age });
    return res;
  }

  // 인증 실패: 세션을 지운다. Server Action은 리다이렉트할 수 없으므로 뒤쪽 401 처리에 맡긴다.
  const clear = (res: NextResponse) => {
    res.cookies.set(COOKIE, "", { ...options.cookieOptions, maxAge: 0 });
    return res;
  };
  if (request.method === "POST" && request.headers.has("next-action")) {
    headers.set("cookie", replaceCookie(headers.get("cookie"), null));
    return clear(pass());
  }
  return clear(NextResponse.redirect(`${env().appBaseUrl}/login?error=expired`));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/auth|login).*)"],
};
