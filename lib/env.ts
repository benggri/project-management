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

export function env(): Env {
  const authSecret = required("AUTH_SECRET");
  if (authSecret.length < 32) {
    throw new Error("AUTH_SECRET must be at least 32 characters");
  }
  const vcsProvider = process.env.VCS_PROVIDER || "github";
  if (vcsProvider !== "github") {
    throw new Error("Unsupported VCS_PROVIDER (supported: github)");
  }
  return {
    githubClientId: required("GITHUB_CLIENT_ID"),
    githubClientSecret: required("GITHUB_CLIENT_SECRET"),
    authSecret,
    appBaseUrl: required("APP_BASE_URL").replace(/\/+$/, ""),
    vcsProvider,
  };
}
