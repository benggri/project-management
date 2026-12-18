import { compareIds } from "@/lib/pm/compare";
import { currentLinks, type DocGraph, type TraceRow } from "@/lib/pm/graph";
import { isRetired } from "@/lib/pm/lifecycle";
import type { Role } from "@/lib/pm/members";
import type { ParsedDoc } from "@/lib/pm/okf";
import type { ReviewRow } from "@/lib/pm/review";
import { REVIEW_BADGE_TEXT, STATUS_TEXT, statusText } from "@/lib/pm/status-text";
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
  // "expand"는 링크 대신 같은 목록에서 `rest`를 펼친다(한 보드 화면에 Task·BUG·TEST가 함께 없다).
  moreHref: "board-me" | "expand" | "reviews" | "trace";
  rest: MyWorkItem[];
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
  const rest = all.slice(MY_WORK_LIMIT);
  return [{ role, title, items: all.slice(0, MY_WORK_LIMIT), more: rest.length, moreHref, rest: moreHref === "expand" ? rest : [] }];
}

function reqProgress(req: ParsedDoc, graph: DocGraph, rows: TraceRow[]): string {
  const mine = rows.filter((r) => !r.retired && r.req?.path === req.path);
  const reqPaths = new Set(mine.map((r) => r.requirement.path));
  // 한 문서가 같은 REQ의 FR/NFR 여러 개에 걸려 있어도 한 번만 센다.
  const linked = (type: string) =>
    graph.docs.filter((d) => d.type === type && !isRetired(d) && currentLinks(graph, d, "x-pm-requirements").some((p) => reqPaths.has(p)));
  const tasks = linked("task");
  const tests = linked("test");
  return [
    statusText(req.status) ?? req.status ?? STATUS_TEXT.none,
    `요구사항 ${reqPaths.size}`,
    `작업 ${tasks.filter((d) => d.status === "done").length}/${tasks.length}`,
    `테스트 ${tests.filter((d) => d.status === "passed").length}/${tests.length}`,
    ...(mine.some((r) => r.releases.length > 0) ? ["배포 있음"] : []),
  ].join(" · ");
}

const reviewItem = (r: ReviewRow): MyWorkItem => ({
  path: "",
  id: r.docId,
  title: r.title,
  status: null,
  href: "review",
  reviewId: r.changeRequestId,
  meta: REVIEW_BADGE_TEXT[r.badge],
});

export function buildMyWork(input: {
  viewer: string;
  roles: Role[];
  graph: DocGraph;
  rows: TraceRow[];
  reviews: ReviewRow[];
}): MyWorkList[] {
  const { roles, rows, reviews } = input;
  const graph = { ...input.graph, docs: input.graph.docs.filter((d) => !isRetired(d)) };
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
    lists.push(...cap("qa", "테스트 대기", "expand", waiting.map((d) => itemOf(d))));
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
    lists.push(...cap("client", "내 REQ 진행", "trace", [...reqs.map((d) => itemOf(d, reqProgress(d, graph, rows))), ...pending.map(reviewItem)]));
  }
  return lists;
}
