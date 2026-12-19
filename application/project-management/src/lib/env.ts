import { stripTrailing } from "@/lib/strings";
export interface Env {
  githubClientId: string;
  githubClientSecret: string;
  authSecret: string;
  appBaseUrl: string;
  vcsProvider: "github";
}

export type AuthMode = "oauth" | "app";

export interface AppConfig {
  appId: string;
  privateKey: string;
  slug: string;
}

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable: ${name}`);
  return v;
}

function httpUrl(name: string, fallback: string): string {
  const raw = process.env[name] || fallback;
  let protocol: string;
  try {
    protocol = new URL(raw).protocol;
  } catch {
    protocol = "";
  }
  if (protocol !== "http:" && protocol !== "https:") {
    throw new Error(`${name} must be a valid http(s) URL`);
  }
  return stripTrailing(raw, "/");
}

export const githubApiUrl = () => httpUrl("GITHUB_API_URL", "https://api.github.com");
// GitHub Enterprise Server의 GraphQL은 /api/v3가 아니라 /api/graphql에 있다.
export const githubGraphqlUrl = () => {
  const api = githubApiUrl();
  return api.endsWith("/api/v3") ? `${api.slice(0, -"/v3".length)}/graphql` : `${api}/graphql`;
};
export const githubOAuthUrl = () => httpUrl("GITHUB_OAUTH_URL", "https://github.com");

export const authMode = (): AuthMode => (process.env.GITHUB_APP_ID ? "app" : "oauth");

function appSlug(): string {
  const slug = required("GITHUB_APP_SLUG");
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error("GITHUB_APP_SLUG is invalid");
  return slug;
}

export function appConfig(): AppConfig {
  if (authMode() !== "app") throw new Error("GitHub App mode is not enabled");
  const appId = required("GITHUB_APP_ID");
  if (!/^\d+$/.test(appId)) throw new Error("GITHUB_APP_ID is invalid");
  const privateKey = required("GITHUB_APP_PRIVATE_KEY");
  return { appId, privateKey, slug: appSlug() };
}

export function appInstallUrl(): string | null {
  if (authMode() !== "app") return null;
  const base = githubOAuthUrl();
  const prefix = new URL(base).hostname === "github.com" ? "apps" : "github-apps";
  return `${base}/${prefix}/${appSlug()}/installations/new`;
}

export function env(): Env {
  const authSecret = required("AUTH_SECRET");
  if (authSecret.length < 32) {
    throw new Error("AUTH_SECRET must be at least 32 characters");
  }
  const vcsProvider = process.env.VCS_PROVIDER || "github";
  if (vcsProvider !== "github") {
    throw new Error("Unsupported VCS_PROVIDER (supported: github)");
  }
  const appBaseUrl = stripTrailing(required("APP_BASE_URL"), "/");
  let protocol: string;
  try {
    protocol = new URL(appBaseUrl).protocol;
  } catch {
    protocol = "";
  }
  if (protocol !== "http:" && protocol !== "https:") {
    throw new Error("APP_BASE_URL must be a valid http(s) URL");
  }
  const githubClientId = required("GITHUB_CLIENT_ID");
  const githubClientSecret = required("GITHUB_CLIENT_SECRET");
  if (authMode() === "app") appConfig();
  return {
    githubClientId,
    githubClientSecret,
    authSecret,
    appBaseUrl,
    vcsProvider,
  };
}
