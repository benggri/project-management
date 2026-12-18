import { getOAuthProvider, type TokenSet } from "@/lib/vcs";

const REFRESH_AHEAD_MS = 10 * 60_000;
const RESULT_KEEP_MS = 60_000;

// refresh token은 1회용이므로 같은 토큰의 갱신을 하나로 모은다. 프로세스별·번들별(proxy, 라우트 핸들러 각자)로만 모이므로 드물게 두 번 갱신될 수 있다. 키·값은 비밀이라 로그에 남기지 않는다.
const inflight = new Map<string, Promise<TokenSet>>();
const timers = new Set<ReturnType<typeof setTimeout>>();

export function needsRefresh(tokens: TokenSet | undefined, now = Date.now()): boolean {
  return !!tokens?.refreshToken && tokens.expiresAt !== undefined && tokens.expiresAt - now < REFRESH_AHEAD_MS;
}

export function refreshExpired(tokens: TokenSet, now = Date.now()): boolean {
  return tokens.refreshExpiresAt !== undefined && tokens.refreshExpiresAt <= now;
}

export function refreshTokens(refreshToken: string): Promise<TokenSet> {
  const existing = inflight.get(refreshToken);
  if (existing) return existing;
  const promise = getOAuthProvider().refresh(refreshToken);
  inflight.set(refreshToken, promise);
  promise.then(
    () => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (inflight.get(refreshToken) === promise) inflight.delete(refreshToken);
      }, RESULT_KEEP_MS);
      timer.unref?.();
      timers.add(timer);
    },
    () => {
      if (inflight.get(refreshToken) === promise) inflight.delete(refreshToken);
    },
  );
  return promise;
}

// 같은 출처의 앱 경로만 허용한다(열린 리다이렉트 방지).
export function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\") || raw.startsWith("/api/")) {
    return "/repos";
  }
  return raw;
}

export function __resetRefreshForTests(): void {
  inflight.clear();
  for (const t of timers) clearTimeout(t);
  timers.clear();
}
