import { reviewBadge, type ReviewBadge } from "@/lib/pm/review";
import type { RepoState } from "./context";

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

// "검토 중" 목록과 사이드바 개수가 같은 기준을 쓰도록 한 곳에서 만든다.
export function buildReviewRows(state: RepoState): ReviewRow[] {
  const rows = state.docs.flatMap((doc): ReviewRow[] => {
    const review = doc.review;
    const cr = state.changeRequests.find((c) => c.changeRequest.id === review?.changeRequestId)?.changeRequest;
    const badge = reviewBadge(doc);
    if (!review || !cr || !badge) return [];
    if (!cr.labels.some((l) => l === "pm:request" || l === "pm:requirement")) return [];
    const author = typeof doc.fields["x-pm-author"] === "string" ? doc.fields["x-pm-author"] : cr.author;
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
