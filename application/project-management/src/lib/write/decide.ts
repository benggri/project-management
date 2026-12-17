import { can } from "@/lib/pm/permissions";
import { docIdFromPath, parseDocument } from "@/lib/pm/okf";
import { nextDocId, newDocPath } from "@/lib/pm/ids";
import { bodyHash, kstIso, setFields } from "@/lib/pm/okf-write";
import {
  VcsAuthError,
  VcsConflictError,
  VcsForbiddenError,
  VcsProtectedError,
  type ChangeRequest,
  type VcsClient,
} from "@/lib/vcs";
import { issueIdOf, kindOfPath, permissionContext, type DocKind, type RepoState } from "./context";
import {
  PROTECTED_MESSAGE,
  MULTI_DOC_MESSAGE,
  forbidden,
  invalid,
  toWriteError,
  type ResultLink,
  type WriteResult,
} from "./result";

export type Verdict = "accept" | "reject" | "approve" | "request-changes";

const RESULT: Record<Verdict, string> = {
  accept: "accepted",
  reject: "rejected",
  approve: "approved",
  "request-changes": "changes-requested",
};
const VERBS: Record<Verdict, string> = {
  accept: "수락",
  reject: "반려",
  approve: "승인",
  "request-changes": "수정 요청",
};

export async function decide(
  vcs: VcsClient,
  state: RepoState,
  input: { changeRequestId: string; expectedHeadSha: string; verdict: Verdict; comment?: string },
): Promise<WriteResult> {
  let links: ResultLink[] = [];
  try {
    return await run(vcs, state, input, (l) => (links = l));
  } catch (e) {
    return toWriteError(e, links);
  }
}

async function run(
  vcs: VcsClient,
  state: RepoState,
  input: { changeRequestId: string; expectedHeadSha: string; verdict: Verdict; comment?: string },
  setLinks: (l: ResultLink[]) => void,
): Promise<WriteResult> {
  const { ref, repo, viewer } = state;
  const { verdict } = input;
  const cr = await vcs.getChangeRequest(ref, input.changeRequestId);
  if (!cr || cr.state !== "open") return invalid("열려 있는 변경 요청이 아닙니다");
  const links = [{ label: "PR", url: cr.url }];
  setLinks(links);
  if (cr.headSha !== input.expectedHeadSha) throw new VcsConflictError("head moved");

  const docPaths = cr.changedPaths.filter((p) => p.startsWith("docs/") && p.endsWith(".md"));
  if (docPaths.length !== 1) return invalid(MULTI_DOC_MESSAGE, links);
  const path = docPaths[0];
  const kind = kindOfPath(path);
  if (!kind) return invalid("요구사항 문서(REQ·FR·NFR)만 결정할 수 있습니다", links);
  const allowedVerdicts: Verdict[] = kind === "REQ" ? ["accept", "reject"] : ["approve", "request-changes"];
  if (!allowedVerdicts.includes(verdict)) return invalid("문서 유형에 맞지 않는 결정입니다", links);

  const d = can(kind === "REQ" ? "request.decide" : "requirement.decide", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason, links);
  const comment = input.comment?.trim() || undefined;
  if ((verdict === "reject" || verdict === "request-changes") && !comment) return invalid("의견을 입력하세요", links);

  const headFile = await vcs.readFile(ref, cr.headBranch, path);
  if (!headFile) return invalid("문서를 찾을 수 없습니다", links);
  const isEditPr = (await vcs.readFile(ref, repo.defaultBranch, path)) !== null;
  const isSelf = cr.author.toLowerCase() === viewer.login.toLowerCase();
  const id = docIdFromPath(path) ?? kind;

  if (isEditPr && (verdict === "reject" || verdict === "request-changes")) {
    await vcs.reviewChangeRequest(ref, cr.id, { verdict: isSelf ? "comment" : "request-changes", body: comment! });
    await vcs.updateChangeRequest(ref, cr.id, { state: "closed" });
    return { ok: true, message: `${id} 변경을 반려하고 변경 요청을 닫았습니다`, links };
  }

  const parsed = parseDocument({ path, content: headFile.content });
  const fields = parsed?.fields ?? {};
  const at = kstIso(new Date());
  const result = RESULT[verdict];
  const approving = verdict === "approve";
  const review: Record<string, unknown> = { result, by: viewer.login, at };
  if (comment) review.comment = comment;
  if (approving) review["body-hash"] = bodyHash(parsed?.body ?? "");
  const patch: Record<string, unknown> = { "x-pm-review": review };
  if (!isEditPr || (kind !== "REQ" && approving)) patch["x-pm-status"] = result;
  if (approving) {
    if (!isEditPr) patch["x-pm-change-request"] = cr.url;
    const existing = Array.isArray(fields["verified"]) ? (fields["verified"] as unknown[]) : [];
    patch["verified"] = [...existing, { by: `human:${viewer.login}`, at }];
  }

  if (verdict === "request-changes") {
    await vcs.reviewChangeRequest(ref, cr.id, { verdict: isSelf ? "comment" : "request-changes", body: comment! });
  }
  const committed = await vcs.commitFiles(ref, cr.headBranch, {
    message: `docs: ${id} ${VERBS[verdict]}`,
    files: [{ path, content: setFields(headFile.content, patch), baseBlobSha: headFile.blobSha }],
    expectedHeadSha: cr.headSha,
  });
  if (verdict === "request-changes") {
    return { ok: true, message: `${id} 수정을 요청했습니다`, links };
  }

  let headSha = committed.commitSha;
  let note = "";
  let finalId = id;
  if (!isEditPr) {
    const moved = await renumberIfCollides(vcs, state, cr, path, kind, headSha, fields);
    headSha = moved.headSha;
    if (moved.newId) {
      note = ` 번호가 ${id}에서 ${moved.newId}로 바뀌었습니다.`;
      finalId = moved.newId;
    }
  }

  const merged = await mergeWithProtection(vcs, state, cr, headSha, isSelf);
  if (merged) return merged;

  let message = `${finalId} 문서를 ${VERBS[verdict]}하고 병합했습니다.${note}`;
  const issueId = kind === "REQ" && !isEditPr ? issueIdOf(fields) : null;
  if (issueId) {
    try {
      if (verdict === "accept") {
        await vcs.commentConversation(ref, issueId, comment ? `수락됨\n\n${comment}` : "수락됨");
      } else {
        await vcs.commentConversation(ref, issueId, `반려됨\n\n${comment}`);
        await vcs.updateConversation(ref, issueId, { state: "closed", closeReason: "not-planned" });
      }
    } catch (e) {
      if (e instanceof VcsAuthError) throw e;
      message += " (Issue 갱신은 실패했습니다)";
    }
  }
  return { ok: true, message, links };
}

