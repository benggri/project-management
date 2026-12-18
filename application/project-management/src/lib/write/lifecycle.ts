import { docHref, type DocRef } from "@/lib/pm/detail";
import { buildGraph, LINK_FIELDS, resolvedLinks } from "@/lib/pm/graph";
import { bundleLink, nextDocId, type IdKind } from "@/lib/pm/ids";
import {
  LIFECYCLE_MESSAGES,
  LIFECYCLE_TYPES,
  REVIEWED_TYPES,
  candidateTargets,
  isRetired,
  pendingSupersedes,
  replacementContent,
  replacementPath,
  restoreContent,
  retireContent,
  supersedeTargetProblem,
  supersededByPath,
} from "@/lib/pm/lifecycle";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { lifecycleDecision, type Decision } from "@/lib/pm/permissions";
import type { FileChange, VcsClient } from "@/lib/vcs";
import { permissionContext, validateTitleBody, type RepoState } from "./context";
import { CHANGED_FIRST_MESSAGE } from "./doc-edit";
import { commitOrPropose, lockReason, readForWrite, viaSuffix, withNumberRetry } from "./direct";
import {
  INVALID_REQUEST_MESSAGE,
  NOT_ON_DIRECT_BRANCH_MESSAGE,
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
  lock: string | null;
  candidates: { path: string; id: string; title: string }[];
  referencing: DocRef[];
}

const NOT_FOUND = "문서를 찾을 수 없습니다";
const KIND_OF_TYPE: Record<string, IdKind> = {
  requirement: "REQ",
  "functional-requirement": "FR",
  "non-functional-requirement": "NFR",
  task: "TASK",
  "ops-task": "OPS",
  bug: "BUG",
  test: "TEST",
};

const idOf = (d: ParsedDoc) => d.id ?? d.path;
const refOf = (d: ParsedDoc): DocRef => ({ path: d.path, id: d.id, title: d.title ?? d.id ?? d.path, type: d.type });
const changedFirst = (): WriteResult => ({ ok: false, code: "conflict", message: CHANGED_FIRST_MESSAGE, links: [] });
// 저장소 쪽 충돌(VcsConflictError)도 같은 문구로 보여준다.
const unify = (r: WriteResult): WriteResult => (!r.ok && r.code === "conflict" ? changedFirst() : r);

const findDoc = (state: RepoState, path: string): ParsedDoc | null => {
  const doc = state.docs.find((d) => d.path === path);
  return doc && !doc.review?.isNew && LIFECYCLE_TYPES.includes(doc.type) ? doc : null;
};

const pendingOf = (state: RepoState) =>
  pendingSupersedes(
    state.changeRequests.map((c) => ({ docs: c.docs.flatMap((raw) => parseDocument(raw) ?? []) })),
  );

