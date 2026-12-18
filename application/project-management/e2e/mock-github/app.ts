import { randomBytes } from "node:crypto";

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

export interface MockAppState {
  refreshCount: number;
  refreshAttempts: number;
  // 4b에서 설치 토큰 요청의 App JWT 서명을 검증할 때 쓴다.
  publicKey: string | null;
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
  let seq = 0;

  const state: MockAppState = {
    refreshCount: 0,
    refreshAttempts: 0,
    publicKey: process.env.MOCK_APP_PUBLIC_KEY ?? null,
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
