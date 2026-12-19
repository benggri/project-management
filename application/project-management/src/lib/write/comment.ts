import { msg } from "@/i18n/types";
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
  if (!body) return invalid(msg("write.commentRequired"));
  try {
    await vcs.reviewChangeRequest(state.ref, input.changeRequestId, { verdict: "comment", body });
    return { ok: true, message: msg("write.commentPosted"), links: [] };
  } catch (e) {
    if (e instanceof VcsForbiddenError) return forbidden(msg("write.commentForbidden"));
    return toWriteError(e);
  }
}
