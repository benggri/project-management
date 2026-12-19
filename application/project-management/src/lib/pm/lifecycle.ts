import { compareStrings, stripTrailing } from "@/lib/strings";
import { msg, type Msg } from "@/i18n/types";
import type { ParsedDoc } from "@/lib/pm/okf";
import type { ChangeRequest } from "@/lib/vcs";
import { RESTORE_TITLE_RE } from "@/lib/pm/markers";
import { LINK_FIELDS, linkValues } from "@/lib/pm/links";
import { resolveLink } from "@/lib/pm/okf";
import { replaceBody, setFields } from "@/lib/pm/okf-write";
import { newDocPath, slugify, type IdKind } from "@/lib/pm/ids";

export const LIFECYCLE_TYPES: readonly string[] = [
  "requirement",
  "functional-requirement",
  "non-functional-requirement",
  "task",
  "ops-task",
  "bug",
  "test",
];
export const REVIEWED_TYPES: readonly string[] = LIFECYCLE_TYPES.slice(0, 3);
export const MAX_CHAIN = 10;

export const isRetired = (doc: ParsedDoc): boolean => doc.fields.status === "deprecated";

export function retiredKind(retired?: boolean, superseded?: boolean): "superseded" | "retired" | null {
  if (!retired) return null;
  return superseded ? "superseded" : "retired";
}

export function supersededByPath(doc: ParsedDoc): string | null {
  const v = doc.fields.superseded_by;
  return typeof v === "string" ? resolveLink(doc.path, v) : null;
}

export type ChainProblem = "cycle" | "too-long" | "broken" | "type-mismatch" | null;
export interface Chain {
  latest: ParsedDoc | null;
  steps: ParsedDoc[];
  problem: ChainProblem;
}

export function resolveChain(byPath: Map<string, ParsedDoc>, doc: ParsedDoc): Chain {
  if (!isRetired(doc)) return { latest: doc, steps: [], problem: null };
  const steps: ParsedDoc[] = [];
  const visited = new Set([doc.path]);
  let cur = doc;
  for (;;) {
    const nextPath = supersededByPath(cur);
    if (nextPath === null) return { latest: null, steps, problem: null };
    const next = byPath.get(nextPath);
    if (!next) return { latest: null, steps, problem: "broken" };
    if (next.type !== doc.type) return { latest: null, steps, problem: "type-mismatch" };
    steps.push(next);
    if (visited.has(next.path)) return { latest: null, steps, problem: "cycle" };
    if (steps.length > MAX_CHAIN) return { latest: null, steps, problem: "too-long" };
    visited.add(next.path);
    if (!isRetired(next)) return { latest: next, steps, problem: null };
    cur = next;
  }
}

// 폐기 문서의 superseded_by가 실제 문서로 이어지면 그 문서(상세 배너와 표 배지의 "대체됨" 기준).
export function supersessionTarget(byPath: Map<string, ParsedDoc>, doc: ParsedDoc): ParsedDoc | undefined {
  const next = isRetired(doc) ? supersededByPath(doc) : null;
  return next === null ? undefined : byPath.get(next);
}

const label = (d: ParsedDoc) => d.id ?? d.path;

export function lifecycleWarnings(
  docs: ParsedDoc[],
  byPath: Map<string, ParsedDoc>,
): { path: string; message: Msg }[] {
  const out: { path: string; message: Msg }[] = [];
  const reportedCycles = new Set<string>();
  const chains = new Map<string, Chain>();
  const chainOf = (d: ParsedDoc) => {
    const cached = chains.get(d.path);
    if (cached) return cached;
    const c = resolveChain(byPath, d);
    chains.set(d.path, c);
    return c;
  };

  for (const d of docs) {
    if (isRetired(d)) out.push(...retiredWarnings(d, chainOf(d), byPath, reportedCycles));
    else out.push(...activeWarnings(d, byPath, chainOf));
  }
  return out;
}

type DocWarning = { path: string; message: Msg };

function activeWarnings(d: ParsedDoc, byPath: Map<string, ParsedDoc>, chainOf: (d: ParsedDoc) => Chain): DocWarning[] {
  const out: DocWarning[] = [];
  if (d.fields.superseded_by !== undefined && d.fields.superseded_by !== null) {
    out.push({ path: d.path, message: msg("pm.warn.supersededByNotDeprecated") });
  }
  if (d.type === "release") return out;
  for (const field of LINK_FIELDS[d.type] ?? []) {
    const seen = new Set<string>();
    for (const link of linkValues(d, field)) {
      const p = resolveLink(d.path, link);
      const target = p === null ? undefined : byPath.get(p);
      if (!target || !isRetired(target) || seen.has(target.path)) continue;
      seen.add(target.path);
      const { latest } = chainOf(target);
      out.push({
        path: d.path,
        message: latest
          ? msg("pm.warn.pointsToSuperseded", { target: label(target), latest: label(latest) })
          : msg("pm.warn.pointsToRetired", { target: label(target) }),
      });
    }
  }
  return out;
}

