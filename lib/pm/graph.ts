import type { ParsedDoc } from "@/lib/pm/okf";
import { resolveLink } from "@/lib/pm/okf";

export interface DocGraph {
  docs: ParsedDoc[];
  byPath: Map<string, ParsedDoc>;
  byId: Map<string, ParsedDoc>;
  parentOf(path: string): ParsedDoc | null;
  warnings: { path: string; message: string }[];
}

export interface TraceRow {
  requirement: ParsedDoc;
  req: ParsedDoc | null;
  approved: boolean;
  tasks: { total: number; done: number };
  tests: { total: number; passed: number; failed: number };
  releases: { id: string; tag: string | null; tagExists: boolean | null }[];
}

export interface Summary {
  req: number;
  fr: number;
  nfr: number;
  approved: number;
  tasks: number;
  testsPassed: number;
  testsTotal: number;
  released: number;
}

const isRequirement = (d: ParsedDoc) =>
  d.type === "functional-requirement" || d.type === "non-functional-requirement";
const isExternal = (link: string) => /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(link) || link.startsWith("//");

function linkValues(doc: ParsedDoc, field: string): string[] {
  const v = doc.fields[field];
  const list = Array.isArray(v) ? v : v === undefined || v === null ? [] : [v];
  return list.filter((x): x is string => typeof x === "string");
}

// 그래프에 존재하는 링크 대상 경로만 반환한다.
function resolved(g: DocGraph, doc: ParsedDoc, field: string): string[] {
  return linkValues(doc, field).flatMap((link) => {
    const p = resolveLink(doc.path, link);
    return p !== null && g.byPath.has(p) ? [p] : [];
  });
}

const LINK_FIELDS: Record<string, string[]> = {
  "functional-requirement": ["x-pm-requirement"],
  "non-functional-requirement": ["x-pm-requirement"],
  task: ["x-pm-requirements"],
  test: ["x-pm-requirements"],
  release: ["x-pm-requirements"],
};

export function buildGraph(docs: ParsedDoc[]): DocGraph {
  const byPath = new Map(docs.map((d) => [d.path, d]));
  const byId = new Map<string, ParsedDoc>();
  for (const d of docs) if (d.id && !byId.has(d.id)) byId.set(d.id, d);

  const warnings: DocGraph["warnings"] = [];
  for (const d of docs) {
    for (const message of d.warnings) warnings.push({ path: d.path, message });
    for (const field of LINK_FIELDS[d.type] ?? []) {
      for (const link of linkValues(d, field)) {
        if (isExternal(link)) continue;
        const p = resolveLink(d.path, link);
        if (p === null || !byPath.has(p)) warnings.push({ path: d.path, message: `끊어진 링크: ${link}` });
      }
    }
  }

  const parentOf = (path: string): ParsedDoc | null => {
    const parts = path.split("/");
    const file = parts.pop();
    if (file === "epic.md" || file === "story.md") parts.pop();
    while (parts.length > 0) {
      const dir = parts.join("/");
      const hit = byPath.get(`${dir}/story.md`) ?? byPath.get(`${dir}/epic.md`);
      if (hit) return hit;
      parts.pop();
    }
    return null;
  };

  return { docs, byPath, byId, parentOf, warnings };
}

export function buildTraceRows(g: DocGraph, tagExists: Record<string, boolean>): TraceRow[] {
  const linkedTo = new Map<string, ParsedDoc[]>();
  for (const d of g.docs) {
    if (d.type !== "task" && d.type !== "test" && d.type !== "release") continue;
    for (const p of new Set(resolved(g, d, "x-pm-requirements"))) {
      linkedTo.set(p, [...(linkedTo.get(p) ?? []), d]);
    }
  }

  return g.docs.filter(isRequirement).map((requirement) => {
    const linked = linkedTo.get(requirement.path) ?? [];
    const tasks = linked.filter((d) => d.type === "task");
    const tests = linked.filter((d) => d.type === "test");
    const reqPath = resolved(g, requirement, "x-pm-requirement")[0];
    return {
      requirement,
      req: reqPath ? (g.byPath.get(reqPath) ?? null) : null,
      approved: requirement.status === "approved",
      tasks: { total: tasks.length, done: tasks.filter((t) => t.status === "done").length },
      tests: {
        total: tests.length,
        passed: tests.filter((t) => t.status === "passed").length,
        failed: tests.filter((t) => t.status === "failed").length,
      },
      releases: linked
        .filter((d) => d.type === "release")
        .map((d) => {
          const raw = d.fields["x-pm-tag"];
          const tag = typeof raw === "string" && raw ? raw : null;
          return { id: d.id ?? d.path, tag, tagExists: tag === null ? null : (tagExists[tag] ?? null) };
        }),
    };
  });
}

export function summarize(g: DocGraph): Summary {
  const count = (pred: (d: ParsedDoc) => boolean) => g.docs.filter(pred).length;
  const tests = g.docs.filter((d) => d.type === "test");
  return {
    req: count((d) => d.type === "requirement"),
    fr: count((d) => d.type === "functional-requirement"),
    nfr: count((d) => d.type === "non-functional-requirement"),
    approved: count((d) => isRequirement(d) && d.status === "approved"),
    tasks: count((d) => d.type === "task"),
    testsPassed: tests.filter((d) => d.status === "passed").length,
    testsTotal: tests.length,
    released: count((d) => d.type === "release" && d.status === "released"),
  };
}
