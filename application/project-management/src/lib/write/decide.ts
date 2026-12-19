import { msg, type MessageKey, type Msg } from "@/i18n/types";
import { can } from "@/lib/pm/permissions";
import { docIdFromPath, parseDocument } from "@/lib/pm/okf";
import { bundleLink, nextDocId, newDocPath } from "@/lib/pm/ids";
import {
  TARGET_CHANGED,
  lifecycleChangeOf,
  lifecycleFieldsDiffer,
  type LifecycleChange,
  pendingLifecycleOf,
  revalidateLifecycle,
} from "@/lib/pm/lifecycle";
import { bodyHash, kstIso, setFields } from "@/lib/pm/okf-write";
import {
  VcsAuthError,
  VcsConflictError,
  VcsForbiddenError,
  VcsProtectedError,
  type ChangeRequest,
  type FileChange,
  type VcsClient,
} from "@/lib/vcs";
import {
  contentT,
  issueIdOf,
  kindOfPath,
  openChangeRequestDocs,
  permissionContext,
  targetProblem,
  type DocKind,
  type RepoState,
} from "./context";
import {
  PROTECTED_MESSAGE,
  PROTECTED_REJECT_MESSAGE,
  MULTI_DOC_MESSAGE,
  forbidden,
  invalid,
  toWriteError,
  type ResultLink,
  type WriteResult,
} from "./result";

export type Verdict = "accept" | "reject" | "approve" | "request-changes" | "close";

const RESULT: Record<Verdict, string> = {
  accept: "accepted",
  reject: "rejected",
  approve: "approved",
  "request-changes": "changes-requested",
  close: "closed",
};
const COMMIT_VERBS: Record<Verdict, MessageKey> = {
  accept: "content.verdict.accept",
  reject: "content.verdict.reject",
  approve: "content.verdict.approve",
  "request-changes": "content.verdict.requestChanges",
  close: "content.verdict.close",
};
// 병합 결과 문구에 쓰는 동사. 병합까지 가는 결정(수락·반려·승인)만 있다.
const MERGED_VERBS = {
  accept: "write.verdict.accept",
  reject: "write.verdict.reject",
  approve: "write.verdict.approve",
} as const satisfies Partial<Record<Verdict, MessageKey>>;
function mergedMessage(id: string, verdict: Verdict, note: Msg | "" = ""): Msg {
  if (!(verdict in MERGED_VERBS)) throw new Error(`verdict ${verdict} does not merge`);
  return msg("write.decide.merged", { id, verb: msg(MERGED_VERBS[verdict as keyof typeof MERGED_VERBS]), note });
}

export async function decide(
  vcs: VcsClient,
  state: RepoState,
  input: DecideInput,
): Promise<WriteResult> {
  let links: ResultLink[] = [];
  try {
    return await run(vcs, state, input, (l) => (links = l));
  } catch (e) {
    return toWriteError(e, links);
  }
}

type DecideInput = { changeRequestId: string; expectedHeadSha: string; verdict: Verdict; comment?: string };
type ParsedDocs = NonNullable<ReturnType<typeof parseDocument>>[];
type Detected = { change: LifecycleChange | null; headDocs: ParsedDocs; mainDocs: ParsedDocs; path: string };

const isFailure = (x: Detected | WriteResult): x is WriteResult => "ok" in x;
const changedDocPath = (change: LifecycleChange) => (change.kind === "supersede-new" ? change.newPath : change.oldPath);

async function detectChange(
  vcs: VcsClient,
  state: RepoState,
  cr: ChangeRequest,
  links: ResultLink[],
): Promise<Detected | WriteResult> {
  const { ref } = state;
  const docPaths = cr.changedPaths.filter((p) => p.startsWith("docs/") && p.endsWith(".md"));
  if (docPaths.length < 1 || docPaths.length > 2) return invalid(MULTI_DOC_MESSAGE, links);
  const headDocs = (
    await Promise.all(
      docPaths.map(async (p) => {
        const file = await vcs.readFile(ref, cr.headBranch, p);
        return file ? parseDocument({ path: p, content: file.content }) : null;
      }),
    )
  ).flatMap((d) => d ?? []);
  // 기존 문서는 병합된 목록에서도 기본 브랜치 내용을 유지한다.
  const mainDocs = state.docs.filter((d) => !d.review?.isNew);
  const change = lifecycleChangeOf(cr, headDocs, new Map(mainDocs.map((d) => [d.path, d])));
  if (docPaths.length === 2 && !change) return invalid(MULTI_DOC_MESSAGE, links);
  // 기본 브랜치의 옛 문서가 밖에서 바뀌어 수명 변경 요청으로 알아볼 수 없게 된 경우, 일반 수정으로 병합하지 않는다.
  if (!change) {
    const before = mainDocs.find((m) => m.path === docPaths[0]);
    const after = headDocs[0];
    if (before && after && lifecycleFieldsDiffer(before, after)) return invalid(MULTI_DOC_MESSAGE, links);
  }
  return { change, headDocs, mainDocs, path: change ? changedDocPath(change) : docPaths[0] };
}

