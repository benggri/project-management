import { createPublicKey, randomBytes, verify } from "node:crypto";

export interface MockInstallation {
  id: number;
  account: string;
  kind: "org" | "user";
  repos: "all" | string[];
}

interface UserToken {
  login: string;
  access: string;
}

const ACCESS_LIFETIME = 28_800;
const REFRESH_LIFETIME = 15_897_600;
const DEFAULT_INSTALLATIONS: Omit<MockInstallation, "id">[] = [
  { account: "acme", kind: "org", repos: "all" },
  { account: "alice", kind: "user", repos: [] },
];

export const APP_ID = "4242";
export const BOT_REST_LOGIN = "pm-e2e[bot]";
export const BOT_GRAPHQL_LOGIN = "pm-e2e";

export interface InstallationTokenRequest {
  repositories?: string[];
  permissions?: Record<string, string>;
}

export interface MockAppState {
  refreshCount: number;
  refreshAttempts: number;
  // 설치 토큰 요청의 App JWT 서명을 검증한다.
  publicKey: string | null;
  installationTokenFail: boolean;
  lastInstallationTokenRequest: InstallationTokenRequest | null;
  // /git/commits로 만든 커밋(만든 순서). author는 호출한 주체(설치 토큰이면 봇).
  commits: { repo: string; message: string; author: string }[];
  verifyAppJwt(authorization: string | undefined, now?: number): boolean;
  issueInstallationToken(repoFull: string): string;
  // 설치 토큰이 쓸 수 있는 저장소(소문자 full name). 없으면 null.
  serviceRepoOf(token: string): string | null;
  // 다음 `left`번 발급하는 UAT에 `seconds` 수명을 적용한다.
  nextLifetime: { seconds: number; left: number } | null;
  refreshFail: "auth" | "transient" | null;
  challenge: string | null;
  issue(login: string): TokenResponse;
  refresh(refreshToken: string): TokenResponse | null;
  isAccessToken(token: string): boolean;
  loginOf(token: string): string | null;
  revokeAccessTokens(): void;
  installationsFor(login: string): MockInstallation[];
  setInstallations(login: string, items: Omit<MockInstallation, "id">[]): void;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: "bearer";
  expires_in: number;
  refresh_token_expires_in: number;
}

const withIds = (items: Omit<MockInstallation, "id">[]) => items.map((i, n) => ({ ...i, id: 1000 + n }));

export function createAppState(): MockAppState {
  const accessTokens = new Map<string, UserToken>();
  // 1회용: 쓰면 지운다.
  const refreshTokens = new Map<string, string>();
  const overrides = new Map<string, MockInstallation[]>();
  const serviceTokens = new Map<string, string>();
  let seq = 0;

  const state: MockAppState = {
    refreshCount: 0,
    refreshAttempts: 0,
    publicKey: process.env.MOCK_APP_PUBLIC_KEY ?? null,
    installationTokenFail: false,
    lastInstallationTokenRequest: null,
    commits: [],
    verifyAppJwt(authorization, now = Date.now()) {
      const jwt = /^Bearer (\S+)$/.exec(authorization ?? "")?.[1];
      const parts = jwt?.split(".");
      if (!state.publicKey || !parts || parts.length !== 3) return false;
      try {
        const header = JSON.parse(Buffer.from(parts[0], "base64url").toString()) as { alg?: string };
        const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString()) as {
          iss?: unknown;
          iat?: unknown;
          exp?: unknown;
        };
        if (header.alg !== "RS256" || String(claims.iss) !== APP_ID) return false;
        if (typeof claims.exp !== "number" || typeof claims.iat !== "number") return false;
        if (claims.exp * 1000 <= now || claims.iat * 1000 > now || claims.exp - claims.iat > 600) return false;
        return verify(
          "RSA-SHA256",
          Buffer.from(`${parts[0]}.${parts[1]}`),
          createPublicKey(state.publicKey),
          Buffer.from(parts[2], "base64url"),
        );
      } catch {
        return false;
      }
    },
    issueInstallationToken(repoFull) {
      const token = `ghs_${++seq}_${randomBytes(8).toString("hex")}`;
      serviceTokens.set(token, repoFull.toLowerCase());
      return token;
    },
    serviceRepoOf: (token) => serviceTokens.get(token) ?? null,
    nextLifetime: null,
    refreshFail: null,
    challenge: null,
    issue(login) {
      const access = `ghu_${login}_${++seq}_${randomBytes(6).toString("hex")}`;
      const refresh = `ghr_${login}_${seq}_${randomBytes(6).toString("hex")}`;
      accessTokens.set(access, { login, access });
      refreshTokens.set(refresh, login);
      const expiresIn = state.nextLifetime?.seconds ?? ACCESS_LIFETIME;
      if (state.nextLifetime && --state.nextLifetime.left <= 0) state.nextLifetime = null;
      return {
        access_token: access,
        refresh_token: refresh,
        token_type: "bearer",
        expires_in: expiresIn,
        refresh_token_expires_in: REFRESH_LIFETIME,
      };
    },
    refresh(refreshToken) {
      const login = refreshTokens.get(refreshToken);
      if (!login) return null;
      refreshTokens.delete(refreshToken);
      // 옛 UAT도 무효가 된다.
      for (const [t, u] of accessTokens) if (u.login === login) accessTokens.delete(t);
      state.refreshCount++;
      return state.issue(login);
    },
    isAccessToken: (token) => accessTokens.has(token),
    loginOf: (token) => accessTokens.get(token)?.login ?? null,
    revokeAccessTokens: () => accessTokens.clear(),
    installationsFor: (login) => overrides.get(login) ?? withIds(DEFAULT_INSTALLATIONS),
    setInstallations: (login, items) => void overrides.set(login, withIds(items)),
  };
  return state;
}
