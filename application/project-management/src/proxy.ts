import { NextResponse, type NextRequest } from "next/server";
import { sealData, unsealData } from "iron-session";
import { authMode, env } from "@/lib/env";
import { needsRefresh, refreshExpired, refreshTokens } from "@/lib/auth/refresh";
import { sessionMatchesMode, sessionOptions, sessionTtl, type SessionData } from "@/lib/session";
import { VcsAuthError } from "@/lib/vcs";

const DEFAULT_TTL = 1209600; // iron-session 기본값(14일)

function replaceCookie(name: string, header: string | null, sealed: string | null): string {
  const rest = (header ?? "").split("; ").filter((p) => p && !p.startsWith(`${name}=`));
  return (sealed === null ? rest : [...rest, `${name}=${encodeURIComponent(sealed)}`]).join("; ");
}

// 인증 실패는 fresh가 null인 결과로, 그 밖의 오류는 null(요청을 그대로 통과)로 돌려준다.
async function tryRefresh(refreshToken: string) {
  try {
    return { fresh: await refreshTokens(refreshToken) };
  } catch (e) {
    return e instanceof VcsAuthError ? { fresh: null } : null;
  }
}

export async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-pm-path", request.nextUrl.pathname + request.nextUrl.search);
  const pass = () => NextResponse.next({ request: { headers } });
  if (authMode() !== "app") return pass();

  const options = sessionOptions();
  const name = options.cookieName;
  const raw = request.cookies.get(name)?.value;
  if (!raw) return pass();
  let data: SessionData;
  try {
    data = await unsealData<SessionData>(raw, { password: options.password });
  } catch {
    return pass();
  }
  const tokens = data.tokens;
  if (!tokens || !sessionMatchesMode(data)) return pass();
  // 유효한 access token은 refresh token 만료와 무관하게 쓸 수 있다. 만료 임박 시점에 판단한다.
  if (!needsRefresh(tokens)) return pass();
  const expired = refreshExpired(tokens);

  const refreshed = expired ? { fresh: null } : await tryRefresh(tokens.refreshToken!);
  if (!refreshed) return pass();
  const { fresh } = refreshed;

  if (fresh) {
    const ttl = sessionTtl(fresh);
    const sealed = await sealData({ ...data, tokens: fresh }, { password: options.password, ttl });
    headers.set("cookie", replaceCookie(name, headers.get("cookie"), sealed));
    const res = pass();
    const age = ttl ?? DEFAULT_TTL;
    res.cookies.set(name, sealed, { ...options.cookieOptions, maxAge: age > 60 ? age - 60 : age });
    return res;
  }

  // 인증 실패: 세션을 지운다. Server Action은 리다이렉트할 수 없으므로 뒤쪽 401 처리에 맡긴다.
  const clear = (res: NextResponse) => {
    res.cookies.set(name, "", { ...options.cookieOptions, maxAge: 0 });
    return res;
  };
  if (request.method === "POST" && request.headers.has("next-action")) {
    headers.set("cookie", replaceCookie(name, headers.get("cookie"), null));
    return clear(pass());
  }
  return clear(NextResponse.redirect(`${env().appBaseUrl}/login?error=expired`));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/auth|login|help$|help/).*)"],
};