function verdictProblem(
  state: RepoState,
  kind: DocKind,
  change: LifecycleChange | null,
  verdict: Verdict,
  comment: string | undefined,
  links: ResultLink[],
): WriteResult | null {
  const allowedVerdicts: Verdict[] = kind === "REQ" ? ["accept", "reject"] : ["approve", "request-changes"];
  if (change) allowedVerdicts.push("close");
  if (!allowedVerdicts.includes(verdict)) return invalid(msg("write.decide.wrongVerdict"), links);

  const d = can(kind === "REQ" ? "request.decide" : "requirement.decide", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason, links);
  if ((verdict === "reject" || verdict === "request-changes" || verdict === "close") && !comment) {
    return invalid(msg("write.commentRequired"), links);
  }
  return null;
}

function staleLifecycle(state: RepoState, cr: ChangeRequest, found: Detected, verdict: Verdict): Msg | null {
  const { change, headDocs, mainDocs } = found;
  if (!change || (verdict !== "accept" && verdict !== "approve")) return null;
  const newDoc = change.kind === "supersede-new" ? headDocs.find((x) => x.path === change.newPath) : undefined;
  const others = openChangeRequestDocs(state).filter((o) => o.changeRequest.id !== cr.id);
  const reason = revalidateLifecycle(change, mainDocs, newDoc, pendingLifecycleOf(others));
  return reason ? TARGET_CHANGED(reason) : null;
}

function reviewPatch(
  state: RepoState,
  cr: ChangeRequest,
  doc: { kind: DocKind; fields: Record<string, unknown>; body: string },
  opts: { verdict: Verdict; comment: string | undefined; isEditPr: boolean; at: string },
): Record<string, unknown> {
  const { verdict, comment, isEditPr, at } = opts;
  const { viewer } = state;
  const result = RESULT[verdict];
  const approving = verdict === "approve";
  const review: Record<string, unknown> = { result, by: viewer.login, at };
  if (comment) review.comment = comment;
  if (approving) review["body-hash"] = bodyHash(doc.body);
  const patch: Record<string, unknown> = { "x-pm-review": review };
  if (!isEditPr || (doc.kind !== "REQ" && approving)) patch["x-pm-status"] = result;
  if (approving) {
    if (!isEditPr) patch["x-pm-change-request"] = cr.url;
    const existing = Array.isArray(doc.fields["verified"]) ? (doc.fields["verified"] as unknown[]) : [];
    patch["verified"] = [...existing, { by: `human:${viewer.login}`, at }];
  }
  return patch;
}

// 결정은 브랜치에 기록됐으므로 병합이 막혀도 Issue에는 결과를 남긴다. 실패하면 true.
async function reportToIssue(
  vcs: VcsClient,
  state: RepoState,
  issueId: string,
  verdict: Verdict,
  comment: string | undefined,
): Promise<boolean> {
  try {
    const t = contentT(state);
    if (verdict === "accept") {
      const accepted = t.t("content.issueAccepted");
      await vcs.commentConversation(state.ref, issueId, comment ? `${accepted}\n\n${comment}` : accepted);
    } else {
      await vcs.commentConversation(state.ref, issueId, `${t.t("content.issueRejected")}\n\n${comment}`);
      await vcs.updateConversation(state.ref, issueId, { state: "closed", closeReason: "not-planned" });
    }
    return false;
  } catch (e) {
    if (e instanceof VcsAuthError) throw e;
    return true;
  }
}

