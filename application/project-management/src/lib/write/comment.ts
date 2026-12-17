import { can } from "@/lib/pm/permissions";
import { VcsForbiddenError, type VcsClient } from "@/lib/vcs";
import { permissionContext, type RepoState } from "./context";
import { forbidden, invalid, toWriteError, type WriteResult } from "./result";

export async function commentOnReview(
  vcs: VcsClient,
  state: RepoState,
  input: { changeRequestId: string; body: string },
): Promise<WriteResult> {
  const d = can("review.comment", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason);
  const body = input.body.trim();
  if (!body) return invalid("의견을 입력하세요");
  try {
    await vcs.reviewChangeRequest(state.ref, input.changeRequestId, { verdict: "comment", body });
    return { ok: true, message: "의견을 남겼습니다", links: [] };
  } catch (e) {
    if (e instanceof VcsForbiddenError) return forbidden("권한이 없어 의견을 남길 수 없습니다");
    return toWriteError(e);
  }
}
