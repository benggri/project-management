import { msg } from "@/i18n/types";
import { CONVERSATION_TYPES } from "@/lib/pm/conversation";
import { can } from "@/lib/pm/permissions";
import { VcsAuthError, VcsForbiddenError, type RepoRef, type VcsClient } from "@/lib/vcs";
import { issueIdOf, permissionContext, type RepoState } from "./context";
import { INVALID_REQUEST_MESSAGE, forbidden, invalid, toWriteError, type WriteResult } from "./result";

// 댓글을 못 읽어도 문서 상세는 보여야 한다. 인증 만료만 그대로 올린다.
export async function loadConversation(
  vcs: VcsClient,
  ref: RepoRef,
  issueId: string,
): Promise<{ entries: { author: string; body: string; at: string }[]; failed: boolean }> {
  try {
    return { entries: await vcs.listConversationComments(ref, issueId), failed: false };
  } catch (e) {
    if (e instanceof VcsAuthError) throw e;
    return { entries: [], failed: true };
  }
}

export async function commentOnConversation(
  vcs: VcsClient,
  state: RepoState,
  input: { path: string; body: string },
): Promise<WriteResult> {
  const d = can("review.comment", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason);
  const body = input.body.trim();
  if (!body) return invalid(msg("write.commentRequired"));
  const doc = state.docs.find((x) => x.path === input.path);
  const issueId = doc && CONVERSATION_TYPES.includes(doc.type) && !doc.review ? issueIdOf(doc.fields) : null;
  if (!issueId) return invalid(INVALID_REQUEST_MESSAGE);
  try {
    await vcs.commentConversation(state.ref, issueId, body);
    return { ok: true, message: msg("write.commentPosted"), links: [] };
  } catch (e) {
    if (e instanceof VcsForbiddenError) return forbidden(msg("write.commentForbidden"));
    return toWriteError(e);
  }
}
