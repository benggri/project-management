export interface Env {
  githubClientId: string;
  githubClientSecret: string;
  authSecret: string;
  appBaseUrl: string;
  vcsProvider: "github";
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
  return raw.replace(/\/+$/, "");
}

export const githubApiUrl = () => httpUrl("GITHUB_API_URL", "https://api.github.com");
export const githubOAuthUrl = () => httpUrl("GITHUB_OAUTH_URL", "https://github.com");

export function env(): Env {
  const authSecret = required("AUTH_SECRET");
  if (authSecret.length < 32) {
    throw new Error("AUTH_SECRET must be at least 32 characters");
  }
  const vcsProvider = process.env.VCS_PROVIDER || "github";
  if (vcsProvider !== "github") {
    throw new Error("Unsupported VCS_PROVIDER (supported: github)");
  }
  const appBaseUrl = required("APP_BASE_URL").replace(/\/+$/, "");
  let protocol: string;
  try {
    protocol = new URL(appBaseUrl).protocol;
  } catch {
    protocol = "";
  }
  if (protocol !== "http:" && protocol !== "https:") {
    throw new Error("APP_BASE_URL must be a valid http(s) URL");
  }
  return {
    githubClientId: required("GITHUB_CLIENT_ID"),
    githubClientSecret: required("GITHUB_CLIENT_SECRET"),
    authSecret,
    appBaseUrl,
    vcsProvider,
  };
}
