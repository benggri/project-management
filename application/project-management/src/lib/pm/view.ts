import { compareIds } from "@/lib/pm/compare";
import type { Summary, TraceRow } from "@/lib/pm/graph";
import { breakdownAction } from "@/lib/pm/breakdown";
import type { Decision, PermissionContext } from "@/lib/pm/permissions";
import { retiredKind } from "@/lib/pm/lifecycle";
import { reviewBadge, type ReviewBadge } from "@/lib/pm/review";

export type TagState = "found" | "missing" | "unknown";

export interface TraceView {
  key: string;
  id: string | null;
  title: string;
  path: string;
  kind: "fr" | "nfr";
  approved: boolean;
  review: { id: string; url: string } | null;
  badge: ReviewBadge;
  req: string | null;
  splitReq: string | null;
  // null이면 [분해]를 보이지 않는다.
  breakdown: Decision | null;
  tasks: { done: number; total: number };
  tests: { passed: number; failed: number; total: number };
  releases: { id: string; tag: string | null; tagState: TagState | null }[];
  retired: "superseded" | "retired" | null;
}

export interface TraceFilter {
  query: string;
  kind: "all" | "fr" | "nfr";
  approval: "all" | "approved" | "pending";
  failedOnly: boolean;
  includeRetired: boolean;
}

export const EMPTY_FILTER: TraceFilter = {
  query: "", kind: "all", approval: "all", failedOnly: false, includeRetired: false,
};

const tagState = (exists: boolean | null): TagState => {
  if (exists === null) return "unknown";
  return exists ? "found" : "missing";
};

export function toTraceViews(rows: TraceRow[], permissions: PermissionContext | null = null): TraceView[] {
  return rows.map((r) => ({
    key: r.requirement.path,
    id: r.requirement.id,
    title: r.requirement.title ?? "",
    path: r.requirement.path,
    kind: r.requirement.type === "non-functional-requirement" ? "nfr" : "fr",
    approved: r.approved,
    review: r.requirement.review
      ? { id: r.requirement.review.changeRequestId, url: r.requirement.review.url }
      : null,
    badge: reviewBadge(r.requirement),
    req: r.req ? (r.req.id ?? r.req.path) : null,
    splitReq: r.req?.id && r.req.status === "accepted" ? r.req.id : null,
    breakdown: permissions ? breakdownAction(permissions, r.requirement) : null,
    tasks: { done: r.tasks.done, total: r.tasks.total },
    tests: { passed: r.tests.passed, failed: r.tests.failed, total: r.tests.total },
    releases: r.releases.map((x) => ({
      id: x.id,
      tag: x.tag,
      tagState: x.tag === null ? null : tagState(x.tagExists),
    })),
    retired: retiredKind(r.retired, r.superseded),
  }));
}

export function isFilterActive(f: TraceFilter): boolean {
  return f.query.trim() !== "" || f.kind !== "all" || f.approval !== "all" || f.failedOnly || f.includeRetired;
}

export function filterTraces(views: TraceView[], f: TraceFilter): TraceView[] {
  const q = f.query.trim().toLowerCase();
  return views.filter((v) => {
    if (!f.includeRetired && v.retired !== null) return false;
    if (q && ![v.id ?? "", v.title, v.path].some((s) => s.toLowerCase().includes(q))) return false;
    if (f.kind !== "all" && v.kind !== f.kind) return false;
    if (f.approval === "approved" && !v.approved) return false;
    if (f.approval === "pending" && v.approved) return false;
    if (f.failedOnly && v.tests.failed === 0) return false;
    return true;
  });
}

export const compareTraceId = (a: TraceView, b: TraceView): number =>
  compareIds(a.id ?? a.path, b.id ?? b.path);

export function traceMetric(v: TraceView, key: "tasks" | "tests"): number | undefined {
  const { done, total } = key === "tasks" ? v.tasks : { done: v.tests.passed, total: v.tests.total };
  return total === 0 ? undefined : done / total;
}

export interface Attention {
  pendingApproval: number;
  failedTests: number;
  warnings: number;
}

export function attention(summary: Summary, views: TraceView[], warningCount: number, truncated: boolean): Attention {
  return {
    pendingApproval: Math.max(0, summary.fr + summary.nfr - summary.approved) + summary.staleApproved,
    failedTests: views.reduce((n, v) => n + v.tests.failed, 0),
    warnings: warningCount + (truncated ? 1 : 0),
  };
}

export const warningsDefaultOpen = (count: number): boolean => count <= 10;
