import { createHash } from "node:crypto";
import {
  VcsConflictError,
  VcsForbiddenError,
  VcsProtectedError,
  type ChangeRequest,
  type Conversation,
  type CreatableOwner,
  type Permission,
  type RepoSummary,
  type ServiceInstallation,
  type ReviewEntry,
  type VcsClient,
} from "@/lib/vcs";
import { loadRepoState } from "@/lib/write/context";

export interface FakeIssue extends Conversation {
  title: string;
  body: string;
  labels: string[];
  comments: string[];
  closeReason?: "completed" | "not-planned";
}
export interface FakePr {
  id: string;
  url: string;
  title: string;
  body: string;
  state: "open" | "merged" | "closed";
  baseBranch: string;
  headBranch: string;
  author: string;
  labels: string[];
  fromFork?: boolean;
  byService?: boolean;
  createdAt?: string;
  filesTruncated?: boolean;
  reviews: ReviewEntry[];
}
interface Branch {
  head: string;
  files: Map<string, string>;
  // 브랜치를 만든 시점의 파일(병합 기준)
  origin: Map<string, string>;
}

export interface FakeOptions {
  viewer?: string;
  permission?: Permission;
  files?: Record<string, string>;
  // 기본 브랜치 직접 커밋 거부
  protectCommits?: boolean;
  // 병합에 작성자가 아닌 사람의 승인 리뷰가 필요
  requireApproval?: boolean;
  owners?: CreatableOwner[];
  // null이면 OAuth 모드(설치 개념 없음)
  installations?: ServiceInstallation[] | null;
  // 새 저장소가 App에 보이지 않는다(getRepository → null)
  hideCreatedRepos?: boolean;
  // 새로 만든 저장소의 getBranchHead가 null을 이 횟수만큼 준 뒤 sha를 준다
  headAppearsAfter?: number;
}

export interface CreatedRepo {
  summary: RepoSummary;
  files: Map<string, string>;
  head: string;
  nullsLeft: number;
}

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");

export function membersFile(entries: Record<string, string[]>): string {
  const lines = Object.entries(entries).flatMap(([login, roles]) => [`  - login: ${login}`, `    roles: [${roles.join(", ")}]`]);
  return `---\ntype: members\nx-pm-members:\n${lines.join("\n")}\n---\n`;
}