export async function loadLifecycleForm(
  vcs: VcsClient,
  state: RepoState,
  path: string,
): Promise<LifecycleFormData | null> {
  const doc = findDoc(state, path);
  if (!doc) return null;
  const base = await readForWrite(vcs, state, path);
  const parsed = base ? parseDocument({ path, content: base.content }) : null;
  const g = buildGraph(state.docs);
  const referencing = g.docs
    .filter((d) => d.type !== "release" && !d.review?.isNew && g.isCurrent(d.path) && d.path !== path)
    .filter((d) => (LINK_FIELDS[d.type] ?? []).some((f) => resolvedLinks(g, d, f).includes(path)))
    .map(refOf);
  const next = supersededByPath(doc);
  const target = next === null ? undefined : g.byPath.get(next);
  return {
    path,
    id: idOf(doc),
    type: doc.type,
    title: (typeof parsed?.fields.title === "string" ? parsed.fields.title : null) ?? doc.title ?? "",
    body: parsed?.body ?? doc.body,
    baseBlobSha: base?.baseBlobSha ?? null,
    reviewed: REVIEWED_TYPES.includes(doc.type),
    retired: isRetired(doc),
    supersededBy: isRetired(doc) && target ? refOf(target) : null,
    decision: lifecycleDecision(permissionContext(state), doc.type),
    lock: lockReason(state, path),
    candidates: candidateTargets(state.docs, doc, pendingOf(state)).map((d) => ({
      path: d.path,
      id: idOf(d),
      title: d.title ?? idOf(d),
    })),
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

  const base = await readForWrite(vcs, state, input.path);
  if (!base) return invalid(NOT_FOUND);
  if (base.baseBlobSha === null) return invalid(NOT_ON_DIRECT_BRANCH_MESSAGE);
  if (base.baseBlobSha !== input.baseBlobSha) return changedFirst();

  const current = parseDocument({ path: input.path, content: base.content });
  if (!current) return invalid(NOT_FOUND);
  const retired = isRetired(current);
  if (input.method === "restore") {
    if (!retired) return invalid(LIFECYCLE_MESSAGES.notRetired);
  } else if (retired) return invalid(LIFECYCLE_MESSAGES.alreadyRetired);

  if (input.method === "existing") {
    const problem = supersedeTargetProblem(state.docs, doc, input.target ?? "", pendingOf(state));
    if (problem) return invalid(problem);
    // 기본 브랜치 스냅샷이 아니라 쓸 브랜치 기준으로 대상이 아직 현재 문서인지 확인한다.
    const targetBase = await readForWrite(vcs, state, input.target!);
    const targetNow = targetBase ? parseDocument({ path: input.target!, content: targetBase.content }) : null;
    if (!targetNow || isRetired(targetNow)) return invalid(LIFECYCLE_MESSAGES.badTarget);
  }
  const replacementTitle = (input.title ?? "").trim();
  if (input.method === "new") {
    const problem = validateTitleBody(replacementTitle, input.body ?? "");
    if (problem) return invalid(problem);
  }

  // 검토 유형(REQ/FR/NFR)은 PR 경로가 생기기 전까지 거부한다.
  if (REVIEWED_TYPES.includes(doc.type)) return invalid(LIFECYCLE_MESSAGES.notAllowed);

  const old = idOf(doc);
  const oldFile = (content: string): FileChange => ({
    path: input.path,
    content,
    baseBlobSha: base.baseBlobSha,
  });
  try {
    if (input.method === "new") return await replaceWithNew(vcs, state, input, doc, base.content, replacementTitle);
    if (input.method === "existing") {
      const to = state.docs.find((d) => d.path === input.target)!;
      const message = `pm: ${old} → ${idOf(to)} 대체`;
      const r = await commitOrPropose(vcs, state, {
        title: message,
        message,
        files: [oldFile(retireContent(base.content, bundleLink(to.path)))],
      });
      return r.ok ? { ...r, message: `${old}을(를) ${idOf(to)}(으)로 대체했습니다${viaSuffix(r)}` } : unify(r);
    }
    const title = input.method === "retire" ? `pm: ${old} 폐기` : `pm: ${old} 되살리기`;
    const reason = input.method === "retire" ? (input.reason ?? "").trim() : "";
    const content = input.method === "retire" ? retireContent(base.content, null) : restoreContent(base.content);
    const r = await commitOrPropose(vcs, state, {
      title,
      message: reason ? `${title}\n\n${reason}` : title,
      files: [oldFile(content)],
    });
    const done = input.method === "retire" ? "폐기했습니다" : "되살렸습니다";
    return r.ok ? { ...r, message: `${old}을(를) ${done}${viaSuffix(r)}` } : unify(r);
  } catch (e) {
    return toWriteError(e);
  }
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
    const message = `pm: ${old} → ${id} 대체`;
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
        message: `${old}을(를) ${id}(으)로 대체했습니다${viaSuffix(r)}`,
        links: [
          { label: id, url: docHref(state.ref.owner, state.ref.name, path) },
          { label: old, url: docHref(state.ref.owner, state.ref.name, input.path) },
          ...r.links,
        ],
      },
    };
  });
}
