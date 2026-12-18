import type { ParsedDoc } from "@/lib/pm/okf";
import { LINK_FIELDS, linkValues } from "@/lib/pm/links";
import { resolveLink } from "@/lib/pm/okf";
import { replaceBody, setFields } from "@/lib/pm/okf-write";
import { newDocPath, slugify } from "@/lib/pm/ids";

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

const label = (d: ParsedDoc) => d.id ?? d.path;

export function lifecycleWarnings(docs: ParsedDoc[], byPath: Map<string, ParsedDoc>): { path: string; message: string }[] {
  const out: { path: string; message: string }[] = [];
  const reportedCycles = new Set<string>();
  const chains = new Map<string, Chain>();
  const chainOf = (d: ParsedDoc) => {
    let c = chains.get(d.path);
    if (!c) chains.set(d.path, (c = resolveChain(byPath, d)));
    return c;
  };

  for (const d of docs) {
    if (!isRetired(d)) {
      if (d.fields.superseded_by !== undefined && d.fields.superseded_by !== null) {
        out.push({ path: d.path, message: "superseded_by는 status: deprecated일 때만 쓰입니다" });
      }
      if (d.type === "release") continue;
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
              ? `대체된 문서를 가리킴: ${label(target)} → ${label(latest)}`
              : `폐기된 문서를 가리킴: ${label(target)}`,
          });
        }
      }
      continue;
    }

    const { steps, problem } = chainOf(d);
    if (problem === "cycle") {
      const last = steps[steps.length - 1];
      const at = steps.findIndex((s) => s.path === last.path);
      const ring = last.path === d.path ? [d, ...steps] : steps.slice(at);
      const key = [...new Set(ring.map((r) => r.path))].sort().join("|");
      if (!reportedCycles.has(key)) {
        reportedCycles.add(key);
        out.push({ path: d.path, message: `대체 순환: ${ring.map(label).join(" → ")}` });
      }
    } else if (problem === "too-long") {
      // 문서마다 자기 체인을 따로 세므로 끝에서 MAX_CHAIN 단계 이내인 문서는 경고하지 않는다.
      out.push({ path: d.path, message: "대체 체인이 너무 깁니다" });
    } else if (problem === "type-mismatch") {
      const next = byPath.get(supersededByPath(steps.length ? steps[steps.length - 1] : d)!)!;
      out.push({ path: d.path, message: `다른 유형 문서로 대체됨: ${label(next)}` });
    }
  }
  return out;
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
  notAllowed: "이 문서는 대체·폐기할 수 없습니다",
  alreadyRetired: "이미 대체·폐기된 문서입니다",
  notRetired: "폐기된 문서가 아닙니다",
  badTarget: "같은 유형의 현재 문서만 고를 수 있습니다",
  cycle: "고른 문서로 대체하면 대체 순환이 생깁니다",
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
  const body = `\n${input.body.replace(/\n+$/, "")}\n`;
  return replaceBody(fields, crlf ? body.replace(/\n/g, "\r\n") : body);
}

export const retireContent = (content: string, supersededBy: string | null): string =>
  setFields(content, { status: "deprecated", superseded_by: supersededBy ?? undefined });

export const restoreContent = (content: string): string =>
  setFields(content, { status: undefined, superseded_by: undefined });

const KIND_OF_TYPE: Record<string, "REQ" | "FR" | "NFR"> = {
  requirement: "REQ",
  "functional-requirement": "FR",
  "non-functional-requirement": "NFR",
};

export function replacementPath(oldPath: string, type: string, id: string, title: string): string {
  if (Object.hasOwn(KIND_OF_TYPE, type)) return newDocPath(KIND_OF_TYPE[type], id, title);
  const slug = slugify(title);
  return `${oldPath.slice(0, oldPath.lastIndexOf("/") + 1)}${id}${slug ? `-${slug}` : ""}.md`;
}

export function supersedeTargetProblem(
  docs: ParsedDoc[],
  doc: ParsedDoc,
  targetPath: string,
  pending: Map<string, string> = new Map(),
): string | null {
  const byPath = new Map(docs.map((d) => [d.path, d]));
  const target = byPath.get(targetPath);
  if (!target || target.type !== doc.type || target.review?.isNew || target.path === doc.path || isRetired(target)) {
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
  return docs
    .filter((d) => supersedeTargetProblem(docs, doc, d.path, pending) === null)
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