export function createFakeVcs(opts: FakeOptions = {}) {
  const viewer = opts.viewer ?? "kim";
  const ref = { owner: "o", name: "r" };
  const base = "main";
  let counter = 0;
  let number = 0;
  const snapshots = new Map<string, Map<string, string>>();
  const branches = new Map<string, Branch>();
  const prs = new Map<string, FakePr>();
  const issues = new Map<string, FakeIssue>();
  const calls: { method: string; args: unknown[] }[] = [];
  const failures = new Map<string, Error[]>();
  const createdRepos: CreatedRepo[] = [];
  const createdOf = (r: { owner: string; name: string }) =>
    createdRepos.find((c) => c.summary.owner === r.owner && c.summary.name === r.name);

  const commit = (files: Map<string, string>) => {
    const sha = `c${++counter}`;
    snapshots.set(sha, new Map(files));
    return sha;
  };
  const initial = new Map(Object.entries(opts.files ?? {}));
  branches.set(base, { head: commit(initial), files: initial, origin: new Map(initial) });

  const branch = (name: string) => {
    const b = branches.get(name);
    if (!b) throw new Error(`no branch ${name}`);
    return b;
  };
  const changedPaths = (pr: FakePr): string[] => {
    const head = branches.get(pr.headBranch)?.files ?? new Map<string, string>();
    const origin = branches.get(pr.headBranch)?.origin ?? new Map<string, string>();
    return [...new Set([...head.keys(), ...origin.keys()])].filter((p) => head.get(p) !== origin.get(p)).sort();
  };
  const toCr = (pr: FakePr): ChangeRequest => ({
    id: pr.id,
    url: pr.url,
    title: pr.title,
    body: pr.body,
    state: pr.state,
    baseBranch: pr.baseBranch,
    headBranch: pr.headBranch,
    headSha: branches.get(pr.headBranch)?.head ?? "",
    author: pr.author,
    labels: pr.labels,
    changedPaths: changedPaths(pr),
    addedPaths: changedPaths(pr).filter((p) => !branches.get(pr.headBranch)?.origin.has(p)),
    fromFork: pr.fromFork ?? false,
    byService: pr.byService ?? false,
    mergeable: true,
    createdAt: pr.createdAt ?? `2026-12-17T00:00:${String(Number(pr.id) % 60).padStart(2, "0")}Z`,
    updatedAt: "2026-12-17T00:00:00Z",
  });
  const mustPr = (id: string) => {
    const pr = prs.get(id);
    if (!pr) throw new Error(`no pr ${id}`);
    return pr;
  };
  const mustIssue = (id: string) => {
    const i = issues.get(id);
    if (!i) throw new Error(`no issue ${id}`);
    return i;
  };
  const docsOf = (b: Branch, paths?: string[]) =>
    [...b.files]
      .filter(([p]) => p.startsWith("docs/") && p.endsWith(".md") && (!paths || paths.includes(p)))
      .map(([path, content]) => ({ path, content }));

  const impl: VcsClient = {
    getViewer: async () => ({ login: viewer, name: null, avatarUrl: "", commitEmail: `${viewer}@example.test` }),
    listCreatableOwners: async () => opts.owners ?? [{ login: viewer, kind: "user", admin: true }],
    createRepository: async (input) => {
      const summary: RepoSummary = {
        owner: input.owner.login,
        name: input.name,
        fullName: `${input.owner.login}/${input.name}`,
        private: input.private,
        defaultBranch: base,
        permission: "admin",
      };
      if (createdOf(summary) || (summary.owner === ref.owner && summary.name === ref.name)) {
        throw new VcsConflictError("repository exists");
      }
      const files = new Map([["README.md", `# ${input.name}\n`]]);
      createdRepos.push({ summary, files, head: commit(files), nullsLeft: opts.headAppearsAfter ?? 0 });
      return summary;
    },
    listRepositories: async () => [],
    listInstallations: async () => opts.installations ?? null,
    getRepository: async (r) => {
      const created = createdOf(r);
      if (created) return opts.hideCreatedRepos ? null : created.summary;
      return {
        ...ref,
        fullName: "o/r",
        private: false,
        defaultBranch: base,
        permission: opts.permission ?? "admin",
      };
    },
    listMembers: async () => [],
    readDocs: async (_r, name) => {
      const b = branch(name);
      return {
        commitSha: b.head,
        docs: docsOf(b),
        truncated: false,
        changeRequests: [...prs.values()]
          .filter((pr) => pr.state === "open" && pr.baseBranch === name)
          .map((pr) => ({
            changeRequest: toCr(pr),
            docs: docsOf(branch(pr.headBranch), changedPaths(pr)),
            filesTruncated: pr.filesTruncated ?? false,
          })),
      };
    },
    tagExists: async () => false,
    listCommitDates: async () => ({ dates: [], truncated: false }),
    getBranchHead: async (r, name) => {
      const created = createdOf(r);
      if (created) {
        if (name !== base) return null;
        if (created.nullsLeft > 0) {
          created.nullsLeft -= 1;
          return null;
        }
        return created.head;
      }
      return branches.get(name)?.head ?? null;
    },
    readFile: async (r, name, path) => {
      const created = createdOf(r);
      if (created) {
        const text = name === base ? created.files.get(path) : undefined;
        return text === undefined ? null : { content: text, blobSha: sha1(text) };
      }
      const content = branches.get(name)?.files.get(path);
      return content === undefined ? null : { content, blobSha: sha1(content) };
    },
    createBranch: async (_r, name, fromSha) => {
      if (branches.has(name)) throw new VcsConflictError("branch exists");
      const snap = snapshots.get(fromSha);
      if (!snap) throw new Error(`unknown sha ${fromSha}`);
      branches.set(name, { head: fromSha, files: new Map(snap), origin: new Map(snap) });
    },
    deleteBranch: async (_r, name) => {
      if (name === base) throw new Error("cannot delete the default branch");
      branches.delete(name);
    },
    commitFiles: async (r, name, input) => {
      const created = createdOf(r);
      if (created) {
        if (name !== base || created.nullsLeft > 0) throw new Error(`no branch ${name}`);
        if (input.expectedHeadSha && input.expectedHeadSha !== created.head) throw new VcsConflictError("head moved");
        const next = new Map(created.files);
        for (const f of input.files) {
          const cur = created.files.get(f.path);
          if (f.baseBlobSha === null ? cur !== undefined : cur === undefined || sha1(cur) !== f.baseBlobSha) {
            throw new VcsConflictError(`blob mismatch ${f.path}`);
          }
          if (f.content === null) next.delete(f.path);
          else next.set(f.path, f.content);
        }
        created.files = next;
        created.head = commit(next);
        return { commitSha: created.head };
      }
      if (opts.protectCommits && name === base) throw new VcsProtectedError("protected");
      const b = branch(name);
      if (input.expectedHeadSha && input.expectedHeadSha !== b.head) throw new VcsConflictError("head moved");
      const next = new Map(b.files);
      for (const f of input.files) {
        const cur = b.files.get(f.path);
        if (f.baseBlobSha === null ? cur !== undefined : cur === undefined || sha1(cur) !== f.baseBlobSha) {
          throw new VcsConflictError(`blob mismatch ${f.path}`);
        }
        if (f.content === null) next.delete(f.path);
        else next.set(f.path, f.content);
      }
      b.files = next;
      b.head = commit(next);
      return { commitSha: b.head };
    },
    ensureLabels: async () => {},
    createChangeRequest: async (_r, input) => {
      const id = String(++number);
      const pr: FakePr = {
        id,
        url: `https://github.com/o/r/pull/${id}`,
        title: input.title,
        body: input.body,
        state: "open",
        baseBranch: input.base,
        headBranch: input.head,
        author: viewer,
        labels: input.labels,
        reviews: [],
      };
      prs.set(id, pr);
      return toCr(pr);
    },
    getChangeRequest: async (_r, id) => {
      const pr = prs.get(id);
      return pr ? toCr(pr) : null;
    },
    updateChangeRequest: async (_r, id, input) => {
      const pr = mustPr(id);
      if (input.title !== undefined) pr.title = input.title;
      if (input.body !== undefined) pr.body = input.body;
      if (input.state) pr.state = input.state;
    },
    listReviews: async (_r, id) => mustPr(id).reviews,
    reviewChangeRequest: async (_r, id, input) => {
      const pr = mustPr(id);
      if (input.verdict !== "comment" && pr.author === viewer) throw new VcsForbiddenError("self review");
      pr.reviews.push({ author: viewer, body: input.body, at: "2026-12-17T00:00:00Z", verdict: input.verdict });
    },
    mergeChangeRequest: async (_r, id, input) => {
      const pr = mustPr(id);
      const head = branch(pr.headBranch);
      if (pr.state !== "open") throw new Error("not open");
      if (input.expectedHeadSha !== head.head) throw new VcsConflictError("head moved");
      if (opts.requireApproval && !pr.reviews.some((r) => r.verdict === "approve" && r.author !== pr.author)) {
        throw new VcsProtectedError("review required");
      }
      const main = branch(pr.baseBranch);
      const next = new Map(main.files);
      for (const p of changedPaths(pr)) {
        const c = head.files.get(p);
        if (c === undefined) next.delete(p);
        else next.set(p, c);
      }
      main.files = next;
      main.head = commit(next);
      pr.state = "merged";
    },
    createConversation: async (_r, input) => {
      const id = String(++number);
      const issue: FakeIssue = {
        id,
        url: `https://github.com/o/r/issues/${id}`,
        state: "open",
        title: input.title,
        body: input.body,
        labels: input.labels,
        comments: [],
      };
      issues.set(id, issue);
      return issue;
    },
    updateConversation: async (_r, id, input) => {
      const i = mustIssue(id);
      if (input.title !== undefined) i.title = input.title;
      if (input.body !== undefined) i.body = input.body;
      if (input.state) i.state = input.state;
      if (input.closeReason) i.closeReason = input.closeReason;
    },
    commentConversation: async (_r, id, body) => {
      mustIssue(id).comments.push(body);
    },
    listConversationComments: async (_r, id) =>
      (issues.get(id)?.comments ?? []).map((body) => ({ author: viewer, body, at: "2026-12-17T00:00:00Z" })),
    getBranchProtection: async () => "unknown",
  };

  const client = {} as VcsClient;
  for (const key of Object.keys(impl) as (keyof VcsClient)[]) {
    const fn = impl[key] as (...a: unknown[]) => Promise<unknown>;
    (client as unknown as Record<string, unknown>)[key] = async (...args: unknown[]) => {
      calls.push({ method: key, args });
      const err = failures.get(key)?.shift();
      if (err) throw err;
      return fn(...args);
    };
  }

  return {
    client,
    ref,
    viewer,
    calls,
    createdRepos,
    prs,
    issues,
    branches,
    callsOf: (method: string) => calls.filter((c) => c.method === method),
    failNext: (method: keyof VcsClient, error: Error) => {
      failures.set(method, [...(failures.get(method) ?? []), error]);
    },
    file: (branchName: string, path: string) => branches.get(branchName)?.files.get(path),
    state: () => loadRepoState(client, ref.owner, ref.name, "ko"),
  };
}

export type FakeVcs = ReturnType<typeof createFakeVcs>;
