import { can } from "@/lib/pm/permissions";
import { VcsForbiddenError, type VcsClient } from "@/lib/vcs";
import { issueIdOf, permissionContext, type RepoState } from "./context";
import { INVALID_REQUEST_MESSAGE, forbidden, invalid, toWriteError, type WriteResult } from "./result";

export const CONVERSATION_TYPES: readonly string[] = ["requirement", "functional-requirement", "non-functional-requirement"];

export async function commentOnConversation(
  vcs: VcsClient,
  state: RepoState,
  input: { path: string; body: string },
): Promise<WriteResult> {
  const d = can("review.comment", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason);
  const body = input.body.trim();
  if (!body) return invalid("의견을 입력하세요");
  const doc = state.docs.find((x) => x.path === input.path);
  const issueId = doc && CONVERSATION_TYPES.includes(doc.type) && !doc.review ? issueIdOf(doc.fields) : null;
  if (!issueId) return invalid(INVALID_REQUEST_MESSAGE);
  try {
    await vcs.commentConversation(state.ref, issueId, body);
    return { ok: true, message: "의견을 남겼습니다", links: [] };
  } catch (e) {
    if (e instanceof VcsForbiddenError) return forbidden("권한이 없어 의견을 남길 수 없습니다");
    return toWriteError(e);
  }
}
