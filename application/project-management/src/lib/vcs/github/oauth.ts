import { githubOAuthUrl } from "@/lib/env";
import { VcsAuthError, type OAuthProvider } from "@/lib/vcs/types";

const SCOPE = "repo read:org read:user";

export function createGithubOAuth(cfg: {
  clientId: string;
  clientSecret: string;
}): OAuthProvider {
  return {
    id: "github",
    authorizeUrl({ state, redirectUri }) {
      const u = new URL(`${githubOAuthUrl()}/login/oauth/authorize`);
      u.searchParams.set("client_id", cfg.clientId);
      u.searchParams.set("redirect_uri", redirectUri);
      u.searchParams.set("state", state);
      u.searchParams.set("scope", SCOPE);
      return u.toString();
    },
    async exchangeCode({ code, redirectUri }) {
      const res = await fetch(`${githubOAuthUrl()}/login/oauth/access_token`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          code,
          redirect_uri: redirectUri,
        }),
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as {
        access_token?: string;
        error?: string;
      } | null;
      if (!res.ok || !json || json.error || !json.access_token) {
        throw new VcsAuthError(`GitHub OAuth exchange failed: ${json?.error ?? res.status}`);
      }
      return { accessToken: json.access_token };
    },
  };
}
