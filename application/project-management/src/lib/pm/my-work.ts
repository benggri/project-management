import { msg, type Msg } from "@/i18n/types";
import { compareIds } from "@/lib/pm/compare";
import { currentLinks, type DocGraph, type TraceRow } from "@/lib/pm/graph";
import { isRetired } from "@/lib/pm/lifecycle";
import type { Role } from "@/lib/pm/members";
import type { ParsedDoc } from "@/lib/pm/okf";
import type { ReviewRow } from "@/lib/pm/review";
import { reviewBadgeKey, statusKey } from "@/lib/pm/status-text";
import { compareWorkStatus } from "@/lib/pm/work";

export const MY_WORK_LIMIT = 10;

export interface MyWorkItem {
  path: string;
  id: string;
  title: string;
  status: string | null;
  href: "doc" | "review";
  reviewId?: string;
  meta?: Msg;
}

export interface MyWorkList {
  role: "developer" | "qa" | "owner" | "client";
  title: Msg;
  items: MyWorkItem[];
  more: number;
  // "expand"는 링크 대신 같은 목록에서 `rest`를 펼친다(한 보드 화면에 Task·BUG·TEST가 함께 없다).
  moreHref: "board-me" | "expand" | "reviews" | "trace";
  rest: MyWorkItem[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const idOf = (d: ParsedDoc) => d.id ?? d.path;
const itemOf = (d: ParsedDoc, meta?: Msg): MyWorkItem => ({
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

function reqProgress(req: ParsedDoc, graph: DocGraph, rows: TraceRow[]): Msg {
  const mine = rows.filter((r) => !r.retired && r.req?.path === req.path);
  const reqPaths = new Set(mine.map((r) => r.requirement.path));
  // 한 문서가 같은 REQ의 FR/NFR 여러 개에 걸려 있어도 한 번만 센다.
  const linked = (type: string) =>
    graph.docs.filter(
      (d) =>
        d.type === type && !isRetired(d) && currentLinks(graph, d, "x-pm-requirements").some((p) => reqPaths.has(p)),
    );
  const tasks = linked("task");
  const tests = linked("test");
  const key = statusKey(req.status);
  return msg(mine.some((r) => r.releases.length > 0) ? "pm.myWork.progressReleased" : "pm.myWork.progress", {
    status: key ? msg(key) : (req.status ?? msg("status.none")),
    reqs: reqPaths.size,
    tasksDone: tasks.filter((d) => d.status === "done").length,
    tasks: tasks.length,
    testsDone: tests.filter((d) => d.status === "passed").length,
    tests: tests.length,
  });
}

const reviewItem = (r: ReviewRow): MyWorkItem => ({
  path: "",
  id: r.docId,
  title: r.title,
  status: null,
  href: "review",
  reviewId: r.changeRequestId,
  meta: msg(reviewBadgeKey(r.badge)),
});

export function buildMyWork(input: {
  viewer: string;
  roles: Role[];
  graph: DocGraph;
  rows: TraceRow[];
  reviews: ReviewRow[];
}): MyWorkList[] {
  const { roles, rows, reviews } = input;
  const { graph } = input;
  const live = graph.docs.filter((d) => !isRetired(d));
  const me = input.viewer.toLowerCase();
  const lists: MyWorkList[] = [];

  if (roles.includes("developer")) {
    const mine = live
      .filter(
        (d) =>
          (d.type === "task" || d.type === "bug" || d.type === "ops-task") &&
          str(d.fields["x-pm-assignee"]).toLowerCase() === me &&
          d.status !== "done" &&
          d.status !== "closed",
      )
      .sort((a, b) => compareWorkStatus(a.status, b.status) || byId(a, b));
    lists.push(...cap("developer", msg("pm.myWork.titleDeveloper"), "board-me", mine.map((d) => itemOf(d))));
  }
  if (roles.includes("qa")) {
    const waiting = live
      .filter(
        (d) => ((d.type === "task" || d.type === "bug") && d.status === "testing") || (d.type === "test" && d.status === "ready"),
      )
      .sort(byId);
    lists.push(...cap("qa", msg("pm.myWork.titleQa"), "expand", waiting.map((d) => itemOf(d))));
  }
  if (roles.includes("owner")) {
    const ordered = [...reviews].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    lists.push(...cap("owner", msg("pm.myWork.titleOwner"), "reviews", ordered.map(reviewItem)));
  }
  if (roles.includes("client") || roles.includes("business-unit")) {
    const reqs = live
      .filter((d) => d.type === "requirement" && str(d.fields["x-pm-author"]).toLowerCase() === me)
      .sort(byId);
    const shown = new Set(reqs.map(idOf));
    const pending = reviews
      .filter((r) => r.kind === "REQ" && r.author.toLowerCase() === me && !shown.has(r.docId))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    lists.push(...cap(
      "client",
      msg("pm.myWork.titleClient"),
      "trace",
      [...reqs.map((d) => itemOf(d, reqProgress(d, graph, rows))), ...pending.map(reviewItem)],
    ));
  }
  return lists;
}
