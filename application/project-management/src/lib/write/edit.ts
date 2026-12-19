import { msg } from "@/i18n/types";
import { LIFECYCLE_MESSAGES, isRetired, lifecycleChanges } from "@/lib/pm/lifecycle";
import { can } from "@/lib/pm/permissions";
import { parseDocument } from "@/lib/pm/okf";
import { replaceBody, setFields } from "@/lib/pm/okf-write";
import { VcsChangeRequestPartialError, VcsConflictError, VcsServiceUnavailableError, createServiceVcsClient, type ChangeRequest, type VcsClient } from "@/lib/vcs";
import {
  discardBranch,
  branchLink,
  branchName,
  contentT,
  kindOfPath,
  openChangeRequestDocs,
  permissionContext,
  reviewPath,
  targetProblem,
  validateTitleBody,
  type RepoState,
} from "./context";
import { proxyAuthorLine } from "@/lib/pm/markers";
import {
  PARTIAL_MESSAGE,
  LOCKED_MESSAGE,
  SERVICE_TOKEN_MESSAGE,
  coAuthorTrailer,
  forbidden,
  invalid,
  toWriteError,
  type ResultLink,
  type WriteDeps,
  type WriteResult,
} from "./result";

function editedAuthor(state: RepoState, path: string, changeRequestId: string | undefined, mergedField: unknown) {
  if (!changeRequestId) return typeof mergedField === "string" ? mergedField : undefined;
  const raw = state.changeRequests.find((c) => c.changeRequest.id === changeRequestId)?.docs.find((d) => d.path === path);
  const field = raw ? parseDocument(raw)?.fields["x-pm-author"] : undefined;
  return typeof field === "string" ? field : undefined;
}