function retiredWarnings(
  d: ParsedDoc,
  { steps, problem }: Chain,
  byPath: Map<string, ParsedDoc>,
  reportedCycles: Set<string>,
): DocWarning[] {
  if (problem === "cycle") {
    const last = steps.at(-1)!;
    const at = steps.findIndex((s) => s.path === last.path);
    const ring = last.path === d.path ? [d, ...steps] : steps.slice(at);
    const key = [...new Set(ring.map((r) => r.path))].sort(compareStrings).join("|");
    if (reportedCycles.has(key)) return [];
    reportedCycles.add(key);
    return [{ path: d.path, message: msg("pm.warn.supersedeCycle", { ring: ring.map(label).join(" → ") }) }];
  }
  // 문서마다 자기 체인을 따로 세므로 끝에서 MAX_CHAIN 단계 이내인 문서는 경고하지 않는다.
  if (problem === "too-long") return [{ path: d.path, message: msg("pm.warn.chainTooLong") }];
  if (problem === "type-mismatch") {
    const next = byPath.get(supersededByPath(steps.at(-1) ?? d)!)!;
    return [{ path: d.path, message: msg("pm.warn.typeMismatch", { target: label(next) }) }];
  }
  return [];
}

export const INITIAL_STATUS: Record<string, string> = {
  requirement: "draft",
  "functional-requirement": "in-review",
  "non-functional-requirement": "in-review",
  task: "todo",
  "ops-task": "todo",
  bug: "open",
  test: "draft",
};

export const LIFECYCLE_MESSAGES = {
  notAllowed: msg("pm.lifecycle.notAllowed"),
  alreadyRetired: msg("pm.lifecycle.alreadyRetired"),
  notRetired: msg("pm.lifecycle.notRetired"),
  badTarget: msg("pm.lifecycle.badTarget"),
  cycle: msg("pm.lifecycle.cycle"),
};

const DROPPED_KEYS = [
  "status",
  "superseded_by",
  "x-pm-review",
  "verified",
  "x-pm-change-request",
  "x-pm-issue",
  "x-pm-author",
];

export function replacementContent(
  oldContent: string,
  input: { type: string; title: string; body: string; author: string },
): string {
  const drop = Object.fromEntries(DROPPED_KEYS.map((k) => [k, undefined]));
  const fields = setFields(oldContent, {
    ...drop,
    title: input.title,
    "x-pm-status": INITIAL_STATUS[input.type],
    ...(input.type === "requirement" ? { "x-pm-author": input.author } : {}),
  });
  const crlf = /^\uFEFF?---[ \t]*\r\n/.test(oldContent);
  const body = `\n${stripTrailing(input.body, "\n")}\n`;
  return replaceBody(fields, crlf ? body.replace(/\n/g, "\r\n") : body);
}

export const retireContent = (content: string, supersededBy: string | null): string =>
  setFields(content, { status: "deprecated", superseded_by: supersededBy ?? undefined });

export const restoreContent = (content: string): string =>
  setFields(content, { status: undefined, superseded_by: undefined });

export const KIND_OF_TYPE: Record<string, IdKind> = {
  requirement: "REQ",
  "functional-requirement": "FR",
  "non-functional-requirement": "NFR",
  task: "TASK",
  "ops-task": "OPS",
  bug: "BUG",
  test: "TEST",
};

export function replacementPath(oldPath: string, type: string, id: string, title: string): string {
  if (REVIEWED_TYPES.includes(type)) return newDocPath(KIND_OF_TYPE[type] as "REQ" | "FR" | "NFR", id, title);
  const slug = slugify(title);
  const suffix = slug ? `-${slug}` : "";
  return `${oldPath.slice(0, oldPath.lastIndexOf("/") + 1)}${id}${suffix}.md`;
}

export function supersedeTargetProblem(
  docs: ParsedDoc[],
  doc: ParsedDoc,
  targetPath: string,
  pending: Map<string, string> = new Map(),
  byPath: Map<string, ParsedDoc> = new Map(docs.map((d) => [d.path, d])),
): Msg | null {
  const target = byPath.get(targetPath);
  if (!target) return LIFECYCLE_MESSAGES.badTarget;
  if (target.type !== doc.type || target.review?.isNew || target.path === doc.path || isRetired(target)) {
    return LIFECYCLE_MESSAGES.badTarget;
  }
  const seen = new Set<string>();
  let cur: string | null = target.path;
  while (cur !== null && !seen.has(cur)) {
    if (cur === doc.path) return LIFECYCLE_MESSAGES.cycle;
    seen.add(cur);
    const d = byPath.get(cur);
    cur = pending.get(cur) ?? (d && isRetired(d) ? supersededByPath(d) : null);
  }
  return null;
}