async function mergeWithProtection(
  vcs: VcsClient,
  state: RepoState,
  cr: ChangeRequest,
  headSha: string,
  isSelf: boolean,
): Promise<WriteResult | null> {
  const protectedResult: WriteResult = {
    ok: false,
    code: "protected",
    message: PROTECTED_MESSAGE,
    links: [{ label: "PR", url: cr.url }],
  };
  try {
    await vcs.mergeChangeRequest(state.ref, cr.id, { expectedHeadSha: headSha });
    return null;
  } catch (e) {
    if (!(e instanceof VcsProtectedError)) throw e;
  }
  // GitHub는 자기 PR 승인을 막으므로 작성자 본인이면 승인 리뷰 없이 안내한다.
  if (isSelf) return protectedResult;
  try {
    await vcs.reviewChangeRequest(state.ref, cr.id, { verdict: "approve", body: "앱에서 승인했습니다" });
    await vcs.mergeChangeRequest(state.ref, cr.id, { expectedHeadSha: headSha });
    return null;
  } catch (e) {
    if (e instanceof VcsProtectedError || e instanceof VcsForbiddenError) return protectedResult;
    throw e;
  }
}

async function renumberIfCollides(
  vcs: VcsClient,
  state: RepoState,
  cr: ChangeRequest,
  path: string,
  kind: DocKind,
  headSha: string,
  fields: Record<string, unknown>,
): Promise<{ headSha: string; newId?: string }> {
  const { ref, repo } = state;
  const id = docIdFromPath(path);
  const snapshot = await vcs.readDocs(ref, repo.defaultBranch);
  if (!id || !snapshot.docs.some((d) => d.path !== path && docIdFromPath(d.path) === id)) return { headSha };

  const paths = [
    path,
    ...snapshot.docs.map((d) => d.path),
    ...snapshot.changeRequests.flatMap((o) => o.docs.map((d) => d.path)),
  ];
  const newId = nextDocId(kind, paths);
  const title = typeof fields["title"] === "string" ? fields["title"] : "";
  const newPath = newDocPath(kind, newId, title);
  const file = await vcs.readFile(ref, cr.headBranch, path);
  if (!file) throw new Error("문서를 읽을 수 없습니다");
  const result = await vcs.commitFiles(ref, cr.headBranch, {
    message: `docs: ${id} → ${newId} 번호 변경`,
    files: [
      { path, content: null, baseBlobSha: file.blobSha },
      { path: newPath, content: file.content, baseBlobSha: null },
    ],
    expectedHeadSha: headSha,
  });
  await vcs.updateChangeRequest(ref, cr.id, { title: cr.title.replace(`[${id}]`, `[${newId}]`) });
  const issueId = kind === "REQ" ? issueIdOf(fields) : null;
  if (issueId) await vcs.updateConversation(ref, issueId, { title: `[${newId}] ${title}` });
  return { headSha: result.commitSha, newId };
}
