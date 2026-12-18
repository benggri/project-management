import { createPrivateKey, createSign, type KeyObject } from "node:crypto";
import { githubApiUrl, type AppConfig } from "@/lib/env";
import { createGithubClient } from "@/lib/vcs/github/client";
import { VcsServiceUnavailableError, type RepoRef, type VcsClient } from "@/lib/vcs/types";

const REQUEST_TIMEOUT_MS = 10_000;

const invalidKey = () => new VcsServiceUnavailableError("invalid app private key");

// 원문 PEM, \n 이스케이프된 PEM(따옴표 포함 가능), base64로 감싼 PEM을 받는다. PKCS#1·PKCS#8 모두 허용.
export function parsePrivateKey(raw: string): KeyObject {
  let text = raw.trim().replace(/^(["'])([\s\S]*)\1$/, "$2").replace(/\\n/g, "\n").trim();
  if (!text.includes("-----BEGIN")) {
    try {
      text = Buffer.from(text, "base64").toString("utf8").trim();
    } catch {
      throw invalidKey();
    }
  }
  try {
    const key = createPrivateKey(text);
    if (key.asymmetricKeyType !== "rsa") throw invalidKey();
    return key;
  } catch {
    throw invalidKey();
  }
}

const b64url = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");

export function signAppJwt(cfg: { appId: string; key: KeyObject }, now = Date.now()): string {
  const sec = Math.floor(now / 1000);
  const input = `${b64url({ alg: "RS256", typ: "JWT" })}.${b64url({ iat: sec - 60, exp: sec + 540, iss: cfg.appId })}`;
  const sig = createSign("RSA-SHA256").update(input).sign(cfg.key).toString("base64url");
  return `${input}.${sig}`;
}

// JWT가 ETag 캐시 키에 남지 않도록 githubFetch 대신 fetch를 직접 쓴다.
async function appRequest<T>(jwt: string, method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${githubApiUrl()}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${jwt}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new VcsServiceUnavailableError("GitHub App request failed: network error or timeout");
  }
  if (!res.ok) throw new VcsServiceUnavailableError(`GitHub App request failed: ${res.status}`);
  try {
    return (await res.json()) as T;
  } catch {
    throw new VcsServiceUnavailableError(`GitHub App request failed: ${res.status} invalid body`);
  }
}

export async function createInstallationClient(repo: RepoRef, cfg: AppConfig): Promise<VcsClient> {
  const jwt = signAppJwt({ appId: cfg.appId, key: parsePrivateKey(cfg.privateKey) });
  const seg = encodeURIComponent;
  const inst = await appRequest<{ id?: number }>(jwt, "GET", `/repos/${seg(repo.owner)}/${seg(repo.name)}/installation`);
  if (typeof inst.id !== "number") throw new VcsServiceUnavailableError("GitHub App request failed: no installation");
  const tok = await appRequest<{ token?: string }>(jwt, "POST", `/app/installations/${inst.id}/access_tokens`, {
    repositories: [repo.name],
    permissions: { contents: "write", pull_requests: "write", issues: "write", metadata: "read" },
  });
  if (!tok.token) throw new VcsServiceUnavailableError("GitHub App request failed: no token");
  return createGithubClient(tok.token, { mode: "app", appSlug: cfg.slug });
}
