import { msg, type MessageKey, type Msg } from "@/i18n/types";
import { docHref, type DocRef } from "@/lib/pm/detail";
import { buildGraph, LINK_FIELDS, resolvedLinks } from "@/lib/pm/graph";
import { bundleLink, nextDocId } from "@/lib/pm/ids";
import {
  LIFECYCLE_MESSAGES,
  KIND_OF_TYPE,
  LIFECYCLE_TYPES,
  REVIEWED_TYPES,
  candidateTargets,
  isRetired,
  pendingLifecycleOf,
  replacementContent,
  replacementPath,
  restoreContent,
  retireContent,
  supersedeTargetProblem,
  supersededByPath,
} from "@/lib/pm/lifecycle";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { lifecycleDecision, type Decision } from "@/lib/pm/permissions";
import { VcsChangeRequestPartialError, type FileChange, type VcsClient } from "@/lib/vcs";
import {
  branchName,
  contentT,
  discardBranch,
  openChangeRequestDocs,
  permissionContext,
  reviewPath,
  validateTitleBody,
  type RepoState,
} from "./context";
import { CHANGED_FIRST_MESSAGE } from "./doc-edit";
import { commitOrPropose, lockReason, readForWrite, viaSuffix, withNumberRetry, type WriteBase } from "./direct";
import {
  INVALID_REQUEST_MESSAGE,
  NOT_ON_DIRECT_BRANCH_MESSAGE,
  PARTIAL_MESSAGE,
  forbidden,
  invalid,
  toWriteError,
  type WriteResult,
} from "./result";

const METHODS = ["new", "existing", "retire", "restore"] as const;
export type LifecycleMethod = (typeof METHODS)[number];
export interface LifecycleInput {
  path: string;
  baseBlobSha: string;
  method: LifecycleMethod;
  title?: string;
  body?: string;
  target?: string;
  reason?: string;
}

export interface LifecycleFormData {
  path: string;
  id: string;
  type: string;
  title: string;
  body: string;
  baseBlobSha: string | null;
  reviewed: boolean;
  retired: boolean;
  supersededBy: DocRef | null;
  decision: Decision;
  lock: Msg | null;
  candidates: { path: string; id: string; title: string }[];
  referencing: DocRef[];
}

const NOT_FOUND = msg("write.docNotFound");

const idOf = (d: ParsedDoc) => d.id ?? d.path;
const refOf = (d: ParsedDoc): DocRef => ({ path: d.path, id: d.id, title: d.title ?? d.id ?? d.path, type: d.type });
const changedFirst = (): WriteResult => ({ ok: false, code: "conflict", message: CHANGED_FIRST_MESSAGE, links: [] });
// 저장소 쪽 충돌(VcsConflictError)도 같은 문구로 보여준다.
const unify = (r: WriteResult): WriteResult => (!r.ok && r.code === "conflict" ? changedFirst() : r);

const findDoc = (state: RepoState, path: string): ParsedDoc | null => {
  const doc = state.docs.find((d) => d.path === path);
  return doc && !doc.review?.isNew && LIFECYCLE_TYPES.includes(doc.type) ? doc : null;
};

const pendingOf = (state: RepoState) => pendingLifecycleOf(openChangeRequestDocs(state));