async function run(
  vcs: VcsClient,
  state: RepoState,
  input: DecideInput,
  setLinks: (l: ResultLink[]) => void,
): Promise<WriteResult> {
  const { ref, repo, viewer } = state;
  const { verdict } = input;
  const cr = await vcs.getChangeRequest(ref, input.changeRequestId);
  if (cr?.state !== "open") return invalid(msg("write.notOpenCr"));
  const links = [{ label: "PR", url: cr.url }];
  setLinks(links);
  const problem = targetProblem(cr, repo.defaultBranch);
  if (problem) return invalid(problem, links);
  if (cr.headSha !== input.expectedHeadSha) throw new VcsConflictError("head moved");

  const found = await detectChange(vcs, state, cr, links);
  if (isFailure(found)) return found;
  const { change, path } = found;
  const kind = kindOfPath(path);
  if (!kind) return invalid(msg("write.decide.notRequirement"), links);
  const comment = input.comment?.trim() || undefined;
  const refused = verdictProblem(state, kind, change, verdict, comment, links);
  if (refused) return refused;
  const stale = staleLifecycle(state, cr, found, verdict);
  if (stale) return invalid(stale, links);

  const headFile = await vcs.readFile(ref, cr.headBranch, path);
  if (!headFile) return invalid(msg("write.docNotFound"), links);
  // 같은 경로가 기본 브랜치에 생겼어도 이 PR이 새로 추가한 문서면 신규 문서(번호 충돌 대상)다.
  const isEditPr = !cr.addedPaths.includes(path);
  const isSelf = cr.author.toLowerCase() === viewer.login.toLowerCase();
  const id = docIdFromPath(path) ?? kind;

  const d: DecisionCtx = { vcs, state, cr, path, kind, change, isEditPr, isSelf, id, comment, verdict, links };
  // 새 문서로 대체하는 REQ를 반려하면 병합 시 옛 문서가 폐기되므로 닫기와 같게 처리한다.
  const closing =
    verdict === "close" ||
    (isEditPr && (verdict === "reject" || verdict === "request-changes")) ||
    (change?.kind === "supersede-new" && verdict === "reject");
  if (closing) return closeDecision(d);

  if (change && isEditPr) {
    const blocked = await mergeWithProtection(vcs, state, cr, cr.headSha, isSelf, verdict);
    if (blocked) return blocked;
    return { ok: true, message: mergedMessage(id, verdict), links };
  }
  return recordDecision(d, headFile);
}

type DecisionCtx = {
  vcs: VcsClient;
  state: RepoState;
  cr: ChangeRequest;
  path: string;
  kind: DocKind;
  change: LifecycleChange | null;
  isEditPr: boolean;
  isSelf: boolean;
  id: string;
  comment: string | undefined;
  verdict: Verdict;
  links: ResultLink[];
};

async function closeDecision(d: DecisionCtx): Promise<WriteResult> {
  const { vcs, state, cr, isSelf, comment, verdict, id, links } = d;
  await vcs.reviewChangeRequest(state.ref, cr.id, { verdict: isSelf ? "comment" : "request-changes", body: comment! });
  await vcs.updateChangeRequest(state.ref, cr.id, { state: "closed" });
  const message = msg(verdict === "close" ? "write.decide.closed" : "write.decide.rejectedClosed", { id });
  return { ok: true, message, links };
}

async function recordDecision(d: DecisionCtx, headFile: { content: string; blobSha: string }): Promise<WriteResult> {
  const { vcs, state, cr, path, kind, change, isEditPr, isSelf, id, comment, verdict, links } = d;
  const { ref } = state;
  const parsed = parseDocument({ path, content: headFile.content });
  const fields = parsed?.fields ?? {};
  const at = kstIso(new Date());
  const patch = reviewPatch(state, cr, { kind, fields, body: parsed?.body ?? "" }, { verdict, comment, isEditPr, at });

  const committed = await vcs.commitFiles(ref, cr.headBranch, {
    message: contentT(state).t("content.decideCommit", { id, verb: msg(COMMIT_VERBS[verdict]) }),
    files: [{ path, content: setFields(headFile.content, patch), baseBlobSha: headFile.blobSha }],
    expectedHeadSha: cr.headSha,
  });
  if (verdict === "request-changes") {
    // 상태 커밋이 성공한 뒤에 리뷰를 남겨야 충돌 후 재시도에서 리뷰가 중복되지 않는다.
    await vcs.reviewChangeRequest(ref, cr.id, { verdict: isSelf ? "comment" : "request-changes", body: comment! });
    return { ok: true, message: msg("write.decide.changesRequested", { id }), links };
  }

  let headSha = committed.commitSha;
  let note: Msg | "" = "";
  let finalId = id;
  if (!isEditPr) {
    const moved = await renumberIfCollides(vcs, state, cr, headSha, { path, kind, fields, oldPath: change?.oldPath });
    headSha = moved.headSha;
    if (moved.newId) {
      note = msg("write.decide.renumbered", { from: id, to: moved.newId });
      finalId = moved.newId;
    }
  }

  const merged = await mergeWithProtection(vcs, state, cr, headSha, isSelf, verdict);

  const issueId = kind === "REQ" && !isEditPr ? issueIdOf(fields) : null;
  const issueFailed = issueId ? await reportToIssue(vcs, state, issueId, verdict, comment) : false;
  const issueNote = issueFailed ? msg("write.decide.issueFailed") : "";
  if (merged) {
    return { ...merged, message: msg("write.decide.blocked", { message: merged.message, note, issue: issueNote }) };
  }
  return {
    ok: true,
    message: mergedMessage(finalId, verdict, msg("write.decide.noted", { note, issue: issueNote })),
    links,
  };
}