export async function editDocument(
  user: VcsClient,
  state: RepoState,
  input: { path: string; baseBlobSha: string; body: string; title: string; changeRequestId?: string },
  deps: WriteDeps = {},
): Promise<WriteResult> {
  const { ref, repo, viewer } = state;
  const kind = kindOfPath(input.path);
  const doc = state.docs.find((d) => d.path === input.path);
  if (!kind || !doc) return invalid(msg("write.docNotFound"));
  // 작성자 예외는 "검토 중인 자기 REQ"에만: 열린 변경 요청이 새로 추가한 문서일 때.
  // 변경 요청 없이 수정하면 기본 브랜치의 문서를 고친다. PR에만 있는 문서는 토큰을 받기 전에 거절한다.
  if (!input.changeRequestId && doc.review?.isNew) return invalid(msg("write.docNotFound"));
  // 대체·폐기·되살리기 변경 요청이 열려 있는 옛 문서를 일반 수정으로 바꾸면 병합 때 재검증이 사라진다.
  const lifecycle = [...lifecycleChanges(state.docs.filter((d) => !d.review?.isNew), openChangeRequestDocs(state))];
  const locker = lifecycle.find(([, change]) => change.oldPath === input.path);
  if (locker) return invalid(LOCKED_MESSAGE(locker[0]));
  const authorField = doc.fields["x-pm-author"];
  const underReview = doc.review?.isNew === true && doc.review.changeRequestId === input.changeRequestId;
  const author = underReview && typeof authorField === "string" ? authorField : undefined;
  // 대리 수정의 본인 판단은 실제로 고칠 문서(PR 브랜치 또는 기본 브랜치)의 작성자로 한다.
  const docAuthor = editedAuthor(state, input.path, input.changeRequestId, authorField);
  const d = can(kind === "REQ" ? "request.edit" : "requirement.edit", permissionContext(state, author, docAuthor));
  if (!d.allowed) return forbidden(d.reason);
  const title = input.title.trim();
  const problem = validateTitleBody(title, input.body);
  if (problem) return invalid(problem);

  // 변경 요청 검증은 사용자 토큰으로 읽는다. 서비스 토큰은 모든 검증을 통과한 뒤에만 받고, 이후 모든 호스팅 호출은 이 클라이언트로 한다.
  let cr: ChangeRequest | null = null;
  if (input.changeRequestId) {
    try {
      cr = await user.getChangeRequest(ref, input.changeRequestId);
    } catch (e) {
      return toWriteError(e);
    }
    if (!cr || cr.state !== "open") return invalid(msg("write.notOpenCr"));
    const crProblem = targetProblem(cr, repo.defaultBranch);
    if (crProblem) return invalid(crProblem);
    if (!cr.changedPaths.includes(input.path)) return invalid(msg("write.docNotInCr"));
  }

  const delegated = d.via === "service";
  let vcs = user;
  if (delegated) {
    try {
      vcs = await (deps.serviceClient ?? createServiceVcsClient)(ref);
    } catch (e) {
      console.error("service client unavailable", e instanceof VcsServiceUnavailableError ? e.message : e instanceof Error ? e.name : "error");
      return forbidden(SERVICE_TOKEN_MESSAGE);
    }
  }
  const trailer = (message: string) => (delegated ? `${message}${coAuthorTrailer(viewer)}` : message);

  let links: ResultLink[] = [];
  let newBranch: string | null = null;
  try {
    let branch: string;
    let existingId: string | undefined;
    if (cr) {
      branch = cr.headBranch;
      existingId = cr.id;
      links = [{ label: "PR", url: cr.url }];
    } else {
      branch = repo.defaultBranch;
    }
    const file = await vcs.readFile(ref, branch, input.path);
    if (!file) return invalid(msg("write.docNotFound"));
    const current = parseDocument({ path: input.path, content: file.content });
    if (current && isRetired(current)) return invalid(LIFECYCLE_MESSAGES.alreadyRetired);
    // 새 브랜치를 만들기 전에 기준이 낡았는지 확인해 고아 브랜치를 남기지 않는다.
    if (file.blobSha !== input.baseBlobSha) throw new VcsConflictError("base blob changed");
    const content = setFields(replaceBody(file.content, input.body), {
      title,
      ...(kind === "REQ" ? {} : { "x-pm-status": "in-review" }),
    });
    const files = [{ path: input.path, content, baseBlobSha: input.baseBlobSha }];
    const id = doc.id ?? kind;
    const t = contentT(state);

    if (existingId) {
      await vcs.commitFiles(ref, branch, { message: trailer(t.t("content.docEditCommit", { id })), files });
      return { ok: true, message: msg("write.edit.saved", { id }), links, redirectTo: reviewPath(ref, existingId) };
    }

    const head = await vcs.getBranchHead(ref, repo.defaultBranch);
    if (!head) return invalid(msg("write.noDefaultBranch"));
    const label = kind === "REQ" ? "pm:request" : "pm:requirement";
    await vcs.ensureLabels(ref, [label]);
    branch = branchName(id);
    await vcs.createBranch(ref, branch, head);
    newBranch = branch;
    links = [branchLink(ref, branch)];
    await vcs.commitFiles(ref, branch, { message: trailer(t.t("content.docEditCommit", { id })), files });
    const issue = doc.fields["x-pm-issue"];
    const pr = await vcs.createChangeRequest(ref, {
      head: branch,
      base: repo.defaultBranch,
      title: t.t("content.editPrTitle", { id, title }),
      body: [typeof issue === "string" ? `Refs ${issue.replace(/\s+/g, " ").trim()}` : "", delegated ? proxyAuthorLine(state.locale, viewer.login) : ""]
        .filter(Boolean)
        .join("\n\n"),
      labels: [label],
    });
    return { ok: true, message: msg("write.edit.requested", { id }), links: [{ label: "PR", url: pr.url }], redirectTo: reviewPath(ref, pr.id) };
  } catch (e) {
    if (e instanceof VcsChangeRequestPartialError) {
      console.error("editDocument partial failure", e);
      return {
        ok: false,
        code: "partial",
        message: PARTIAL_MESSAGE(msg("write.what.editRequest")),
        links: [{ label: "PR", url: e.changeRequest.url }],
      };
    }
    if (newBranch) {
      await discardBranch(vcs, ref, newBranch, repo.defaultBranch);
      links = [];
    }
    return toWriteError(e, links, delegated);
  }
}