export async function loadLifecycleForm(
  vcs: VcsClient,
  state: RepoState,
  path: string,
): Promise<LifecycleFormData | null> {
  const doc = findDoc(state, path);
  if (!doc) return null;
  const base = await readForWrite(vcs, state, path);
  const parsed = base ? parseDocument({ path, content: base.content }) : null;
  // 직접 쓰는 유형은 pm:direct 브랜치 값이 기준이므로 서버가 거부할 방법을 폼에서 내밀지 않는다.
  const current = parsed ?? doc;
  const retired = isRetired(current);
  const pending = pendingOf(state);
  const g = buildGraph(state.docs);
  const referencing = g.docs
    .filter((d) => d.type !== "release" && !d.review?.isNew && g.isCurrent(d.path) && d.path !== path)
    .filter((d) => (LINK_FIELDS[d.type] ?? []).some((f) => resolvedLinks(g, d, f).includes(path)))
    .map(refOf);
  const next = supersededByPath(current);
  const target = next === null ? undefined : g.byPath.get(next);
  return {
    path,
    id: idOf(doc),
    type: doc.type,
    title: (typeof parsed?.fields.title === "string" ? parsed.fields.title : null) ?? doc.title ?? "",
    body: parsed?.body ?? doc.body,
    baseBlobSha: base?.baseBlobSha ?? null,
    reviewed: REVIEWED_TYPES.includes(doc.type),
    retired,
    supersededBy: retired && target ? refOf(target) : null,
    decision: lifecycleDecision(permissionContext(state), doc.type),
    lock: lockReason(state, path),
    candidates: candidateTargets(state.docs, doc, pending.supersedes)
      .filter((d) => !pending.retired.has(d.path))
      .map((d) => ({ path: d.path, id: idOf(d), title: d.title ?? idOf(d) })),
    referencing,
  };
}

export async function changeLifecycle(vcs: VcsClient, state: RepoState, input: LifecycleInput): Promise<WriteResult> {
  if (!METHODS.includes(input.method)) return invalid(INVALID_REQUEST_MESSAGE);
  const doc = findDoc(state, input.path);
  if (!doc) return invalid(NOT_FOUND);
  const perm = lifecycleDecision(permissionContext(state), doc.type);
  if (!perm.allowed) return forbidden(perm.reason);
  const locked = lockReason(state, input.path);
  if (locked) return invalid(locked);

  const reviewed = REVIEWED_TYPES.includes(doc.type);
  // 검토 유형은 pm:direct를 타지 않으므로 기준은 항상 기본 브랜치 값이다.
  const readBase = async (path: string): Promise<WriteBase | null> => {
    if (!reviewed) return readForWrite(vcs, state, path);
    const file = await vcs.readFile(state.ref, state.repo.defaultBranch, path);
    return file ? { content: file.content, baseBlobSha: file.blobSha } : null;
  };
  const base = await readBase(input.path);
  if (!base) return invalid(NOT_FOUND);
  if (base.baseBlobSha === null) return invalid(NOT_ON_DIRECT_BRANCH_MESSAGE);
  if (base.baseBlobSha !== input.baseBlobSha) return changedFirst();

  const current = parseDocument({ path: input.path, content: base.content });
  if (!current) return invalid(NOT_FOUND);
  const replacementTitle = (input.title ?? "").trim();
  const bad = await methodProblem(state, doc, input, current, replacementTitle, readBase);
  if (bad) return invalid(bad);

  try {
    if (reviewed) return await reviewedChange(vcs, state, input, doc, base, replacementTitle);
    if (input.method === "new") return await replaceWithNew(vcs, state, input, doc, base.content, replacementTitle);
    return await directChange(vcs, state, input, doc, base);
  } catch (e) {
    return toWriteError(e);
  }
}

async function methodProblem(
  state: RepoState,
  doc: ParsedDoc,
  input: LifecycleInput,
  current: ParsedDoc,
  replacementTitle: string,
  readBase: (path: string) => Promise<WriteBase | null>,
): Promise<Msg | null> {
  const retired = isRetired(current);
  if (input.method === "restore" && !retired) return LIFECYCLE_MESSAGES.notRetired;
  if (input.method !== "restore" && retired) return LIFECYCLE_MESSAGES.alreadyRetired;
  if (input.method === "existing") return existingTargetProblem(state, doc, input, readBase);
  if (input.method === "new") return validateTitleBody(replacementTitle, input.body ?? "");
  return null;
}

async function existingTargetProblem(
  state: RepoState,
  doc: ParsedDoc,
  input: LifecycleInput,
  readBase: (path: string) => Promise<WriteBase | null>,
): Promise<Msg | null> {
  const pending = pendingOf(state);
  const problem =
    supersedeTargetProblem(state.docs, doc, input.target ?? "", pending.supersedes) ??
    (pending.retired.has(input.target!) ? LIFECYCLE_MESSAGES.badTarget : null);
  if (problem) return problem;
  // 기본 브랜치 스냅샷이 아니라 쓸 브랜치 기준으로 대상이 아직 현재 문서인지 확인한다.
  const targetBase = await readBase(input.target!);
  const targetNow = targetBase ? parseDocument({ path: input.target!, content: targetBase.content }) : null;
  return !targetNow || isRetired(targetNow) ? LIFECYCLE_MESSAGES.badTarget : null;
}

