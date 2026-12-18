import { reviewRowsOf, type ReviewRow } from "@/lib/pm/review";
import type { RepoState } from "./context";

export type { ReviewRow };

// "검토 중" 목록과 사이드바 개수가 같은 기준을 쓰도록 한 곳에서 만든다.
export function buildReviewRows(state: RepoState): ReviewRow[] {
  return reviewRowsOf(
    state.docs,
    state.changeRequests.map((c) => c.changeRequest),
  );
}
