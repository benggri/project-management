import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { COLLABORATORS, ACME_APP_DOCS, EXISTING_TAGS, buildLargeDocs } from "./fixtures.ts";

const PORT = Number(process.env.MOCK_GITHUB_PORT ?? 4010);
const TOKEN = "mock-access-token";
const SHA = "a".repeat(40);

let expired = false;
let commitsFail = false;

const REPOS: Record<string, { status: number; docs?: Record<string, string> | null }> = {
  "acme/app": { status: 200, docs: ACME_APP_DOCS },
  "acme/empty": { status: 200, docs: null },
  "acme/large": { status: 200, docs: buildLargeDocs() },
  "acme/secret": { status: 404 },
  "acme/forbidden": { status: 403 },
};

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

// 12:00 KST(03:00Z) 기준으로 만들어 KST 날짜 경계와 겹치지 않게 한다.
function acmeCommits() {
  const noon = new Date();
  noon.setUTCHours(3, 0, 0, 0);
  const daysAgo = [0, 1, 1, 10, 40];
  return daysAgo.map((d, i) => ({
    sha: String(i).repeat(40),
    commit: { committer: { date: new Date(noon.getTime() - d * 86_400_000).toISOString() } },
  }));
}

// 최근 30일에 350건 분산(03:00Z 전후). 최신순으로 100건씩 페이지네이션한다.
const LARGE_COMMITS = (() => {
  const base = new Date();
  base.setUTCHours(3, 0, 0, 0);
  return Array.from({ length: 350 }, (_, i) => ({
    sha: i.toString(16).padStart(40, "0"),
    commit: { committer: { date: new Date(base.getTime() - (i % 30) * 86_400_000 - (i % 7) * 60_000).toISOString() } },
  }));
})();

function repoJson(full: string) {
  const [owner, name] = full.split("/");
  return {
    name,
    full_name: full,
    private: true,
    default_branch: "main",
    owner: { login: owner },
    permissions: { admin: true, maintain: true, push: true, triage: true, pull: true },
  };
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const path = url.pathname;
  const method = req.method ?? "GET";

  if (method === "POST" && path === "/__mock/expire") {
    expired = true;
    return json(res, 200, { expired });
  }
  if (method === "POST" && path === "/__mock/reset") {
    expired = false;
    commitsFail = false;
    return json(res, 200, { expired });
  }
  if (method === "POST" && path === "/__mock/commits-fail") {
    commitsFail = true;
    return json(res, 200, { commitsFail });
  }
  if (method === "GET" && path === "/__mock/health") return json(res, 200, { ok: true });

  if (method === "GET" && path === "/login/oauth/authorize") {
    const redirectUri = url.searchParams.get("redirect_uri");
    const state = url.searchParams.get("state");
    if (!redirectUri || !state) return json(res, 400, { error: "bad_request" });
    const target = new URL(redirectUri);
    target.searchParams.set("code", "mock-code");
    target.searchParams.set("state", state);
    res.writeHead(302, { Location: target.toString() });
    return res.end();
  }
  if (method === "POST" && path === "/login/oauth/access_token") {
    const body = JSON.parse((await readBody(req)) || "{}") as { code?: string };
    if (body.code !== "mock-code") return json(res, 200, { error: "bad_verification_code" });
    return json(res, 200, { access_token: TOKEN, token_type: "bearer", scope: "repo,read:org,read:user" });
  }

  // 이하는 인증이 필요한 API
  if (expired || req.headers.authorization !== `Bearer ${TOKEN}`) {
    return json(res, 401, { message: "Bad credentials" });
  }

  if (method === "GET" && path === "/user") {
    return json(res, 200, { login: "alice", name: "Alice", avatar_url: "" });
  }
  if (method === "GET" && path === "/user/repos") {
    return json(res, 200, [repoJson("acme/app"), repoJson("acme/empty"), repoJson("acme/large")]);
  }

  if (method === "POST" && path === "/graphql") {
    const { query } = JSON.parse(await readBody(req)) as { query: string };
    const full = /repository\(owner:"([^"]+)", name:"([^"]+)"\)/.exec(query);
    const docs = full ? REPOS[`${full[1]}/${full[2]}`]?.docs : null;
    if (!docs) return json(res, 200, { data: { repository: null } });
    const repository: Record<string, { text: string } | null> = {};
    for (const m of query.matchAll(/(f\d+): object\(expression:("(?:[^"\\]|\\.)*")\)/g)) {
      const filePath = (JSON.parse(m[2]) as string).slice(SHA.length + 1);
      repository[m[1]] = filePath in docs ? { text: docs[filePath] } : null;
    }
    return json(res, 200, { data: { repository } });
  }

  const m = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(path);
  if (method === "GET" && m) {
    const full = `${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}`;
    const rest = m[3] ?? "";
    const repo = REPOS[full];
    if (!repo) return json(res, 404, { message: "Not Found" });
    if (repo.status !== 200) return json(res, repo.status, { message: repo.status === 403 ? "Forbidden" : "Not Found" });

    if (rest === "") return json(res, 200, repoJson(full));
    if (rest === "/collaborators") {
      return json(res, 200, COLLABORATORS.map((c) => ({ ...c, avatar_url: "" })));
    }
    if (rest === "/commits") {
      if (commitsFail) return json(res, 500, { message: "Server Error" });
      if (full === "acme/large") {
        const page = Number(url.searchParams.get("page") ?? "1");
        const slice = LARGE_COMMITS.slice((page - 1) * 100, page * 100);
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (page * 100 < LARGE_COMMITS.length) {
          const next = new URL(url);
          next.searchParams.set("page", String(page + 1));
          headers.Link = `<${next.toString()}>; rel="next"`;
        }
        res.writeHead(200, headers);
        return res.end(JSON.stringify(slice));
      }
      return json(res, 200, full === "acme/app" ? acmeCommits() : []);
    }
    if (rest.startsWith("/git/ref/heads/")) {
      if (!repo.docs) return json(res, 409, { message: "Git Repository is empty." });
      return json(res, 200, { ref: "refs/heads/main", object: { sha: SHA, type: "commit" } });
    }
    if (rest.startsWith("/git/ref/tags/")) {
      const tag = decodeURIComponent(rest.slice("/git/ref/tags/".length));
      if (!EXISTING_TAGS.has(tag)) return json(res, 404, { message: "Not Found" });
      return json(res, 200, { ref: `refs/tags/${tag}`, object: { sha: SHA, type: "commit" } });
    }
    if (rest.startsWith("/git/trees/")) {
      if (!repo.docs) return json(res, 404, { message: "Not Found" });
      const tree = Object.keys(repo.docs).map((p) => ({ path: p, type: "blob", sha: SHA }));
      return json(res, 200, { sha: SHA, tree, truncated: false });
    }
  }

  return json(res, 404, { message: `Not Found: ${method} ${path}` });
}

const server = createServer((req, res) => {
  handle(req, res).catch((e) => json(res, 500, { message: String(e) }));
});
// 기본 5초 keep-alive는 undici가 재사용하려는 유휴 소켓을 먼저 닫아 "other side closed"를 낸다.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
server.listen(PORT, () => console.log(`mock github listening on ${PORT}`));
