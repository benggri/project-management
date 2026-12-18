import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { COLLABORATORS, ACME_APP_DOCS, EXISTING_TAGS, WRITE_LOGINS, buildLargeDocs } from "./fixtures.ts";
import {
  APP_ID,
  BOT_GRAPHQL_LOGIN,
  BOT_REST_LOGIN,
  createAppState,
  type InstallationTokenRequest,
  type MockInstallation,
} from "./app.ts";
import { APP_PROXY_REPO, RepoState, WRITE_REPO, createWriteState, permissionsOf } from "./state.ts";

const PORT = Number(process.env.MOCK_GITHUB_PORT ?? 4010);
const TOKEN = "mock-access-token";
const APP_CLIENT_ID = "e2e-app-client";
const MOCK_ORIGIN = `http://localhost:${PORT}`;
const SHA = "a".repeat(40);

let expired = false;
let commitsFail = false;
let write = createWriteState();
let app = createAppState();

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

const ORGS: Record<string, { org: string; role: "admin" | "member" }[]> = {
  alice: [
    { org: "acme", role: "admin" },
    { org: "beta", role: "member" },
  ],
};

// 정적 저장소와 상태 저장소 모두에서 대소문자 무시로 찾는다.
function existingFullName(full: string): boolean {
  const key = full.toLowerCase();
  return write.repos.has(key) || Object.keys(REPOS).some((k) => k.toLowerCase() === key);
}

function stateRepo(full: string): RepoState | undefined {
  return write.repos.get(full.toLowerCase());
}

// App 사용자 토큰이 볼 수 있는 저장소(설치된 계정의 전체 또는 선택 목록).
function installedRepos(inst: MockInstallation): string[] {
  const owner = inst.account.toLowerCase();
  if (inst.repos !== "all") return inst.repos.map((n) => `${inst.account}/${n}`).filter(existingFullName);
  const names = [
    ...Object.entries(REPOS).filter(([, r]) => r.status === 200).map(([k]) => k),
    ...[...write.repos.values()].map((r) => r.full),
  ];
  return names.filter((n) => n.toLowerCase().startsWith(`${owner}/`));
}

const viewerIds = new Map<string, number>();
// 처음 본 로그인 순서대로 안정적이고 서로 다른 숫자 id를 준다.
function viewerId(login: string): number {
  if (!viewerIds.has(login)) viewerIds.set(login, 1001 + viewerIds.size);
  return viewerIds.get(login)!;
}

const installationOwners = new Map<number, string>();
// 소유자마다 고정된 설치 id를 준다.
function installationIdOf(owner: string): number {
  for (const [id, o] of installationOwners) if (o === owner) return id;
  const id = 7001 + installationOwners.size;
  installationOwners.set(id, owner);
  return id;
}

function isInstalled(full: string, login: string): boolean {
  const key = full.toLowerCase();
  const inst = app.installationsFor(login);
  // acme/secret·acme/forbidden 같은 고정 응답 저장소는 설치 여부와 무관하게 원래 응답을 유지한다.
  return inst.some(
    (i) =>
      i.account.toLowerCase() === key.split("/")[0] &&
      (i.repos === "all" || installedRepos(i).some((n) => n.toLowerCase() === key)),
  );
}

function repoJson(full: string) {
  const [owner, name] = full.split("/");
  const state = stateRepo(full);
  if (state) {
    return {
      name,
      full_name: state.full,
      private: state.isPrivate,
      description: state.description,
      default_branch: state.defaultBranch,
      owner: { login: state.full.split("/")[0] },
      permissions: permissionsOf(state, write.viewer),
      allow_squash_merge: true,
      allow_merge_commit: false,
      allow_rebase_merge: false,
    };
  }
  return {
    name,
    full_name: full,
    private: true,
    default_branch: "main",
    owner: { login: owner },
    permissions: { admin: true, maintain: true, push: true, triage: true, pull: true },
  };
}


