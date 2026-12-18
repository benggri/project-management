import { authMode, env } from "@/lib/env";
import { createGithubClient } from "./github/client";
import { createGithubOAuth } from "./github/oauth";
import type { OAuthProvider, TokenSet, VcsClient } from "./types";

export * from "./types";

export function getOAuthProvider(): OAuthProvider {
  const e = env();
  switch (e.vcsProvider) {
    case "github":
      return createGithubOAuth({
        clientId: e.githubClientId,
        clientSecret: e.githubClientSecret,
        mode: authMode(),
      });
    default:
      throw new Error("Unsupported VCS_PROVIDER");
  }
}

export function createVcsClient(tokens: TokenSet): VcsClient {
  switch (env().vcsProvider) {
    case "github":
      return createGithubClient(tokens.accessToken);
    default:
      throw new Error("Unsupported VCS_PROVIDER");
  }
}
