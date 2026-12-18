import { afterEach, describe, expect, it, vi } from "vitest";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { createInstallationClient, parsePrivateKey, signAppJwt } from "@/lib/vcs/github/app";
import { createGithubClient } from "@/lib/vcs/github/client";
import { VcsServiceUnavailableError } from "@/lib/vcs/types";

const API = "https://api.github.com";
const repo = { owner: "acme", name: "app" };
const pkcs8 = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pkcs8Pem = pkcs8.privateKey.export({ type: "pkcs8", format: "pem" }) as string;
const pkcs1Pem = pkcs8.privateKey.export({ type: "pkcs1", format: "pem" }) as string;

describe("parsePrivateKey", () => {
  it("accepts escaped, base64, pkcs1; rejects garbage without leaking", () => {
    for (const raw of [
      pkcs8Pem,
      pkcs8Pem.trim().replace(/\n/g, "\\n"),
      Buffer.from(pkcs8Pem).toString("base64"),
      pkcs1Pem,
      `"${pkcs1Pem.trim().replace(/\n/g, "\\n")}"`,
    ]) {
      expect(parsePrivateKey(raw).asymmetricKeyType).toBe("rsa");
    }
    const garbage = "-----BEGIN PRIVATE KEY-----\nSECRETGARBAGE\n-----END PRIVATE KEY-----";
    let err: unknown;
    try {
      parsePrivateKey(garbage);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(VcsServiceUnavailableError);
    expect((err as Error).message).toBe("invalid app private key");
  });
});

describe("signAppJwt", () => {
  it("header RS256, iat now-60, exp now+540, iss appId, verifies with public key", () => {
    const jwt = signAppJwt({ appId: "123", key: parsePrivateKey(pkcs8Pem) }, 1_000_000_000_000);
    const [h, p, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    expect(JSON.parse(Buffer.from(p, "base64url").toString())).toEqual({
      iat: 1_000_000_000 - 60,
      exp: 1_000_000_000 + 540,
      iss: "123",
    });
    const ok = createVerify("RSA-SHA256")
      .update(`${h}.${p}`)
      .verify(pkcs8.publicKey, Buffer.from(s, "base64url"));
    expect(ok).toBe(true);
  });
});

const cfg = { appId: "123", privateKey: pkcs8Pem, slug: "pm-app" };

describe("createInstallationClient", () => {
  it("requests narrowed token for the repo", async () => {
    let jwt1 = "";
    let jwt2 = "";
    let body: unknown;
    let viewerAuth = "";
    server.use(
      http.get(`${API}/repos/acme/app/installation`, ({ request }) => {
        jwt1 = request.headers.get("authorization") ?? "";
        return HttpResponse.json({ id: 77 });
      }),
      http.post(`${API}/app/installations/77/access_tokens`, async ({ request }) => {
        jwt2 = request.headers.get("authorization") ?? "";
        body = await request.json();
        return HttpResponse.json({ token: "ghs_inst" }, { status: 201 });
      }),
      http.get(`${API}/user`, ({ request }) => {
        viewerAuth = request.headers.get("authorization") ?? "";
        return HttpResponse.json({ id: 9, login: "pm-app[bot]", name: null, avatar_url: "" });
      }),
    );
    const client = await createInstallationClient(repo, cfg);
    expect(jwt1).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    expect(jwt2).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    expect(body).toEqual({
      repositories: ["app"],
      permissions: { contents: "write", pull_requests: "write", issues: "write", metadata: "read" },
    });
    await client.getViewer();
    expect(viewerAuth).toBe("Bearer ghs_inst");
  });

  it("installation 404 → VcsServiceUnavailableError", async () => {
    server.use(http.get(`${API}/repos/acme/app/installation`, () => new HttpResponse(null, { status: 404 })));
    const err = await createInstallationClient(repo, cfg).catch((e) => e);
    expect(err).toBeInstanceOf(VcsServiceUnavailableError);
    expect(err.message).toContain("404");
    expect(err.message).not.toMatch(/Bearer|eyJ|BEGIN/);
  });

  it("access_tokens 422 → VcsServiceUnavailableError, no secrets in message", async () => {
    server.use(
      http.get(`${API}/repos/acme/app/installation`, () => HttpResponse.json({ id: 77 })),
      http.post(`${API}/app/installations/77/access_tokens`, () =>
        HttpResponse.json({ token: "ghs_leak", message: "bad" }, { status: 422 }),
      ),
    );
    const err = await createInstallationClient(repo, cfg).catch((e) => e);
    expect(err).toBeInstanceOf(VcsServiceUnavailableError);
    expect(err.message).toContain("422");
    expect(err.message).not.toMatch(/ghs_|eyJ|BEGIN/);
  });

  it("network error → VcsServiceUnavailableError", async () => {
    server.use(http.get(`${API}/repos/acme/app/installation`, () => HttpResponse.error()));
    await expect(createInstallationClient(repo, cfg)).rejects.toBeInstanceOf(VcsServiceUnavailableError);
  });

  it("invalid private key → VcsServiceUnavailableError", async () => {
    await expect(createInstallationClient(repo, { ...cfg, privateKey: "nope" })).rejects.toBeInstanceOf(
      VcsServiceUnavailableError,
    );
  });
});

describe("author identity", () => {
  afterEach(() => vi.unstubAllEnvs());

  const viewerMock = () =>
    server.use(
      http.get(`${API}/user`, () => HttpResponse.json({ id: 42, login: "kim", name: "Kim", avatar_url: "u" })),
    );

  it("viewer commitEmail uses id+login noreply", async () => {
    viewerMock();
    expect((await createGithubClient("t-ce-1").getViewer()).commitEmail).toBe("42+kim@users.noreply.github.com");
  });

  it("viewer commitEmail on GHES uses users.noreply.{oauth host}", async () => {
    vi.stubEnv("GITHUB_API_URL", "https://ghe.example.com/api/v3");
    vi.stubEnv("GITHUB_OAUTH_URL", "https://ghe.example.com");
    server.use(
      http.get("https://ghe.example.com/api/v3/user", () =>
        HttpResponse.json({ id: 42, login: "kim", name: null, avatar_url: "" }),
      ),
    );
    expect((await createGithubClient("t-ce-2").getViewer()).commitEmail).toBe(
      "42+kim@users.noreply.ghe.example.com",
    );
  });

  const pull = (login: string) => ({
    number: 5,
    html_url: "u",
    title: "t",
    body: "",
    state: "open",
    merged_at: null,
    base: { ref: "main" },
    head: { ref: "x", sha: "s" },
    user: { login },
    created_at: "a",
    updated_at: "b",
  });
  const byService = async (login: string, opts?: Parameters<typeof createGithubClient>[1]) => {
    server.use(
      http.get(`${API}/repos/acme/app/pulls/5`, () => HttpResponse.json(pull(login))),
      http.get(`${API}/repos/acme/app/pulls/5/files`, () => HttpResponse.json([])),
    );
    return (await createGithubClient(`t-bs-${login}-${opts?.mode}`, opts).getChangeRequest(repo, "5"))!.byService;
  };

  it("byService true for slug and slug[bot], false otherwise and in oauth mode", async () => {
    const app = { mode: "app", appSlug: "pm-app" } as const;
    expect(await byService("pm-app", app)).toBe(true);
    expect(await byService("PM-App[bot]", app)).toBe(true);
    expect(await byService("kim", app)).toBe(false);
    expect(await byService("pm-app-evil", app)).toBe(false);
    expect(await byService("pm-app[bot]")).toBe(false);
  });
});
