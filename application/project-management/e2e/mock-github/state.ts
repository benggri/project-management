import { createHash } from "node:crypto";
import {
  APP_PROXY_COLLABORATORS,
  buildAppProxyDocs,
  buildLifeDocs,
  buildWorkDocs,
  buildWriteDocs,
  LIFE_COLLABORATORS,
  WORK_COLLABORATORS,
  WRITE_COLLABORATORS,
  type WriteLogin,
} from "./fixtures.ts";

export const WRITE_REPO = "acme/write";
export const BLANK_REPO = "acme/blank";
export const WORK_REPO = "acme/work";
export const LIFE_REPO = "acme/life";
// App 모드 전용. OAuth 모드의 /user/repos에는 나타나지 않는다.
export const APP_PROXY_REPO = "acme/app-proxy";

export interface Collaborator {
  login: string;
  permissions: Record<string, boolean>;
}
const ORIGIN = process.env.MOCK_GITHUB_ORIGIN ?? `http://localhost:${process.env.MOCK_GITHUB_PORT ?? 4010}`;

const sha1 = (s: string | Buffer) => createHash("sha1").update(s).digest("hex");
export const blobSha = (content: string) => {
  const len = Buffer.byteLength(content, "utf8");
  return sha1(Buffer.concat([Buffer.from(`blob ${len}\0`), Buffer.from(content, "utf8")]));
};

type Tree = Map<string, string>; // path -> blob sha

interface Commit {
  sha: string;
  message: string;
  treeSha: string;
  parents: string[];
  date: string;
}

interface Review {
  user: string;
  body: string;
  state: "APPROVED" | "CHANGES_REQUESTED" | "COMMENTED";
  submitted_at: string;
}

interface Comment {
  user: string;
  body: string;
  created_at: string;
}

export interface Item {
  number: number;
  kind: "pull" | "issue";
  title: string;
  body: string;
  state: "open" | "closed";
  stateReason: string | null;
  user: string;
  labels: string[];
  comments: Comment[];
  createdAt: string;
  updatedAt: string;
  // pull 전용
  head: string;
  base: string;
  mergedAt: string | null;
  reviews: Review[];
  // 병합 시점의 변경 파일(실제 GitHub는 병합 후에도 PR 파일 목록을 유지한다)
  mergedChanges?: { path: string; status: "added" | "modified" | "removed" }[];
}

export class RepoState {
  blobs = new Map<string, string>();
  trees = new Map<string, Tree>();
  commits = new Map<string, Commit>();
  branches = new Map<string, string>();
  labels = new Set<string>();
  items = new Map<number, Item>();
  counter = 0;
  seq = 0;
  seedCount = 0;
  tags = new Set<string>();

  full: string;
  collaborators: Collaborator[] = [];
  isPrivate = true;
  description: string | null = null;
  protectMerge = false;
  defaultBranch = "main";
  protectDefault = false;
  conflictNextCommit = false;
  conflictBranch: string | null = null;

  constructor(full: string) {
    this.full = full;
  }

  private now() {
    // 같은 초에 만든 항목도 순서가 유지되도록 단조 증가시킨다.
    return new Date(Date.now() + this.seq++).toISOString();
  }