async function directChange(
  vcs: VcsClient,
  state: RepoState,
  input: LifecycleInput,
  doc: ParsedDoc,
  base: WriteBase,
): Promise<WriteResult> {
  const old = idOf(doc);
  const t = contentT(state);
  const oldFile = (content: string): FileChange => ({ path: input.path, content, baseBlobSha: base.baseBlobSha });
  if (input.method === "existing") {
    const to = state.docs.find((d) => d.path === input.target)!;
    const message = t.t("content.supersedeCommit", { old, new: idOf(to) });
    const r = await commitOrPropose(vcs, state, {
      title: message,
      message,
      files: [oldFile(retireContent(base.content, bundleLink(to.path)))],
    });
    if (!r.ok) return unify(r);
    return { ...r, message: msg("write.lifecycle.superseded", { old, to: idOf(to), via: viaSuffix(r) }) };
  }
  const retiring = input.method === "retire";
  const title = t.t(retiring ? "content.retireCommit" : "content.restoreCommit", { old });
  const reason = retiring ? (input.reason ?? "").trim() : "";
  const content = retiring ? retireContent(base.content, null) : restoreContent(base.content);
  const r = await commitOrPropose(vcs, state, {
    title,
    message: reason ? `${title}\n\n${reason}` : title,
    files: [oldFile(content)],
  });
  const done = retiring ? "write.lifecycle.retired" : "write.lifecycle.restored";
  return r.ok ? { ...r, message: msg(done, { old, via: viaSuffix(r) }) } : unify(r);
}

async function replaceWithNew(
  vcs: VcsClient,
  state: RepoState,
  input: LifecycleInput,
  doc: ParsedDoc,
  oldContent: string,
  title: string,
): Promise<WriteResult> {
  const old = idOf(doc);
  const kind = KIND_OF_TYPE[doc.type];
  return withNumberRetry(async (extraUsed) => {
    const id = nextDocId(kind, [...state.allDocPaths, ...extraUsed]);
    const path = replacementPath(input.path, doc.type, id, title);
    const message = contentT(state).t("content.supersedeCommit", { old, new: id });
    const r = await commitOrPropose(vcs, state, {
      title: message,
      message: `${message}\n\n${path}`,
      files: [
        {
          path,
          content: replacementContent(oldContent, {
            type: doc.type,
            title,
            body: input.body ?? "",
            author: state.viewer.login,
          }),
          baseBlobSha: null,
        },
        { path: input.path, content: retireContent(oldContent, bundleLink(path)), baseBlobSha: input.baseBlobSha },
      ],
    });
    if (!r.ok) return { result: r, paths: [path] };
    return {
      paths: [path],
      result: {
        ok: true as const,
        message: msg("write.lifecycle.superseded", { old, to: id, via: viaSuffix(r) }),
        links: [
          { label: id, url: docHref(state.ref.owner, state.ref.name, path) },
          { label: old, url: docHref(state.ref.owner, state.ref.name, input.path) },
          ...r.links,
        ],
      },
    };
  });
}

const VERB: Record<LifecycleMethod, MessageKey> = {
  new: "write.lifecycle.verb.replace",
  existing: "write.lifecycle.verb.replace",
  retire: "write.lifecycle.verb.retire",
  restore: "write.lifecycle.verb.restore",
};

