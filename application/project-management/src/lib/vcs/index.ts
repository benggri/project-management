import { appConfig, type AppConfig, appInstallUrl, authMode, env } from "@/lib/env";
import { createInstallationClient } from "./github/app";
import { createGithubClient } from "./github/client";
import { createGithubOAuth } from "./github/oauth";
import { VcsServiceUnavailableError, type OAuthProvider, type RepoRef, type TokenSet, type VcsClient } from "./types";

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
      return createGithubClient(
        tokens.accessToken,
        authMode() === "app" ? { mode: "app", appSlug: appConfig().slug } : { mode: "oauth" },
      );
    default:
      throw new Error("Unsupported VCS_PROVIDER");
  }
}

// 설치 토큰은 캐시하지 않고 호출마다 새로 발급한다.
export async function createServiceVcsClient(repo: RepoRef): Promise<VcsClient> {
  if (authMode() !== "app") throw new VcsServiceUnavailableError("GitHub App mode is not enabled");
  let cfg: AppConfig;
  try {
    if (env().vcsProvider !== "github") throw new Error("Unsupported VCS_PROVIDER");
    cfg = appConfig();
  } catch {
    throw new VcsServiceUnavailableError("GitHub App configuration is invalid");
  }
  return createInstallationClient(repo, cfg);
}

export const installUrl = (): string | null => appInstallUrl();
