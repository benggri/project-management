import { githubOAuthUrl, type AuthMode } from "@/lib/env";
import { VcsAuthError, type OAuthProvider, type TokenSet } from "@/lib/vcs/types";

const SCOPE = "repo read:org read:user";

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
  error?: string;
}

export function createGithubOAuth(cfg: {
  clientId: string;
  clientSecret: string;
  mode: AuthMode;
  now?: () => number;
}): OAuthProvider {
  const now = cfg.now ?? Date.now;

  const post = async (body: Record<string, string>) =>
    fetch(`${githubOAuthUrl()}/login/oauth/access_token`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...body }),
      cache: "no-store",
    });

  const toTokens = (json: TokenResponse & { access_token: string }): TokenSet => {
    const tokens: TokenSet = { accessToken: json.access_token };
    if (cfg.mode !== "app") return tokens;
    const t = now();
    if (json.refresh_token) tokens.refreshToken = json.refresh_token;
    if (typeof json.expires_in === "number") tokens.expiresAt = t + json.expires_in * 1000;
    if (typeof json.refresh_token_expires_in === "number") {
      tokens.refreshExpiresAt = t + json.refresh_token_expires_in * 1000;
    }
    return tokens;
  };

  return {
    id: "github",
    authorizeUrl({ state, redirectUri, codeChallenge }) {
      const u = new URL(`${githubOAuthUrl()}/login/oauth/authorize`);
      u.searchParams.set("client_id", cfg.clientId);
      u.searchParams.set("redirect_uri", redirectUri);
      u.searchParams.set("state", state);
      if (cfg.mode === "app") {
        if (!codeChallenge) throw new Error("code challenge is required in app mode");
        u.searchParams.set("code_challenge", codeChallenge);
        u.searchParams.set("code_challenge_method", "S256");
      } else {
        u.searchParams.set("scope", SCOPE);
      }
      return u.toString();
    },
    async exchangeCode({ code, redirectUri, codeVerifier }) {
      const res = await post({
        code,
        redirect_uri: redirectUri,
        ...(codeVerifier !== undefined && { code_verifier: codeVerifier }),
      });
      const json = (await res.json().catch(() => null)) as TokenResponse | null;
      if (!res.ok || !json || json.error || !json.access_token) {
        throw new VcsAuthError(`GitHub OAuth exchange failed: ${json?.error ?? res.status}`);
      }
      return toTokens({ ...json, access_token: json.access_token });
    },
    async refresh(refreshToken) {
      if (cfg.mode !== "app") throw new Error("refresh not supported");
      const res = await post({ grant_type: "refresh_token", refresh_token: refreshToken });
      const json = (await res.json().catch(() => null)) as TokenResponse | null;
      if (res.status >= 500) throw new Error(`GitHub token refresh failed: ${res.status}`);
      if (json?.error || res.status === 400 || res.status === 401) {
        throw new VcsAuthError(`GitHub token refresh rejected: ${json?.error ?? res.status}`);
      }
      if (!res.ok) throw new Error(`GitHub token refresh failed: ${res.status}`);
      if (!json?.access_token || !json.refresh_token) throw new Error("invalid refresh response");
      return toTokens({ ...json, access_token: json.access_token });
    },
  };
}
