import { afterEach, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw/server";
import { githubFetch, githubGraphql } from "@/lib/vcs/github/http";
import { VcsAuthError, VcsForbiddenError, VcsNotFoundError } from "@/lib/vcs/types";

const API = "https://api.github.com";

describe("GITHUB_API_URL override", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("routes REST and GraphQL calls to the configured base URL", async () => {
    vi.stubEnv("GITHUB_API_URL", "https://ghe.example.com/api/v3/");
    const seen: string[] = [];
    server.use(
      http.get("https://ghe.example.com/api/v3/ping", () => {
        seen.push("rest");
        return HttpResponse.json({ ok: true });
      }),
      http.post("https://ghe.example.com/api/graphql", () => {
        seen.push("graphql");
        return HttpResponse.json({ data: { x: 1 } });
      }),
    );
    await githubFetch("tok-ghe", "/ping");
    expect(await githubGraphql("tok-ghe", "query { x }")).toEqual({ x: 1 });
    expect(seen).toEqual(["rest", "graphql"]);
  });
});

describe("githubFetch", () => {
  it("sends If-None-Match and returns cached data on 304", async () => {
    let seen: string | null = "unset";
    let call = 0;
    server.use(
      http.get(`${API}/etag-case`, ({ request }) => {
        call += 1;
        if (call === 1) {
          return HttpResponse.json(
            { n: 1 },
            { headers: { ETag: '"abc"', Link: '<x>; rel="next"' } },
          );
        }
        seen = request.headers.get("if-none-match");
        return new HttpResponse(null, { status: 304 });
      }),
    );
    const first = await githubFetch<{ n: number }>("tok-etag", "/etag-case");
    const second = await githubFetch<{ n: number }>("tok-etag", "/etag-case");
    expect(first.data).toEqual({ n: 1 });
    expect(seen).toBe('"abc"');
    expect(second).toEqual({ status: 200, data: { n: 1 }, link: '<x>; rel="next"' });
  });

  it("does not share ETags between tokens", async () => {
    const seen: (string | null)[] = [];
    server.use(
      http.get(`${API}/iso`, ({ request }) => {
        seen.push(request.headers.get("if-none-match"));
        return HttpResponse.json({}, { headers: { ETag: '"iso"' } });
      }),
    );
    await githubFetch("tok-iso-a", "/iso");
    await githubFetch("tok-iso-b", "/iso");
    expect(seen).toEqual([null, null]);
  });

  it("drops the cached entry when a 200 arrives without an ETag", async () => {
    const seen: (string | null)[] = [];
    let call = 0;
    server.use(
      http.get(`${API}/stale`, ({ request }) => {
        call += 1;
        seen.push(request.headers.get("if-none-match"));
        return call === 2
          ? HttpResponse.json({})
          : HttpResponse.json({}, { headers: { ETag: '"s"' } });
      }),
    );
    await githubFetch("tok-stale", "/stale");
    await githubFetch("tok-stale", "/stale");
    await githubFetch("tok-stale", "/stale");
    expect(seen).toEqual([null, '"s"', null]);
  });

  it("evicts the least recently used entry, keeping entries refreshed by a 304", async () => {
    const seen = new Map<string, string | null>();
    const stub = vi.fn(async (url: string, init: RequestInit) => {
      const inm = (init.headers as Record<string, string>)["If-None-Match"] ?? null;
      seen.set(url.split("/").pop() as string, inm);
      return inm
        ? new Response(null, { status: 304 })
        : Response.json({}, { headers: { ETag: '"l"' } });
    });
    vi.stubGlobal("fetch", stub);
    try {
      for (let i = 0; i < 500; i++) await githubFetch("tok-lru", `/lru/${i}`);
      await githubFetch("tok-lru", "/lru/0");
      await githubFetch("tok-lru", "/lru/500");
      await githubFetch("tok-lru", "/lru/0");
      expect(seen.get("0")).toBe('"l"');
      await githubFetch("tok-lru", "/lru/1");
      expect(seen.get("1")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sends auth and API headers", async () => {
    let headers: Headers | undefined;
    server.use(
      http.get(`${API}/hdrs`, ({ request }) => {
        headers = request.headers;
        return HttpResponse.json({});
      }),
    );
    await githubFetch("tok-h", "/hdrs");
    expect(headers?.get("authorization")).toBe("Bearer tok-h");
    expect(headers?.get("accept")).toBe("application/vnd.github+json");
    expect(headers?.get("x-github-api-version")).toBe("2022-11-28");
  });

  it("throws VcsAuthError on 401 without leaking the token", async () => {
    server.use(http.get(`${API}/a401`, () => new HttpResponse(null, { status: 401 })));
    const err = await githubFetch("secret-token", "/a401").catch((e) => e);
    expect(err).toBeInstanceOf(VcsAuthError);
    expect(err.message).not.toContain("secret-token");
  });

  it("throws VcsForbiddenError on 403", async () => {
    server.use(http.get(`${API}/a403`, () => new HttpResponse(null, { status: 403 })));
    await expect(githubFetch("t", "/a403")).rejects.toBeInstanceOf(VcsForbiddenError);
  });

  it("throws VcsNotFoundError on a 404 for a write request", async () => {
    server.use(http.post(`${API}/missing-target`, () => new HttpResponse(null, { status: 404 })));
    await expect(githubFetch("tok-nf", "/missing-target", { method: "POST", body: {} })).rejects.toBeInstanceOf(
      VcsNotFoundError,
    );
  });

  it("returns null data on 404", async () => {
    server.use(http.get(`${API}/a404`, () => new HttpResponse(null, { status: 404 })));
    expect(await githubFetch("t", "/a404")).toEqual({ status: 404, data: null, link: null });
  });

  it("throws Error on 500", async () => {
    server.use(http.get(`${API}/a500`, () => new HttpResponse(null, { status: 500 })));
    await expect(githubFetch("t", "/a500")).rejects.toThrow(/500/);
  });

  it("sends JSON body for non-GET without caching", async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/post`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ok: true });
      }),
    );
    const r = await githubFetch("t", "/post", { method: "POST", body: { a: 1 } });
    expect(body).toEqual({ a: 1 });
    expect(r.data).toEqual({ ok: true });
  });
});

describe("githubGraphql", () => {
  it("returns data and throws on errors", async () => {
    server.use(
      http.post(`${API}/graphql`, async ({ request }) => {
        const { query } = (await request.json()) as { query: string };
        return query === "good"
          ? HttpResponse.json({ data: { x: 1 } })
          : HttpResponse.json({ errors: [{ message: "boom" }] });
      }),
    );
    expect(await githubGraphql("t", "good")).toEqual({ x: 1 });
    await expect(githubGraphql("t", "bad")).rejects.toThrow(/boom/);
  });

  it("does not store /git/trees/ responses in the ETag cache", async () => {
    const seen: (string | null)[] = [];
    server.use(
      http.get(`${API}/repos/o/r/git/trees/abc`, ({ request }) => {
        seen.push(request.headers.get("if-none-match"));
        return HttpResponse.json({ tree: [] }, { headers: { ETag: '"tree"' } });
      }),
    );
    await githubFetch("tok-tree", "/repos/o/r/git/trees/abc?recursive=1");
    await githubFetch("tok-tree", "/repos/o/r/git/trees/abc?recursive=1");
    expect(seen).toEqual([null, null]);
  });
});
