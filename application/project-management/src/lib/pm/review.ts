import { msg, type Msg } from "@/i18n/types";
import { bodyHash } from "@/lib/pm/okf-write";
import type { LifecycleChange } from "@/lib/pm/lifecycle";
import type { DocReview, ParsedDoc } from "@/lib/pm/okf";
import { MAX_CR_FILES, type ChangeRequest } from "@/lib/vcs/types";

export interface OpenChangeRequestParsed {
  changeRequest: ChangeRequest;
  docs: ParsedDoc[];
  filesTruncated?: boolean;
}

export function mergeOpenChangeRequests(
  main: ParsedDoc[],
  open: OpenChangeRequestParsed[],
): { docs: ParsedDoc[]; warnings: { path: string; message: Msg }[] } {
  const warnings: { path: string; message: Msg }[] = [];
  const claimed = new Map<string, { doc: ParsedDoc; changeRequest: ChangeRequest; ids: string[] }>();

  for (const { changeRequest, docs, filesTruncated } of open) {
    if (filesTruncated) {
      warnings.push({
        path: `#${changeRequest.id}`,
        message: msg("pm.review.filesTruncated", { id: changeRequest.id, max: MAX_CR_FILES }),
      });
    }
    for (const doc of docs) {
      const hit = claimed.get(doc.path);
      if (hit) hit.ids.push(changeRequest.id);
      else claimed.set(doc.path, { doc, changeRequest, ids: [changeRequest.id] });
    }
  }

  for (const [path, { ids }] of claimed) {
    if (ids.length > 1) {
      warnings.push({
        path,
        message: msg("pm.review.overlap", { ids: ids.map((id) => `#${id}`).join(", ") }),
      });
    }
  }

  const reviewOf = (cr: ChangeRequest, isNew: boolean): DocReview => ({
    changeRequestId: cr.id,
    url: cr.url,
    isNew,
    headSha: cr.headSha,
  });

  const mainPaths = new Set(main.map((d) => d.path));
  const docs: ParsedDoc[] = main.map((d) => {
    const hit = claimed.get(d.path);
    return hit ? { ...d, review: reviewOf(hit.changeRequest, false) } : d;
  });
  for (const [path, { doc, changeRequest }] of claimed) {
    if (!mainPaths.has(path)) docs.push({ ...doc, review: reviewOf(changeRequest, true) });
  }
  return { docs, warnings };
}

export function isApprovalStale(doc: ParsedDoc): boolean {
  if (doc.status !== "approved") return false;
  const review = doc.fields["x-pm-review"];
  if (review === null || typeof review !== "object" || Array.isArray(review)) return false;
  const hash = (review as Record<string, unknown>)["body-hash"];
  return typeof hash === "string" && hash !== bodyHash(doc.body);
}

export type ReviewBadge =
  | "in-review"
  | "changes-requested"
  | "approved-pending-merge"
  | "change-in-review"
  | "approval-stale"
  | "supersede-in-review"
  | "retire-in-review"
  | "restore-in-review"
  | null;

export function reviewBadge(doc: ParsedDoc): ReviewBadge {
  if (doc.review) {
    if (!doc.review.isNew) return "change-in-review";
    if (doc.status === "approved") return "approved-pending-merge";
    if (doc.status === "changes-requested") return "changes-requested";
    return "in-review";
  }
  return isApprovalStale(doc) ? "approval-stale" : null;
}

export interface ReviewRow {
  changeRequestId: string;
  docId: string;
  title: string;
  kind: string;
  badge: Exclude<ReviewBadge, null>;
  labels: string[];
  author: string;
  createdAt: string;
  updatedAt: string;
}

const SERVICE_AUTHOR_LINE = /^작성자: @([A-Za-z0-9][A-Za-z0-9-]*(?:\[bot\])?) \(GitHub App 대리 작성\)$/;

// 봇이 만든 PR의 본문 줄에서만 대리 작성 대상을 읽는다. 사람이 쓴 본문의 같은 줄은 무시한다.
export function serviceAuthorOf(cr: Pick<ChangeRequest, "byService" | "body">): string | null {
  if (!cr.byService) return null;
  // 앱은 대리 작성 줄을 항상 본문 맨 끝 단락에 붙인다. 앞쪽 내용으로 위조할 수 없게 마지막 단락만 본다.
  const last = cr.body.trimEnd().split(/\r?\n\r?\n/).at(-1) ?? "";
  return SERVICE_AUTHOR_LINE.exec(last)?.[1] ?? null;
}

const LIFECYCLE_BADGE: Record<LifecycleChange["kind"], Exclude<ReviewBadge, null>> = {
  "supersede-new": "supersede-in-review",
  supersede: "supersede-in-review",
  retire: "retire-in-review",
  restore: "restore-in-review",
};

export function reviewRowsOf(
  docs: ParsedDoc[],
  changeRequests: ChangeRequest[],
  lifecycles: Map<string, LifecycleChange> = new Map(),
): ReviewRow[] {
  const rows = docs.flatMap((doc): ReviewRow[] => {
    const review = doc.review;
    const cr = changeRequests.find((c) => c.id === review?.changeRequestId);
    const lifecycle = cr ? lifecycles.get(cr.id) : undefined;
    // 새 문서로 대체하는 PR은 새 문서 한 줄만 보여 준다.
    if (lifecycle?.kind === "supersede-new" && doc.path !== lifecycle.newPath) return [];
    const badge = lifecycle ? LIFECYCLE_BADGE[lifecycle.kind] : reviewBadge(doc);
    if (!review || !cr || !badge) return [];
    if (!cr.labels.some((l) => l === "pm:request" || l === "pm:requirement")) return [];
    const author =
      typeof doc.fields["x-pm-author"] === "string" ? doc.fields["x-pm-author"] : (serviceAuthorOf(cr) ?? cr.author);
    return [
      {
        changeRequestId: cr.id,
        docId: doc.id ?? "",
        title: doc.title ?? cr.title,
        kind: doc.id?.split("-")[0] ?? "-",
        badge,
        labels: cr.labels,
        author,
        createdAt: cr.createdAt,
        updatedAt: cr.updatedAt,
      },
    ];
  });
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
