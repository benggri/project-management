import { parseDocument } from "@/lib/pm/okf";
import { lifecycleChanges } from "@/lib/pm/lifecycle";
import { reviewRowsOf, type ReviewRow } from "@/lib/pm/review";
import type { RepoState } from "./context";

export type { ReviewRow };

// "검토 중" 목록과 사이드바 개수가 같은 기준을 쓰도록 한 곳에서 만든다.
export function buildReviewRows(state: RepoState): ReviewRow[] {
  const open = state.changeRequests.map((c) => ({
    changeRequest: c.changeRequest,
    docs: c.docs.flatMap((raw) => parseDocument(raw) ?? []),
  }));
  const main = state.docs.filter((d) => !d.review?.isNew);
  return reviewRowsOf(
    state.docs,
    open.map((o) => o.changeRequest),
    lifecycleChanges(main, open),
  );
}
