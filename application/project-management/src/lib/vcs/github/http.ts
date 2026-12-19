import { createHash } from "node:crypto";
import { githubApiUrl, githubGraphqlUrl } from "@/lib/env";
import { VcsAuthError, VcsForbiddenError, VcsNotFoundError } from "@/lib/vcs/types";

const MAX_CACHE = 500;

interface CacheEntry {
  etag: string;
  data: unknown;
  link: string | null;
}

// Map은 삽입 순서를 유지하므로 첫 키가 가장 오래된 항목이다.
const cache = new Map<string, CacheEntry>();

const cacheKey = (token: string, path: string) =>
  createHash("sha256").update(token).digest("hex") + path;

function headers(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

function remember(key: string, entry: CacheEntry) {
  cache.delete(key);
  cache.set(key, entry);
  while (cache.size > MAX_CACHE) {
    cache.delete(cache.keys().next().value as string);
  }
}

type FetchResult<T> = { status: number; data: T | null; link: string | null };

// 오류 상태는 던지고, 정상 응답으로 취급할 상태(404 GET, 빈 저장소의 409)는 결과를 돌려준다. 그 외에는 null.
function statusResult<T>(res: Response, method: string, path: string): FetchResult<T> | null {
  if (res.status === 401) throw new VcsAuthError("GitHub authentication failed");
  if (res.status === 403) throw new VcsForbiddenError("GitHub access forbidden");
  if (res.status === 404) {
    if (method !== "GET") throw new VcsNotFoundError(`GitHub target not found: ${method} ${path}`);
    return { status: 404, data: null, link: null };
  }
  // 커밋이 없는 빈 저장소는 git ref/tree 조회에서 409를 반환한다.
  if (res.status === 409 && path.includes("/git/ref")) return { status: 409, data: null, link: null };
  if (!res.ok) throw new Error(`GitHub request failed: ${res.status} ${method} ${path}`);
  return null;
}

export async function githubFetch<T>(
  token: string,
  path: string,
  init?: { method?: string; body?: unknown; allowStatus?: number[] },
): Promise<{ status: number; data: T | null; link: string | null }> {
  const method = init?.method ?? "GET";
  const isGet = method === "GET";
  const key = cacheKey(token, path);
  const cached = isGet ? cache.get(key) : undefined;

  const reqHeaders = headers(token);
  if (cached) reqHeaders["If-None-Match"] = cached.etag;
  if (init?.body !== undefined) reqHeaders["Content-Type"] = "application/json";

  const url = /^https?:\/\//.test(path) ? path : `${githubApiUrl()}${path}`;
  const res = await fetch(url, {
    method,
    headers: reqHeaders,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });

  if (res.status === 304 && cached) {
    remember(key, cached);
    return { status: 200, data: cached.data as T, link: cached.link };
  }
  if (init?.allowStatus?.includes(res.status)) {
    const data = (await res.json().catch(() => null)) as T | null;
    return { status: res.status, data, link: null };
  }
  const failure = statusResult<T>(res, method, path);
  if (failure) return failure;

  if (res.status === 204) return { status: 204, data: null, link: null };
  const data = (await res.json()) as T;
  const link = res.headers.get("link");
  const etag = res.headers.get("etag");
  // 트리 응답은 크고 스냅샷 메모가 이미 재사용을 담당하므로 ETag 캐시에 넣지 않는다.
  if (isGet && !path.includes("/git/trees/")) {
    if (etag) remember(key, { etag, data, link });
    else cache.delete(key);
  }
  return { status: res.status, data, link };
}

export async function githubGraphql<T>(token: string, query: string): Promise<T> {
  const { data } = await githubFetch<{ data?: T; errors?: { message: string }[] }>(
    token,
    githubGraphqlUrl(),
    { method: "POST", body: { query } },
  );
  if (!data) throw new Error("GitHub GraphQL returned no response");
  if (data.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${data.errors.map((e) => e.message).join("; ")}`);
  }
  return data.data as T;
}