export function candidateTargets(docs: ParsedDoc[], doc: ParsedDoc, pending?: Map<string, string>): ParsedDoc[] {
  const byPath = new Map(docs.map((d) => [d.path, d]));
  return docs
    .filter((d) => supersedeTargetProblem(docs, doc, d.path, pending, byPath) === null)
    .sort((a, b) => (a.id ?? a.path).localeCompare(b.id ?? b.path));
}

export function pendingSupersedes(open: { docs: ParsedDoc[] }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const pr of open) {
    for (const d of pr.docs) {
      const to = isRetired(d) ? supersededByPath(d) : null;
      if (to !== null) out.set(d.path, to);
    }
  }
  return out;
}

export type LifecycleChange =
  | { kind: "supersede-new"; oldPath: string; newPath: string }
  | { kind: "supersede"; oldPath: string; targetPath: string }
  | { kind: "retire"; oldPath: string }
  | { kind: "restore"; oldPath: string };

// 옛 문서를 바꾸는 수명 변경 요청은 일반 수정 대상이 아니다. 새 문서(supersede-new)만 고칠 수 있다.
export const lifecycleEditLocked = (change: LifecycleChange | null): boolean =>
  change !== null && change.kind !== "supersede-new";

export const TARGET_CHANGED = (reason: Msg): Msg => msg("pm.lifecycle.targetChanged", { reason });

const LIFECYCLE_KEYS = ["status", "superseded_by"];

const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)))
      : x,
  );

export const lifecycleFieldsDiffer = (a: ParsedDoc, b: ParsedDoc): boolean =>
  LIFECYCLE_KEYS.some((k) => stable(a.fields[k]) !== stable(b.fields[k]));

// 본문과 status·superseded_by 외 키가 모두 같은지.
function sameApartFromLifecycle(a: ParsedDoc, b: ParsedDoc): boolean {
  const rest = (d: ParsedDoc) =>
    Object.fromEntries(Object.entries(d.fields).filter(([k]) => !LIFECYCLE_KEYS.includes(k)));
  return a.body === b.body && stable(rest(a)) === stable(rest(b));
}

function supersedeNewChange(
  paths: string[],
  addedPaths: string[],
  headOf: (p: string) => ParsedDoc | undefined,
  main: Map<string, ParsedDoc>,
): LifecycleChange | null {
  const added = paths.filter((p) => addedPaths.includes(p));
  if (added.length !== 1) return null;
  const newPath = added[0];
  const oldPath = paths.find((p) => p !== newPath)!;
  const oldHead = headOf(oldPath);
  const oldMain = main.get(oldPath);
  if (!oldHead || !oldMain || !headOf(newPath)) return null;
  if (!isRetired(oldHead) || supersededByPath(oldHead) !== newPath || !sameApartFromLifecycle(oldHead, oldMain)) {
    return null;
  }
  return { kind: "supersede-new", oldPath, newPath };
}

export function lifecycleChangeOf(
  cr: Pick<ChangeRequest, "changedPaths" | "addedPaths"> & { title?: string },
  head: ParsedDoc[],
  main: Map<string, ParsedDoc>,
): LifecycleChange | null {
  const paths = cr.changedPaths.filter((p) => p.startsWith("docs/") && p.endsWith(".md"));
  const headOf = (p: string) => head.find((d) => d.path === p);
  if (paths.length === 2) return supersedeNewChange(paths, cr.addedPaths, headOf, main);
  if (paths.length !== 1 || cr.addedPaths.includes(paths[0])) return null;
  const oldPath = paths[0];
  const h = headOf(oldPath);
  const m = main.get(oldPath);
  if (!h || !m || !sameApartFromLifecycle(h, m)) return null;
  if (isRetired(h)) {
    const to = supersededByPath(h);
    if (h.fields.superseded_by !== undefined && h.fields.superseded_by !== null && to === null) return null;
    return to === null ? { kind: "retire", oldPath } : { kind: "supersede", oldPath, targetPath: to };
  }
  if (h.fields.superseded_by !== undefined) return null;
  // 기본 브랜치에서 이미 되살아났어도 되살리기 제목이 붙은 1문서 PR은 되살리기 요청으로 알아본다(승인 때 거부된다).
  if (!isRetired(m) && (lifecycleFieldsDiffer(h, m) || !RESTORE_TITLE_RE.test(cr.title ?? ""))) return null;
  return { kind: "restore", oldPath };
}

export function lifecycleChanges(
  main: ParsedDoc[],
  open: { changeRequest: ChangeRequest; docs: ParsedDoc[] }[],
): Map<string, LifecycleChange> {
  const byPath = new Map(main.map((d) => [d.path, d]));
  const out = new Map<string, LifecycleChange>();
  for (const { changeRequest, docs } of open) {
    const change = lifecycleChangeOf(changeRequest, docs, byPath);
    if (change) out.set(changeRequest.id, change);
  }
  return out;
}

