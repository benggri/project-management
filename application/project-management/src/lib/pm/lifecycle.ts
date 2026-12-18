import type { ParsedDoc } from "@/lib/pm/okf";
import { resolveLink } from "@/lib/pm/okf";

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

export function lifecycleWarnings(
  docs: ParsedDoc[],
  byPath: Map<string, ParsedDoc>,
  linkFields: Record<string, string[]> = {},
): { path: string; message: string }[] {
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
      for (const field of linkFields[d.type] ?? []) {
        const v = d.fields[field];
        const list = Array.isArray(v) ? v : v === undefined || v === null ? [] : [v];
        const seen = new Set<string>();
        for (const link of list) {
          if (typeof link !== "string") continue;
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
      out.push({ path: d.path, message: "대체 체인이 너무 깁니다" });
    } else if (problem === "type-mismatch") {
      const next = byPath.get(supersededByPath(steps.length ? steps[steps.length - 1] : d)!)!;
      out.push({ path: d.path, message: `다른 유형 문서로 대체됨: ${label(next)}` });
    }
  }
  return out;
}