async function reviewedChange(
  vcs: VcsClient,
  state: RepoState,
  input: LifecycleInput,
  doc: ParsedDoc,
  base: { content: string; baseBlobSha: string | null },
  title: string,
): Promise<WriteResult> {
  const { ref, repo } = state;
  const old = idOf(doc);
  const label = doc.type === "requirement" ? "pm:request" : "pm:requirement";
  const issue = doc.fields["x-pm-issue"];
  const refs = typeof issue === "string" && issue.trim() ? `Refs ${issue.replace(/\s+/g, " ").trim()}` : "";
  const to = input.method === "existing" ? state.docs.find((d) => d.path === input.target) : undefined;
  const reason = input.method === "retire" ? (input.reason ?? "").trim() : "";

  type Plan = { files: FileChange[]; prTitle: string; message: string; body: string };
  // 번호를 새로 매기는 "new"만 충돌 시 다시 시도한다.
  const open = (plan: (id: string | null) => Plan) => {
    const attempt = async (extraUsed: string[]) => {
      const kind = KIND_OF_TYPE[doc.type];
      const newId = input.method === "new" ? nextDocId(kind, [...state.allDocPaths, ...extraUsed]) : null;
      const p = plan(newId);
      const paths = p.files.filter((f) => f.baseBlobSha === null).map((f) => f.path);
      const head = await vcs.getBranchHead(ref, repo.defaultBranch);
      if (!head) return { result: invalid(msg("write.noDefaultBranch")), paths };
      const branch = branchName(newId ?? old);
      let created = false;
      try {
        await vcs.ensureLabels(ref, [label]);
        await vcs.createBranch(ref, branch, head);
        created = true;
        await vcs.commitFiles(ref, branch, { message: p.message, files: p.files });
        const pr = await vcs.createChangeRequest(ref, {
          head: branch,
          base: repo.defaultBranch,
          title: p.prTitle,
          body: p.body,
          labels: [label],
        });
        const message = msg("write.lifecycle.requested", { old, verb: msg(VERB[input.method]) });
        const result: WriteResult = {
          ok: true,
          message,
          links: [{ label: "PR", url: pr.url }],
          redirectTo: reviewPath(ref, pr.id),
        };
        return { result, paths };
      } catch (e) {
        if (e instanceof VcsChangeRequestPartialError) {
          console.error("changeLifecycle partial failure", e);
          const result: WriteResult = {
            ok: false,
            code: "partial",
            message: PARTIAL_MESSAGE(msg("write.lifecycle.requestOf", { verb: msg(VERB[input.method]) })),
            links: [{ label: "PR", url: e.changeRequest.url }],
          };
          return { result, paths };
        }
        if (created) await discardBranch(vcs, ref, branch, repo.defaultBranch);
        const result = toWriteError(e);
        return { result: unify(result), paths };
      }
    };
    return input.method === "new" ? withNumberRetry(attempt) : attempt([]).then((t) => t.result);
  };
  const oldFile = (content: string): FileChange => ({ path: input.path, content, baseBlobSha: input.baseBlobSha });
  const t = contentT(state);
  const bodyOf = (...lines: string[]) => lines.filter(Boolean).join("\n\n");

  if (input.method === "new") {
    return open((id) => {
      const newId = id!;
      const path = replacementPath(input.path, doc.type, newId, title);
      const message = t.t("content.supersedeCommit", { old, new: newId });
      return {
        message: `${message}\n\n${path}`,
        prTitle: t.t("content.supersedeNewPr", { id: newId, title, old }),
        body: bodyOf(`Supersedes ${old}`, refs),
        files: [
          {
            path,
            content: replacementContent(base.content, {
              type: doc.type,
              title,
              body: input.body ?? "",
              author: state.viewer.login,
            }),
            baseBlobSha: null,
          },
          oldFile(retireContent(base.content, bundleLink(path))),
        ],
      };
    });
  }
  if (input.method === "existing") {
    const target = to!;
    const message = t.t("content.supersedeCommit", { old, new: idOf(target) });
    return open(() => ({
      message,
      prTitle: t.t("content.supersedeExistingPr", { old, target: idOf(target) }),
      body: bodyOf(`Supersedes ${old}`, refs),
      files: [oldFile(retireContent(base.content, bundleLink(target.path)))],
    }));
  }
  const retire = input.method === "retire";
  const message = t.t(retire ? "content.retireCommit" : "content.restoreCommit", { old });
  return open(() => ({
    message: reason ? `${message}\n\n${reason}` : message,
    prTitle: t.t(retire ? "content.retirePr" : "content.restorePr", { old }),
    body: refs,
    files: [oldFile(retire ? retireContent(base.content, null) : restoreContent(base.content))],
  }));
}