interface ReqBody {
  ref?: string;
  sha?: string;
  message?: string;
  tree?: string | { path: string; sha?: string | null; content?: string }[];
  parents?: string[];
  base_tree?: string;
  name?: string;
  color?: string;
  labels?: string[];
  head?: string;
  base?: string;
  title?: string;
  body?: string;
  state?: string;
  state_reason?: string;
  event?: string;
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const GRAPHQL_STATE: Record<string, string> = { added: "ADDED", modified: "MODIFIED", removed: "DELETED" };

function writeGraphql(r: RepoState, query: string) {
  const repository: Record<string, unknown> = {};
  if (query.includes("pullRequests(")) {
    const wanted = JSON.parse(/labels: (\[[^\]]*\])/.exec(query)?.[1] ?? "[]") as string[];
    const baseRef = /baseRefName: ("(?:[^"\\]|\\.)*")/.exec(query);
    const base = baseRef ? (JSON.parse(baseRef[1]) as string) : null;
    const nodes = [...r.items.values()]
      .filter((i) => i.kind === "pull" && i.state === "open")
      .filter((i) => (base === null || i.base === base) && i.labels.some((l) => wanted.includes(l)))
      .sort((a, b) => b.number - a.number)
      .map((i) => {
        const files = r.pullChanges(i);
        const m = r.mergeable(i);
        return {
          number: i.number,
          url: `${MOCK_ORIGIN}/${r.full}/pull/${i.number}`,
          title: i.title,
          body: i.body,
          headRefName: i.head,
          headRefOid: r.branches.get(i.head) ?? "",
          baseRefName: i.base,
          author: { login: i.user === BOT_REST_LOGIN ? BOT_GRAPHQL_LOGIN : i.user },
          labels: { nodes: i.labels.map((name) => ({ name })) },
          files: {
            totalCount: files.length,
            nodes: files.slice(0, 20).map((f) => ({ path: f.path, changeType: GRAPHQL_STATE[f.status] })),
          },
          mergeable: m ? "MERGEABLE" : "CONFLICTING",
          createdAt: i.createdAt,
          updatedAt: i.updatedAt,
        };
      });
    repository.pullRequests = { nodes };
  }
  for (const m of query.matchAll(/(f\d+): object\(expression:("(?:[^"\\]|\\.)*")\)/g)) {
    const expr = JSON.parse(m[2]) as string;
    const at = expr.indexOf(":");
    const file = r.readFile(r.resolve(expr.slice(0, at)) ?? "", expr.slice(at + 1));
    repository[m[1]] = file ? { text: file.content } : null;
  }
  return { data: { repository } };
}

const refName = (rest: string, prefix: string) => decodeURIComponent(rest.slice(prefix.length));

