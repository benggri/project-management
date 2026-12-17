import type { Summary, TraceRow } from "@/lib/pm/graph";

export type TagState = "found" | "missing" | "unknown";

export interface TraceView {
  key: string;
  id: string | null;
  title: string;
  path: string;
  kind: "fr" | "nfr";
  approved: boolean;
  req: string | null;
  tasks: { done: number; total: number };
  tests: { passed: number; failed: number; total: number };
  releases: { id: string; tag: string | null; tagState: TagState | null }[];
}

export interface TraceFilter {
  query: string;
  kind: "all" | "fr" | "nfr";
  approval: "all" | "approved" | "pending";
  failedOnly: boolean;
}

export const EMPTY_FILTER: TraceFilter = { query: "", kind: "all", approval: "all", failedOnly: false };

export type SortKey = "id" | "tasks" | "tests";
export type SortDir = "asc" | "desc";

const tagState = (exists: boolean | null): TagState => (exists === true ? "found" : exists === false ? "missing" : "unknown");

export function toTraceViews(rows: TraceRow[]): TraceView[] {
  return rows.map((r) => ({
    key: r.requirement.path,
    id: r.requirement.id,
    title: r.requirement.title ?? "",
    path: r.requirement.path,
    kind: r.requirement.type === "non-functional-requirement" ? "nfr" : "fr",
    approved: r.approved,
    req: r.req ? (r.req.id ?? r.req.path) : null,
    tasks: { done: r.tasks.done, total: r.tasks.total },
    tests: { passed: r.tests.passed, failed: r.tests.failed, total: r.tests.total },
    releases: r.releases.map((x) => ({
      id: x.id,
      tag: x.tag,
      tagState: x.tag === null ? null : tagState(x.tagExists),
    })),
  }));
}

export function isFilterActive(f: TraceFilter): boolean {
  return f.query.trim() !== "" || f.kind !== "all" || f.approval !== "all" || f.failedOnly;
}

export function filterTraces(views: TraceView[], f: TraceFilter): TraceView[] {
  const q = f.query.trim().toLowerCase();
  return views.filter((v) => {
    if (q && ![v.id ?? "", v.title, v.path].some((s) => s.toLowerCase().includes(q))) return false;
    if (f.kind !== "all" && v.kind !== f.kind) return false;
    if (f.approval === "approved" && !v.approved) return false;
    if (f.approval === "pending" && v.approved) return false;
    if (f.failedOnly && v.tests.failed === 0) return false;
    return true;
  });
}

export function sortTraces(views: TraceView[], key: SortKey, dir: SortDir): TraceView[] {
  const sign = dir === "asc" ? 1 : -1;
  const byId = (a: TraceView, b: TraceView) => (a.id ?? a.path).localeCompare(b.id ?? b.path, "ko", { numeric: true });
  if (key === "id") return [...views].sort((a, b) => sign * byId(a, b));
  const metric = (v: TraceView): number | null => {
    const { done, total } = key === "tasks" ? v.tasks : { done: v.tests.passed, total: v.tests.total };
    return total === 0 ? null : done / total;
  };
  return [...views].sort((a, b) => {
    const x = metric(a);
    const y = metric(b);
    if (x === null || y === null) return x === y ? byId(a, b) : x === null ? 1 : -1;
    return sign * (x - y) || byId(a, b);
  });
}

export interface Attention {
  pendingApproval: number;
  failedTests: number;
  warnings: number;
}

export function attention(summary: Summary, views: TraceView[], warningCount: number, truncated: boolean): Attention {
  return {
    pendingApproval: Math.max(0, summary.fr + summary.nfr - summary.approved),
    failedTests: views.reduce((n, v) => n + v.tests.failed, 0),
    warnings: warningCount + (truncated ? 1 : 0),
  };
}

export const warningsDefaultOpen = (count: number): boolean => count <= 10;