async function mergeWithProtection(
  vcs: VcsClient,
  state: RepoState,
  cr: ChangeRequest,
  headSha: string,
  isSelf: boolean,
  verdict: Verdict,
): Promise<WriteResult | null> {
  const protectedResult: WriteResult = {
    ok: false,
    code: "protected",
    message: verdict === "reject" ? PROTECTED_REJECT_MESSAGE : PROTECTED_MESSAGE,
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
    await vcs.reviewChangeRequest(
      state.ref,
      cr.id,
      { verdict: "approve", body: contentT(state).t("content.appApproved") },
    );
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
  headSha: string,
  doc: { path: string; kind: DocKind; fields: Record<string, unknown>; oldPath?: string },
): Promise<{ headSha: string; newId?: string }> {
  const { path, kind, fields, oldPath } = doc;
  const { ref, repo } = state;
  const id = docIdFromPath(path);
  const snapshot = await vcs.readDocs(ref, repo.defaultBranch);
  if (!id || !snapshot.docs.some((d) => docIdFromPath(d.path) === id)) return { headSha };

  const paths = [
    path,
    ...snapshot.docs.map((d) => d.path),
    ...snapshot.changeRequests.flatMap((o) => o.docs.map((d) => d.path)),
  ];
  const newId = nextDocId(kind, paths);
  const title = typeof fields["title"] === "string" ? fields["title"] : "";
  const newPath = newDocPath(kind, newId, title);
  const file = await vcs.readFile(ref, cr.headBranch, path);
  if (!file) throw new Error("document could not be read");
  const files: FileChange[] = [
    { path, content: null, baseBlobSha: file.blobSha },
    { path: newPath, content: file.content, baseBlobSha: null },
  ];
  if (oldPath) {
    const old = await vcs.readFile(ref, cr.headBranch, oldPath);
    if (!old) throw new Error("document could not be read");
    files.push({
      path: oldPath,
      content: setFields(old.content, { superseded_by: bundleLink(newPath) }),
      baseBlobSha: old.blobSha,
    });
  }
  const result = await vcs.commitFiles(ref, cr.headBranch, {
    message: contentT(state).t("content.renumberCommit", { id, newId }),
    files,
    expectedHeadSha: headSha,
  });
  await vcs.updateChangeRequest(ref, cr.id, { title: cr.title.replace(`[${id}]`, `[${newId}]`) });
  const issueId = kind === "REQ" ? issueIdOf(fields) : null;
  if (issueId) {
    const body = parseDocument({ path: newPath, content: file.content })?.body ?? "";
    const requestedBy = fields["x-pm-requested-by"];
    const t = contentT(state);
    const requestedLine =
      typeof requestedBy === "string" && requestedBy ? t.t("content.issueRequestedBy", { name: requestedBy }) : "";
    const by = requestedLine ? `\n${requestedLine}` : "";
    const issueBody =
      `${body.trim().slice(0, 200)}\n\n${t.t("content.issueDoc", { path: newPath })}${by}\nPR: ${cr.url}`;
    await vcs.updateConversation(ref, issueId, { title: `[${newId}] ${title}`, body: issueBody });
  }
  return { headSha: result.commitSha, newId };
}