  putTree(tree: Tree): string {
    const entries = [...tree.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
    const sha = sha1("tree\n" + entries.map(([p, s]) => `${p}\0${s}`).join("\n"));
    this.trees.set(sha, new Map(tree));
    return sha;
  }

  putBlob(content: string): string {
    const sha = blobSha(content);
    this.blobs.set(sha, content);
    return sha;
  }

  putCommit(message: string, treeSha: string, parents: string[]): Commit {
    const date = this.now();
    const sha = sha1(`commit\n${treeSha}\n${parents.join(",")}\n${message}\n${date}\n${this.commits.size}`);
    const commit = { sha, message, treeSha, parents, date };
    this.commits.set(sha, commit);
    return commit;
  }

  seedMain(docs: Record<string, string>) {
    const tree: Tree = new Map();
    for (const [p, c] of Object.entries(docs)) tree.set(p, this.putBlob(c));
    const commit = this.putCommit("initial", this.putTree(tree), []);
    this.branches.set("main", commit.sha);
  }

  treeOf(commitSha: string): Tree | null {
    const c = this.commits.get(commitSha);
    return c ? (this.trees.get(c.treeSha) ?? null) : null;
  }

  // 브랜치 이름 또는 커밋 sha를 커밋 sha로 푼다.
  resolve(ref: string): string | null {
    return this.branches.get(ref) ?? (this.commits.has(ref) ? ref : null);
  }

  readFile(commitSha: string, path: string): { sha: string; content: string } | null {
    const sha = this.treeOf(commitSha)?.get(path);
    return sha ? { sha, content: this.blobs.get(sha) ?? "" } : null;
  }

  // 변경을 하나의 커밋으로 브랜치에 적용한다. content가 null이면 삭제.
  commitChanges(branch: string, message: string, changes: Record<string, string | null>): string {
    const head = this.branches.get(branch) as string;
    const tree = new Map(this.treeOf(head));
    for (const [p, c] of Object.entries(changes)) {
      if (c === null) tree.delete(p);
      else tree.set(p, this.putBlob(c));
    }
    const commit = this.putCommit(message, this.putTree(tree), [head]);
    this.branches.set(branch, commit.sha);
    return commit.sha;
  }

  // 초기 커밋 이후 기본 브랜치에 쌓인 커밋(오래된 순)과 각 커밋이 바꾼 파일.
  mainLog(): { message: string; files: string[] }[] {
    const log: { message: string; files: string[] }[] = [];
    let sha = this.branches.get(this.defaultBranch);
    while (sha) {
      const c = this.commits.get(sha);
      if (!c || c.parents.length === 0) break;
      const before = this.treeOf(c.parents[0]) ?? new Map();
      const after = this.treeOf(sha) ?? new Map();
      const files = [...new Set([...before.keys(), ...after.keys()])].filter((p) => before.get(p) !== after.get(p));
      log.unshift({ message: c.message, files: files.sort() });
      sha = c.parents[0];
    }
    return log;
  }

  private ancestors(sha: string): Set<string> {
    const seen = new Set<string>();
    const stack = [sha];
    while (stack.length) {
      const s = stack.pop() as string;
      if (seen.has(s)) continue;
      seen.add(s);
      stack.push(...(this.commits.get(s)?.parents ?? []));
    }
    return seen;
  }

  mergeBase(a: string, b: string): string {
    const known = this.ancestors(a);
    const queue = [b];
    while (queue.length) {
      const s = queue.shift() as string;
      if (known.has(s)) return s;
      queue.push(...(this.commits.get(s)?.parents ?? []));
    }
    return a;
  }

  // 병합 기준 대비 PR head가 바꾼 파일.
  pullChanges(item: Item): { path: string; status: "added" | "modified" | "removed" }[] {
    if (item.mergedChanges) return item.mergedChanges;
    const head = this.branches.get(item.head);
    const base = this.branches.get(item.base);
    if (!head || !base) return [];
    const mb = this.treeOf(this.mergeBase(base, head)) ?? new Map();
    const h = this.treeOf(head) ?? new Map();
    const out: { path: string; status: "added" | "modified" | "removed" }[] = [];
    for (const [p, s] of h) {
      if (!mb.has(p)) out.push({ path: p, status: "added" });
      else if (mb.get(p) !== s) out.push({ path: p, status: "modified" });
    }
    for (const p of mb.keys()) if (!h.has(p)) out.push({ path: p, status: "removed" });
    return out.sort((a, b) => (a.path < b.path ? -1 : 1));
  }

  // 기본 브랜치도 같은 파일을 서로 다르게 바꿨으면 충돌.
  mergeable(item: Item): boolean {
    const head = this.branches.get(item.head);
    const base = this.branches.get(item.base);
    if (!head || !base) return false;
    const mb = this.treeOf(this.mergeBase(base, head)) ?? new Map();
    const b = this.treeOf(base) ?? new Map();
    const h = this.treeOf(head) ?? new Map();
    for (const { path } of this.pullChanges(item)) {
      if (b.get(path) !== mb.get(path) && b.get(path) !== h.get(path)) return false;
    }
    return true;
  }

  squashMerge(item: Item): void {
    const changes = this.pullChanges(item);
    const base = this.branches.get(item.base) as string;
    const tree = new Map(this.treeOf(base));
    const h = this.treeOf(this.branches.get(item.head) as string) ?? new Map();
    for (const { path, status } of changes) {
      if (status === "removed") tree.delete(path);
      else tree.set(path, h.get(path) as string);
    }
    const commit = this.putCommit(`${item.title} (#${item.number})`, this.putTree(tree), [base]);
    this.branches.set(item.base, commit.sha);
    item.mergedChanges = changes;
    item.state = "closed";
    item.mergedAt = this.now();
    item.updatedAt = item.mergedAt;
  }

  newItem(kind: Item["kind"], user: string, input: Partial<Item>): Item {
    const at = this.now();
    const item: Item = {
      number: ++this.counter,
      kind,
      title: "",
      body: "",
      state: "open",
      stateReason: null,
      user,
      labels: [],
      comments: [],
      createdAt: at,
      updatedAt: at,
      head: "",
      base: "main",
      mergedAt: null,
      reviews: [],
      ...input,
    };
    this.items.set(item.number, item);
    return item;
  }

  touch(item: Item) {
    item.updatedAt = this.now();
  }

  timestamp() {
    return this.now();
  }

  pullJson(item: Item) {
    const mergeable = item.state === "open" ? this.mergeable(item) : null;
    return {
      number: item.number,
      html_url: `${ORIGIN}/${this.full}/pull/${item.number}`,
      title: item.title,
      body: item.body,
      state: item.state,
      merged_at: item.mergedAt,
      base: { ref: item.base, repo: { full_name: this.full } },
      head: { ref: item.head, sha: this.branches.get(item.head) ?? "", repo: { full_name: this.full } },
      user: { login: item.user },
      labels: item.labels.map((name) => ({ name })),
      mergeable,
      created_at: item.createdAt,
      updated_at: item.updatedAt,
    };
  }

  issueJson(item: Item) {
    return {
      number: item.number,
      html_url: `${ORIGIN}/${this.full}/issues/${item.number}`,
      title: item.title,
      body: item.body,
      state: item.state,
      state_reason: item.stateReason,
      user: { login: item.user },
      labels: item.labels.map((name) => ({ name })),
      created_at: item.createdAt,
      updated_at: item.updatedAt,
    };
  }
}

export interface MockWriteState {
  repos: Map<string, RepoState>; // 소문자 full name -> 상태
  viewer: WriteLogin;
}

export function createWriteState(): MockWriteState {
  const write = new RepoState(WRITE_REPO);
  write.seedMain(buildWriteDocs());
  write.collaborators = WRITE_COLLABORATORS.map((c) => ({ ...c }));
  const blank = new RepoState(BLANK_REPO);
  blank.seedMain({ "README.md": "# blank\n" });
  blank.collaborators = WRITE_COLLABORATORS.map((c) => ({ ...c }));
  const work = new RepoState(WORK_REPO);
  work.seedMain(buildWorkDocs());
  work.collaborators = WORK_COLLABORATORS.map((c) => ({ ...c }));
  // 문서 fixture의 x-pm-issue(issues/1·2)와 번호를 맞춘다.
  const nfrIssue = work.newItem("issue", "carol", { title: "NFR-001 응답 시간" });
  nfrIssue.comments.push({ user: "carol", body: "응답 시간 기준을 확인 부탁드립니다", created_at: work.timestamp() });
  work.newItem("issue", "carol", { title: "FR-002 네이버 로그인" });
  const life = new RepoState(LIFE_REPO);
  life.seedMain(buildLifeDocs());
  life.collaborators = LIFE_COLLABORATORS.map((c) => ({ ...c }));
  // REQ-001의 x-pm-issue(issues/1)와 번호를 맞춘다.
  life.newItem("issue", "erin", { title: "REQ-001 로그인 요구" });
  const appProxy = new RepoState(APP_PROXY_REPO);
  appProxy.seedMain(buildAppProxyDocs());
  appProxy.collaborators = APP_PROXY_COLLABORATORS.map((c) => ({ ...c }));
  return {
    repos: new Map([
      [WRITE_REPO, write],
      [BLANK_REPO, blank],
      [WORK_REPO, work],
      [LIFE_REPO, life],
      [APP_PROXY_REPO, appProxy],
    ]),
    viewer: "alice",
  };
}

export const permissionsOf = (repo: RepoState, login: string) =>
  repo.collaborators.find((c) => c.login === login)?.permissions ?? {
    admin: false,
    maintain: false,
    push: false,
    triage: false,
    pull: true,
  };