export interface PendingLifecycle {
  supersedes: Map<string, string>;
  retired: Set<string>;
}

export function pendingLifecycleOf(open: { docs: ParsedDoc[] }[]): PendingLifecycle {
  return {
    supersedes: pendingSupersedes(open),
    retired: new Set(open.flatMap((pr) => pr.docs.filter(isRetired).map((d) => d.path))),
  };
}

const NO_PENDING: PendingLifecycle = { supersedes: new Map(), retired: new Set() };

function revalidateTarget(
  old: ParsedDoc,
  target: ParsedDoc,
  byPath: Map<string, ParsedDoc>,
  pending: PendingLifecycle,
): Msg | null {
  if (target.type !== old.type) return msg("pm.lifecycle.typeDiffers");
  if (isRetired(target)) return msg("pm.lifecycle.replacementRetired");
  const seen = new Set<string>();
  let cur: ParsedDoc | undefined = target;
  while (cur && !seen.has(cur.path)) {
    if (cur.path === old.path) return msg("pm.lifecycle.cycleForms");
    seen.add(cur.path);
    const next: string | null = pending.supersedes.get(cur.path) ?? (isRetired(cur) ? supersededByPath(cur) : null);
    cur = next === null ? undefined : byPath.get(next);
  }
  return pending.retired.has(target.path) ? msg("pm.lifecycle.replacementRetired") : null;
}

export function revalidateLifecycle(
  change: LifecycleChange,
  main: ParsedDoc[],
  newDoc?: ParsedDoc,
  pending: PendingLifecycle = NO_PENDING,
): Msg | null {
  const byPath = new Map(main.map((d) => [d.path, d]));
  const old = byPath.get(change.oldPath);
  if (change.kind === "restore") return old && isRetired(old) ? null : msg("pm.lifecycle.oldNotRetired");
  if (!old || isRetired(old)) return msg("pm.lifecycle.oldAlreadyRetired");
  if (change.kind === "retire") return null;
  if (change.kind === "supersede-new") {
    if (!newDoc) return msg("pm.lifecycle.noReplacement");
    return newDoc.type !== old.type ? msg("pm.lifecycle.typeDiffers") : null;
  }
  const target = byPath.get(change.targetPath);
  if (!target) return msg("pm.lifecycle.noReplacement");
  return revalidateTarget(old, target, byPath, pending);
}

type PendingVerb = "supersede" | "retire" | "restore";

const VERB_OF: Record<LifecycleChange["kind"], PendingVerb> = {
  "supersede-new": "supersede",
  supersede: "supersede",
  retire: "retire",
  restore: "restore",
};

export const lifecycleVerbOf = (change: LifecycleChange): PendingVerb => VERB_OF[change.kind];

export function lifecycleSentence(change: LifecycleChange, ids: { old: string; new?: string }): Msg {
  if (change.kind === "retire") return msg("pm.lifecycle.sentenceRetire", { old: ids.old });
  if (change.kind === "restore") return msg("pm.lifecycle.sentenceRestore", { old: ids.old });
  if (ids.new === undefined) return msg("pm.lifecycle.sentenceSupersedeUnknown", { old: ids.old });
  return msg("pm.lifecycle.sentenceSupersede", { old: ids.old, new: ids.new });
}

// pm:direct PR은 다른 직접 수정도 함께 담으므로 문서별로 폐기 상태가 바뀌었는지 본다.
function directVerbOf(path: string, head: ParsedDoc[], main: Map<string, ParsedDoc>): PendingVerb | null {
  const h = head.find((d) => d.path === path);
  const m = main.get(path);
  if (!h || !m) return null;
  if (isRetired(h) && !isRetired(m)) {
    return h.fields.superseded_by !== undefined && h.fields.superseded_by !== null ? "supersede" : "retire";
  }
  return isRetired(m) && !isRetired(h) ? "restore" : null;
}

export function pendingLifecycle(
  path: string,
  main: Map<string, ParsedDoc>,
  open: { changeRequest: ChangeRequest; docs: ParsedDoc[] }[],
): { changeRequestId: string; url: string; verb: PendingVerb; direct: boolean } | null {
  for (const { changeRequest, docs } of open) {
    const direct = changeRequest.labels.includes("pm:direct");
    const change = lifecycleChangeOf(changeRequest, docs, main);
    let verb: PendingVerb | null = null;
    if (change) verb = change.oldPath === path ? VERB_OF[change.kind] : null;
    else if (direct) verb = directVerbOf(path, docs, main);
    if (!verb) continue;
    return { changeRequestId: changeRequest.id, url: changeRequest.url, verb, direct };
  }
  return null;
}
