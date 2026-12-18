import { REVIEW_BADGE_LABEL, statusLabel } from "@/components/dashboard/status-labels";
import { compareIds } from "@/lib/pm/compare";
import type { DocGraph, TraceRow } from "@/lib/pm/graph";
import type { Role } from "@/lib/pm/members";
import type { ParsedDoc } from "@/lib/pm/okf";
import type { ReviewRow } from "@/lib/pm/review";
import { compareWorkStatus } from "@/lib/pm/work";

export const MY_WORK_LIMIT = 10;

export interface MyWorkItem {
  path: string;
  id: string;
  title: string;
  status: string | null;
  href: "doc" | "review";
  reviewId?: string;
  meta?: string;
}

export interface MyWorkList {
  role: "developer" | "qa" | "owner" | "client";
  title: "내 할당" | "테스트 대기" | "승인 대기" | "내 REQ 진행";
  items: MyWorkItem[];
  more: number;
  moreHref: "board-me" | "board-testing" | "reviews" | "trace";
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const idOf = (d: ParsedDoc) => d.id ?? d.path;
const itemOf = (d: ParsedDoc, meta?: string): MyWorkItem => ({
  path: d.path,
  id: idOf(d),
  title: d.title ?? idOf(d),
  status: d.status,
  href: "doc",
  ...(meta ? { meta } : {}),
});
const byId = (a: ParsedDoc, b: ParsedDoc) => compareIds(idOf(a), idOf(b));

function cap(
  role: MyWorkList["role"],
  title: MyWorkList["title"],
  moreHref: MyWorkList["moreHref"],
  all: MyWorkItem[],
): MyWorkList[] {
  return [{ role, title, items: all.slice(0, MY_WORK_LIMIT), more: Math.max(0, all.length - MY_WORK_LIMIT), moreHref }];
}

function reqProgress(req: ParsedDoc, rows: TraceRow[]): string {
  const mine = rows.filter((r) => r.req?.path === req.path);
  const sum = (pick: (r: TraceRow) => number) => mine.reduce((n, r) => n + pick(r), 0);
  const label = statusLabel(req.status)?.label ?? req.status ?? "상태 없음";
  const released = mine.some((r) => r.releases.length > 0);
  return [
    label,
    `요구사항 ${mine.length}`,
    `작업 ${sum((r) => r.tasks.done)}/${sum((r) => r.tasks.total)}`,
    `테스트 ${sum((r) => r.tests.passed)}/${sum((r) => r.tests.total)}`,
  ]
    .join(" · ")
    .concat(released ? " · 배포 있음" : "");
}

const reviewItem = (r: ReviewRow): MyWorkItem => ({
  path: "",
  id: r.docId,
  title: r.title,
  status: null,
  href: "review",
  reviewId: r.changeRequestId,
  meta: REVIEW_BADGE_LABEL[r.badge].label,
});

export function buildMyWork(input: {
  viewer: string;
  roles: Role[];
  graph: DocGraph;
  rows: TraceRow[];
  reviews: ReviewRow[];
}): MyWorkList[] {
  const { roles, graph, rows, reviews } = input;
  const me = input.viewer.toLowerCase();
  const lists: MyWorkList[] = [];

  if (roles.includes("developer")) {
    const mine = graph.docs
      .filter(
        (d) =>
          (d.type === "task" || d.type === "bug" || d.type === "ops-task") &&
          str(d.fields["x-pm-assignee"]).toLowerCase() === me &&
          d.status !== "done" &&
          d.status !== "closed",
      )
      .sort((a, b) => compareWorkStatus(a.status, b.status) || byId(a, b));
    lists.push(...cap("developer", "내 할당", "board-me", mine.map((d) => itemOf(d))));
  }
  if (roles.includes("qa")) {
    const waiting = graph.docs
      .filter(
        (d) => ((d.type === "task" || d.type === "bug") && d.status === "testing") || (d.type === "test" && d.status === "ready"),
      )
      .sort(byId);
    lists.push(...cap("qa", "테스트 대기", "board-testing", waiting.map((d) => itemOf(d))));
  }
  if (roles.includes("owner")) {
    const ordered = [...reviews].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    lists.push(...cap("owner", "승인 대기", "reviews", ordered.map(reviewItem)));
  }
  if (roles.includes("client") || roles.includes("business-unit")) {
    const reqs = graph.docs
      .filter((d) => d.type === "requirement" && str(d.fields["x-pm-author"]).toLowerCase() === me)
      .sort(byId);
    const shown = new Set(reqs.map(idOf));
    const pending = reviews
      .filter((r) => r.kind === "REQ" && r.author.toLowerCase() === me && !shown.has(r.docId))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    lists.push(...cap("client", "내 REQ 진행", "trace", [...reqs.map((d) => itemOf(d, reqProgress(d, rows))), ...pending.map(reviewItem)]));
  }
  return lists;
}