async function handleWriteRepo(
  r: RepoState,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  method: string,
  rest: string,
  actor: string = write.viewer,
  service = false,
) {
  // 설치 토큰은 그 저장소에만 쓸 수 있고, 만든 항목의 작성자는 봇이다.
  const canPush = service || !!permissionsOf(r, actor).push;
  const author = actor;
  const readJson = async () => JSON.parse((await readBody(req)) || "{}") as ReqBody;
  const forbidden = () => json(res, 403, { message: "Resource not accessible" });
  const notFound = () => json(res, 404, { message: "Not Found" });
  const itemOf = (n: string) => r.items.get(Number(n));

  if (rest === "" && method === "GET") return json(res, 200, repoJson(r.full));
  if (rest === "/collaborators" && method === "GET") {
    return json(res, 200, r.collaborators.map((c) => ({ ...c, avatar_url: "" })));
  }
  if (rest === "/commits" && method === "GET") {
    const head = r.branches.get("main");
    if (!head) return json(res, 409, { message: "Git Repository is empty." });
    const list = [];
    for (let s: string | undefined = head; s; s = r.commits.get(s)?.parents[0]) {
      list.push({ sha: s, commit: { committer: { date: (r.commits.get(s) as { date: string }).date } } });
    }
    return json(res, 200, list);
  }

  if (rest.startsWith("/git/ref/heads/") && method === "GET") {
    const name = refName(rest, "/git/ref/heads/");
    const sha = r.branches.get(name);
    if (!sha) return r.branches.size === 0 ? json(res, 409, { message: "Git Repository is empty." }) : notFound();
    return json(res, 200, { ref: `refs/heads/${name}`, object: { sha, type: "commit" } });
  }
  if (rest.startsWith("/git/ref/tags/") && method === "GET") {
    const tag = decodeURIComponent(rest.slice("/git/ref/tags/".length));
    if (!r.tags.has(tag)) return notFound();
    return json(res, 200, { ref: `refs/tags/${tag}`, object: { sha: r.branches.get(r.defaultBranch) ?? "", type: "commit" } });
  }

  if (rest === "/git/refs" && method === "POST") {
    if (!canPush) return forbidden();
    const body = await readJson();
    const name = String(body.ref ?? "").replace(/^refs\/heads\//, "");
    if (r.branches.has(name)) return json(res, 422, { message: "Reference already exists" });
    if (!r.commits.has(body.sha ?? "")) return json(res, 422, { message: "Object does not exist" });
    r.branches.set(name, body.sha as string);
    return json(res, 201, { ref: `refs/heads/${name}`, object: { sha: body.sha, type: "commit" } });
  }
  if (rest.startsWith("/git/refs/heads/") && (method === "PATCH" || method === "DELETE")) {
    if (!canPush) return forbidden();
    const name = refName(rest, "/git/refs/heads/");
    if (!r.branches.has(name)) return json(res, 422, { message: "Reference does not exist" });
    if (method === "DELETE") {
      r.branches.delete(name);
      res.writeHead(204);
      return res.end();
    }
    const body = await readJson();
    if (!r.commits.has(body.sha ?? "")) return json(res, 422, { message: "Object does not exist" });
    if (r.protectDefault && name === r.defaultBranch) {
      return json(res, 422, { message: `Protected branch update failed for refs/heads/${name}.` });
    }
    r.branches.set(name, body.sha as string);
    return json(res, 200, { ref: `refs/heads/${name}`, object: { sha: body.sha, type: "commit" } });
  }

  if (rest.startsWith("/git/commits/") && method === "GET") {
    const c = r.commits.get(refName(rest, "/git/commits/"));
    if (!c) return notFound();
    return json(res, 200, { sha: c.sha, message: c.message, tree: { sha: c.treeSha }, parents: c.parents.map((sha) => ({ sha })) });
  }
  if (rest === "/git/commits" && method === "POST") {
    if (!canPush) return forbidden();
    const body = await readJson();
    if (typeof body.tree !== "string" || !r.trees.has(body.tree)) return json(res, 422, { message: "Tree does not exist" });
    const c = r.putCommit(String(body.message ?? ""), body.tree as string, body.parents ?? []);
    app.commits.push({ repo: r.full, message: c.message, author });
    return json(res, 201, { sha: c.sha, tree: { sha: c.treeSha } });
  }
  if (rest === "/git/trees" && method === "POST") {
    if (!canPush) return forbidden();
    const body = await readJson();
    const tree = new Map(r.trees.get(body.base_tree ?? "") ?? []);
    for (const e of (body.tree ?? []) as { path: string; sha?: string | null; content?: string }[]) {
      if (typeof e.content === "string") tree.set(e.path, r.putBlob(e.content));
      else if (e.sha === null) tree.delete(e.path);
      else if (e.sha) tree.set(e.path, e.sha);
    }
    return json(res, 201, { sha: r.putTree(tree) });
  }
  if (rest.startsWith("/git/trees/") && method === "GET") {
    const key = refName(rest, "/git/trees/");
    const tree = r.trees.get(key) ?? r.treeOf(r.resolve(key) ?? "");
    if (!tree) return notFound();
    return json(res, 200, {
      sha: key,
      tree: [...tree].map(([path, sha]) => ({ path, type: "blob", sha })),
      truncated: false,
    });
  }

  if (rest.startsWith("/contents/") && method === "GET") {
    const path = refName(rest, "/contents/");
    const ref = url.searchParams.get("ref") ?? "main";
    let sha = r.resolve(ref);
    if (!sha) return notFound();
    // commitFiles는 브랜치 head SHA로 읽는다. 이름으로 읽는 요청은 탐지 대상이 아니다.
    if (r.conflictNextCommit && !r.branches.has(ref)) {
      // 같은 head를 공유하면 기본 브랜치가 아닌 브랜치가 커밋 대상이다.
      const matches = [...r.branches].filter(([, s]) => s === sha).map(([n]) => n);
      const branch = r.conflictBranch
        ? matches.find((n) => n === r.conflictBranch)
        : (matches.find((n) => n !== "main") ?? matches[0]);
      if (branch) {
        r.conflictNextCommit = false;
        r.conflictBranch = null;
        const current = r.readFile(sha, path);
        sha = r.commitChanges(branch, "concurrent edit", {
          [path]: `${current?.content ?? "---\ntype: requirement\n---\n"}\n<!-- 다른 사람의 수정 -->\n`,
        });
      }
    }
    const file = r.readFile(sha, path);
    if (!file) return notFound();
    return json(res, 200, { type: "file", path, sha: file.sha, content: b64(file.content), encoding: "base64" });
  }

  if (rest === "/labels" && method === "POST") {
    if (!canPush) return forbidden();
    const body = await readJson();
    if (r.labels.has(body.name ?? "")) return json(res, 422, { message: "already_exists" });
    r.labels.add(body.name as string);
    return json(res, 201, { name: body.name, color: body.color });
  }
  if (rest.startsWith("/labels/") && method === "GET") {
    const name = refName(rest, "/labels/");
    return r.labels.has(name) ? json(res, 200, { name }) : notFound();
  }
  let m: RegExpExecArray | null;
  if ((m = /^\/issues\/(\d+)\/labels$/.exec(rest)) && method === "POST") {
    const item = itemOf(m[1]);
    if (!item) return notFound();
    const body = await readJson();
    for (const l of body.labels as string[]) if (!item.labels.includes(l)) item.labels.push(l);
    r.touch(item);
    return json(res, 200, item.labels.map((name) => ({ name })));
  }

  if (rest === "/pulls" && method === "POST") {
    if (!canPush) return forbidden();
    const body = await readJson();
    if (!r.branches.has(body.head ?? "") || !r.branches.has(body.base ?? "")) {
      return json(res, 422, { message: "Validation Failed" });
    }
    const item = r.newItem("pull", author, { title: body.title, body: body.body ?? "", head: body.head, base: body.base });
    return json(res, 201, r.pullJson(item));
  }
  if ((m = /^\/pulls\/(\d+)$/.exec(rest))) {
    const item = itemOf(m[1]);
    if (!item || item.kind !== "pull") return notFound();
    if (method === "GET") return json(res, 200, r.pullJson(item));
    if (method === "PATCH") {
      if (!canPush) return forbidden();
      const body = await readJson();
      if (typeof body.title === "string") item.title = body.title;
      if (typeof body.body === "string") item.body = body.body;
      if (body.state === "closed" || body.state === "open") item.state = body.state;
      r.touch(item);
      return json(res, 200, r.pullJson(item));
    }
  }
  if ((m = /^\/pulls\/(\d+)\/files$/.exec(rest)) && method === "GET") {
    const item = itemOf(m[1]);
    if (!item || item.kind !== "pull") return notFound();
    return json(res, 200, r.pullChanges(item).map((f) => ({ filename: f.path, status: f.status })));
  }
  if ((m = /^\/pulls\/(\d+)\/reviews$/.exec(rest))) {
    const item = itemOf(m[1]);
    if (!item || item.kind !== "pull") return notFound();
    if (method === "GET") return json(res, 200, item.reviews.map((v) => ({ user: { login: v.user }, body: v.body, state: v.state, submitted_at: v.submitted_at })));
    if (method === "POST") {
      const body = await readJson();
      const event = String(body.event ?? "COMMENT");
      if (event !== "COMMENT" && item.user === actor) {
        return json(res, 422, { message: "Can not approve your own pull request" });
      }
      const state = event === "APPROVE" ? "APPROVED" : event === "REQUEST_CHANGES" ? "CHANGES_REQUESTED" : "COMMENTED";
      item.reviews.push({ user: author, body: body.body ?? "", state, submitted_at: r.timestamp() });
      r.touch(item);
      return json(res, 200, { state });
    }
  }
  if ((m = /^\/pulls\/(\d+)\/merge$/.exec(rest)) && method === "PUT") {
    if (!canPush) return forbidden();
    const item = itemOf(m[1]);
    if (!item || item.kind !== "pull") return notFound();
    const body = await readJson();
    if (body.sha !== r.branches.get(item.head)) return json(res, 409, { message: "Head branch was modified" });
    if (item.state !== "open" || r.protectMerge || !r.mergeable(item)) {
      return json(res, 405, { message: r.protectMerge ? "Required review is missing" : "Pull Request is not mergeable" });
    }
    r.squashMerge(item);
    return json(res, 200, { merged: true, sha: r.branches.get(item.base) });
  }

  if (rest === "/issues" && method === "POST") {
    if (!canPush) return forbidden();
    const body = await readJson();
    const item = r.newItem("issue", author, { title: body.title, body: body.body ?? "", labels: body.labels ?? [] });
    return json(res, 201, r.issueJson(item));
  }
  if ((m = /^\/issues\/(\d+)$/.exec(rest))) {
    const item = itemOf(m[1]);
    if (!item) return notFound();
    if (method === "GET") return json(res, 200, r.issueJson(item));
    if (method === "PATCH") {
      if (!canPush) return forbidden();
      const body = await readJson();
      if (typeof body.title === "string") item.title = body.title;
      if (typeof body.body === "string") item.body = body.body;
      if (body.state === "closed" || body.state === "open") item.state = body.state;
      item.stateReason = body.state === "closed" ? (body.state_reason ?? "completed") : null;
      r.touch(item);
      return json(res, 200, r.issueJson(item));
    }
  }
  if ((m = /^\/issues\/(\d+)\/comments$/.exec(rest))) {
    const item = itemOf(m[1]);
    if (!item) return notFound();
    if (method === "GET") return json(res, 200, item.comments.map((c) => ({ user: { login: c.user }, body: c.body, created_at: c.created_at })));
    if (method === "POST") {
      const body = await readJson();
      item.comments.push({ user: author, body: body.body ?? "", created_at: r.timestamp() });
      r.touch(item);
      return json(res, 201, { body: body.body });
    }
  }
  if (/^\/branches\/.+\/protection$/.test(rest) && method === "GET") return notFound();

  return json(res, 404, { message: `Not Found: ${method} ${rest}` });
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
    write = createWriteState();
    app = createAppState();
    return json(res, 200, { expired });
  }
  if (method === "POST" && path === "/__mock/viewer") {
    const body = JSON.parse((await readBody(req)) || "{}") as { login?: string };
    const next = WRITE_LOGINS.find((l) => l === body.login);
    if (!next) return json(res, 400, { message: "unknown viewer" });
    write.viewer = next;
    return json(res, 200, { viewer: next });
  }
  if (method === "POST" && path === "/__mock/conflict-next-commit") {
    const body = JSON.parse((await readBody(req)) || "{}") as { branch?: string; repo?: string };
    const target = stateRepo(body.repo ?? WRITE_REPO);
    if (!target) return json(res, 400, { message: "unknown repo" });
    target.conflictNextCommit = true;
    target.conflictBranch = body.branch ?? null;
    return json(res, 200, { ok: true });
  }
  if (method === "POST" && path === "/__mock/protect-merge") {
    const body = JSON.parse((await readBody(req)) || "{}") as { repo?: string };
    const target = stateRepo(body.repo ?? "");
    if (!target) return json(res, 400, { message: "unknown repo" });
    target.protectMerge = true;
    return json(res, 200, { ok: true });
  }
  if (method === "POST" && path === "/__mock/protect-branch") {
    const body = JSON.parse((await readBody(req)) || "{}") as { repo?: string };
    const target = stateRepo(body.repo ?? "");
    if (!target) return json(res, 400, { message: "unknown repo" });
    target.protectDefault = true;
    return json(res, 200, { ok: true });
  }
  if (method === "POST" && path === "/__mock/set-field") {
    const body = JSON.parse((await readBody(req)) || "{}") as {
      repo?: string;
      path?: string;
      field?: string;
      value?: string | null;
    };
    const target = stateRepo(body.repo ?? "");
    const head = target?.branches.get(target.defaultBranch);
    const file = target && head && body.path ? target.readFile(head, body.path) : null;
    if (!target || !file || !body.path || !body.field || body.value === undefined) {
      return json(res, 400, { message: "invalid set-field" });
    }
    const lines = file.content.split("\n");
    const end = lines.indexOf("---", 1);
    const prefix = `${body.field}:`;
    const at = lines.slice(0, end).findIndex((l, i) => i > 0 && l.startsWith(prefix));
    const next = body.value === null ? [] : [`${prefix} ${body.value}`];
    if (at >= 0) lines.splice(at, 1, ...next);
    else lines.splice(end, 0, ...next);
    target.commitChanges(target.defaultBranch, `set ${body.field}`, { [body.path]: lines.join("\n") });
    return json(res, 200, { ok: true });
  }
  if (method === "POST" && path === "/__mock/seed-change-request") {
    const body = JSON.parse((await readBody(req)) || "{}") as {
      repo?: string;
      label?: string;
      author?: string;
      title?: string;
      files?: Record<string, string>;
    };
    const target = stateRepo(body.repo ?? "");
    if (!target || !body.label || !body.author || !body.title || !body.files) {
      return json(res, 400, { message: "invalid seed-change-request" });
    }
    const mainHead = target.branches.get("main");
    if (!mainHead) return json(res, 400, { message: "repository has no commits" });
    const branch = `pm/seed-${String(++target.seedCount).padStart(4, "0")}`;
    target.branches.set(branch, mainHead);
    target.commitChanges(branch, body.title, body.files);
    target.labels.add(body.label);
    const item = target.newItem("pull", body.author, { title: body.title, head: branch, base: "main", labels: [body.label] });
    return json(res, 200, { id: item.number });
  }
  if (method === "POST" && path === "/__mock/seed-tag") {
    const body = JSON.parse((await readBody(req)) || "{}") as { repo?: string; tag?: string };
    const target = stateRepo(body.repo ?? "");
    if (!target || !body.tag) return json(res, 400, { message: "invalid seed-tag" });
    target.tags.add(body.tag);
    return json(res, 200, { ok: true });
  }
  if (method === "GET" && path === "/__mock/state") return json(res, 200, {
    refreshCount: app.refreshCount,
    refreshAttempts: app.refreshAttempts,
    hasPublicKey: !!app.publicKey,
    lastInstallationTokenRequest: app.lastInstallationTokenRequest,
    commits: app.commits,
    repos: Object.fromEntries(
      [...write.repos.values()].map((r) => [
        r.full,
        { branches: [...r.branches.keys()], issues: [...r.items.values()].filter((i) => i.kind === "issue").map((i) => i.number) },
      ]),
    ),
    pulls: [...write.repos.values()].flatMap((r) =>
      [...r.items.values()].filter((i) => i.kind === "pull").map((i) => ({ repo: r.full, number: i.number, user: i.user })),
    ),
  });
  if (method === "GET" && path === "/__mock/repo-log") {
    const target = stateRepo(url.searchParams.get("repo") ?? "");
    if (!target) return json(res, 400, { message: "unknown repo" });
    return json(res, 200, target.mainLog());
  }
  if (method === "POST" && path === "/__mock/installation-token-fail") {
    app.installationTokenFail = true;
    return json(res, 200, { ok: true });
  }
  if (method === "POST" && path === "/__mock/token-lifetime") {
    const body = JSON.parse((await readBody(req)) || "{}") as { seconds?: number; count?: number };
    if (typeof body.seconds !== "number" || body.seconds <= 0) return json(res, 400, { message: "invalid seconds" });
    app.nextLifetime = { seconds: body.seconds, left: body.count ?? 1 };
    return json(res, 200, { ok: true });
  }
  if (method === "POST" && path === "/__mock/revoke-user-token") {
    app.revokeAccessTokens();
    return json(res, 200, { ok: true });
  }
  if (method === "POST" && path === "/__mock/refresh-fail") {
    const body = JSON.parse((await readBody(req)) || "{}") as { mode?: string };
    if (body.mode !== "auth" && body.mode !== "transient") return json(res, 400, { message: "invalid mode" });
    app.refreshFail = body.mode;
    return json(res, 200, { ok: true });
  }
  if (method === "POST" && path === "/__mock/installations") {
    const body = JSON.parse((await readBody(req)) || "{}") as {
      login?: string;
      items?: { account: string; kind: "org" | "user"; repos: "all" | string[] }[];
    };
    if (!Array.isArray(body.items)) return json(res, 400, { message: "invalid installations" });
    app.setInstallations(body.login ?? write.viewer, body.items);
    return json(res, 200, { ok: true });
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
    app.challenge = url.searchParams.get("code_challenge");
    target.searchParams.set("code", "mock-code");
    target.searchParams.set("state", state);
    res.writeHead(302, { Location: target.toString() });
    return res.end();
  }
  if (method === "POST" && path === "/login/oauth/access_token") {
    const body = JSON.parse((await readBody(req)) || "{}") as {
      code?: string;
      client_id?: string;
      code_verifier?: string;
      grant_type?: string;
      refresh_token?: string;
    };
    if (body.client_id === APP_CLIENT_ID) {
      if (body.grant_type === "refresh_token") {
        app.refreshAttempts++;
        if (app.refreshFail === "transient") return json(res, 502, { message: "Bad Gateway" });
        if (app.refreshFail === "auth") return json(res, 200, { error: "bad_refresh_token" });
        const tokens = app.refresh(body.refresh_token ?? "");
        if (!tokens) return json(res, 200, { error: "bad_refresh_token" });
        return json(res, 200, tokens);
      }
      const verifier = body.code_verifier ?? "";
      const ok = !!app.challenge && createHash("sha256").update(verifier).digest("base64url") === app.challenge;
      if (body.code !== "mock-code" || !ok) return json(res, 200, { error: "bad_verification_code" });
      app.challenge = null;
      return json(res, 200, app.issue(write.viewer));
    }
    if (body.code !== "mock-code") return json(res, 200, { error: "bad_verification_code" });
    return json(res, 200, { access_token: TOKEN, token_type: "bearer", scope: "repo,read:org,read:user" });
  }

  // App JWT로 인증하는 설치 API
  const installLookup = /^\/repos\/([^/]+)\/([^/]+)\/installation$/.exec(path);
  if (method === "GET" && installLookup) {
    if (!app.verifyAppJwt(req.headers.authorization)) return json(res, 401, { message: "Bad credentials" });
    const full = `${decodeURIComponent(installLookup[1])}/${decodeURIComponent(installLookup[2])}`;
    if (!existingFullName(full)) return json(res, 404, { message: "Not Found" });
    return json(res, 200, { id: installationIdOf(full.split("/")[0]), app_id: Number(APP_ID) });
  }
  const tokenIssue = /^\/app\/installations\/(\d+)\/access_tokens$/.exec(path);
  if (method === "POST" && tokenIssue) {
    if (!app.verifyAppJwt(req.headers.authorization)) return json(res, 401, { message: "Bad credentials" });
    const body = JSON.parse((await readBody(req)) || "{}") as InstallationTokenRequest;
    app.lastInstallationTokenRequest = body;
    if (app.installationTokenFail) {
      app.installationTokenFail = false;
      return json(res, 500, { message: "Server Error" });
    }
    const owner = installationOwners.get(Number(tokenIssue[1]));
    const name = body.repositories?.[0];
    if (!owner || !name) return json(res, 422, { message: "Validation Failed" });
    const token = app.issueInstallationToken(`${owner}/${name}`);
    return json(res, 201, { token, expires_at: new Date(Date.now() + 3_600_000).toISOString() });
  }

  // 이하는 인증이 필요한 API
  const bearer = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
  const serviceRepo = app.serviceRepoOf(bearer);
  const appToken = app.isAccessToken(bearer);
  const actor = app.loginOf(bearer) ?? (serviceRepo ? BOT_REST_LOGIN : write.viewer);
  if (expired || (bearer !== TOKEN && !appToken && !serviceRepo)) {
    return json(res, 401, { message: "Bad credentials" });
  }

  // 설치 토큰은 저장소 범위라 사용자 API와 저장소가 없는 GraphQL 질의에는 쓸 수 없다.
  if (serviceRepo && path.startsWith("/user")) return json(res, 403, { message: "Resource not accessible by integration" });
  if (method === "GET" && path === "/user/installations") {
    const items = app.installationsFor(actor);
    return json(res, 200, {
      total_count: items.length,
      installations: items.map((i) => ({
        id: i.id,
        html_url: `${MOCK_ORIGIN}/settings/installations/${i.id}`,
        repository_selection: i.repos === "all" ? "all" : "selected",
        account: { login: i.account, type: i.kind === "org" ? "Organization" : "User" },
      })),
    });
  }
  const instRepos = /^\/user\/installations\/(\d+)\/repositories$/.exec(path);
  if (method === "GET" && instRepos) {
    const inst = app.installationsFor(actor).find((i) => String(i.id) === instRepos[1]);
    if (!inst) return json(res, 404, { message: "Not Found" });
    const all = installedRepos(inst).map((n) => repoJson(n));
    const perPage = Number(url.searchParams.get("per_page") ?? "30");
    const page = Number(url.searchParams.get("page") ?? "1");
    const repositories = all.slice((page - 1) * perPage, page * perPage);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (page * perPage < all.length) {
      const next = new URL(url);
      next.searchParams.set("page", String(page + 1));
      headers.Link = `<${next.toString()}>; rel="next"`;
    }
    res.writeHead(200, headers);
    return res.end(JSON.stringify({ total_count: all.length, repositories }));
  }

  if (method === "GET" && path === "/user") {
    return json(res, 200, { id: viewerId(write.viewer), login: write.viewer, name: write.viewer, avatar_url: "" });
  }
  if (method === "GET" && path === "/user/repos") {
    const stateRepos = [...write.repos.values()].filter((r) => r.full !== APP_PROXY_REPO).map((r) => repoJson(r.full));
    return json(res, 200, [repoJson("acme/app"), repoJson("acme/empty"), repoJson("acme/large"), ...stateRepos]);
  }
  if (method === "GET" && path === "/user/memberships/orgs") {
    const orgs = ORGS[write.viewer] ?? [];
    return json(res, 200, orgs.map((o) => ({ organization: { login: o.org }, role: o.role, state: "active" })));
  }
  let created: RegExpExecArray | null = null;
  if (method === "POST" && (path === "/user/repos" || (created = /^\/orgs\/([^/]+)\/repos$/.exec(path)))) {
    const owner = created ? decodeURIComponent(created[1]) : write.viewer;
    if (created && (owner === "beta" || !ORGS[write.viewer]?.some((o) => o.org === owner))) {
      return json(res, 403, { message: "You are not allowed to create repositories" });
    }
    const body = JSON.parse((await readBody(req)) || "{}") as {
      name?: string;
      description?: string;
      private?: boolean;
      auto_init?: boolean;
    };
    const full = `${owner}/${body.name ?? ""}`;
    if (!body.name) return json(res, 422, { message: "Repository creation failed.", errors: [{ message: "name is missing" }] });
    if (existingFullName(full)) {
      return json(res, 422, {
        message: "Repository creation failed.",
        errors: [{ message: "name already exists on this account" }],
      });
    }
    const repo = new RepoState(full);
    repo.isPrivate = body.private ?? true;
    repo.description = body.description || null;
    repo.collaborators = [{ login: write.viewer, permissions: { admin: true, maintain: true, push: true, triage: true, pull: true } }];
    if (body.auto_init) repo.seedMain({ "README.md": `# ${body.name}\n` });
    write.repos.set(full.toLowerCase(), repo);
    return json(res, 201, repoJson(full));
  }

  if (method === "POST" && path === "/graphql") {
    const { query } = JSON.parse(await readBody(req)) as { query: string };
    const full = /repository\(owner:"([^"]+)", name:"([^"]+)"\)/.exec(query);
    if (serviceRepo && !full) return json(res, 403, { message: "Resource not accessible by integration" });
    if (appToken && full && !isInstalled(`${full[1]}/${full[2]}`, actor)) return json(res, 200, { data: { repository: null } });
    if (serviceRepo && full && `${full[1]}/${full[2]}`.toLowerCase() !== serviceRepo) return json(res, 200, { data: { repository: null } });
    const gqlRepo = full ? stateRepo(`${full[1]}/${full[2]}`) : undefined;
    if (gqlRepo) return json(res, 200, writeGraphql(gqlRepo, query));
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
  if (appToken && m && !isInstalled(`${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}`, actor)) {
    return json(res, 404, { message: "Not Found" });
  }
  if (serviceRepo && m && `${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}`.toLowerCase() !== serviceRepo) {
    return json(res, 404, { message: "Not Found" });
  }
  const target = m ? stateRepo(`${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}`) : undefined;
  if (m && target) return handleWriteRepo(target, req, res, url, method, m[3] ?? "", actor, !!serviceRepo);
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
