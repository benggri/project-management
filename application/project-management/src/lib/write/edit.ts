import { msg } from "@/i18n/types";
import { LIFECYCLE_MESSAGES, isRetired, lifecycleChanges } from "@/lib/pm/lifecycle";
import { can } from "@/lib/pm/permissions";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { replaceBody, setFields } from "@/lib/pm/okf-write";
import {
  VcsChangeRequestPartialError,
  VcsConflictError,
  type ChangeRequest,
  type RepoRef,
  type VcsClient,
} from "@/lib/vcs";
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
  type DocKind,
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
  serviceClientOrNull,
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

type EditInput = { path: string; baseBlobSha: string; body: string; title: string; changeRequestId?: string };

function editPermission(
  state: RepoState,
  input: EditInput,
): { kind: DocKind; doc: ParsedDoc; title: string; via: "user" | "service" } | WriteResult {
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
  return { kind, doc, title, via: d.via };
}

// 변경 요청 검증은 사용자 토큰으로 읽는다.
async function openTargetChangeRequest(
  user: VcsClient,
  state: RepoState,
  input: EditInput,
): Promise<ChangeRequest | null | WriteResult> {
  if (!input.changeRequestId) return null;
  let cr: ChangeRequest | null;
  try {
    cr = await user.getChangeRequest(state.ref, input.changeRequestId);
  } catch (e) {
    return toWriteError(e);
  }
  if (cr?.state !== "open") return invalid(msg("write.notOpenCr"));
  const crProblem = targetProblem(cr, state.repo.defaultBranch);
  if (crProblem) return invalid(crProblem);
  if (!cr.changedPaths.includes(input.path)) return invalid(msg("write.docNotInCr"));
  return cr;
}

function editedContent(source: string, body: string, title: string, kind: DocKind): string {
  const statusPatch = kind === "REQ" ? {} : { "x-pm-status": "in-review" };
  return setFields(replaceBody(source, body), { title, ...statusPatch });
}

function requestBody(issue: unknown, proxyLine: string): string {
  const refs = typeof issue === "string" ? `Refs ${issue.replace(/\s+/g, " ").trim()}` : "";
  return [refs, proxyLine].filter(Boolean).join("\n\n");
}

function partialEditFailure(e: VcsChangeRequestPartialError): WriteResult {
  console.error("editDocument partial failure", e);
  return {
    ok: false,
    code: "partial",
    message: PARTIAL_MESSAGE(msg("write.what.editRequest")),
    links: [{ label: "PR", url: e.changeRequest.url }],
  };
}

const isResult = (x: unknown): x is WriteResult => typeof x === "object" && x !== null && "ok" in x;

// 새 브랜치를 만들기 전에 기준이 낡았는지 확인해 고아 브랜치를 남기지 않는다.
async function readEditTarget(vcs: VcsClient, ref: RepoRef, branch: string, input: EditInput) {
  const file = await vcs.readFile(ref, branch, input.path);
  if (!file) return invalid(msg("write.docNotFound"));
  const current = parseDocument({ path: input.path, content: file.content });
  if (current && isRetired(current)) return invalid(LIFECYCLE_MESSAGES.alreadyRetired);
  if (file.blobSha !== input.baseBlobSha) throw new VcsConflictError("base blob changed");
  return file;
}

const actingClient = (user: VcsClient, delegated: boolean, ref: RepoRef, deps: WriteDeps) =>
  delegated ? serviceClientOrNull(ref, deps) : user;

const withTrailer = (message: string, delegated: boolean, viewer: Parameters<typeof coAuthorTrailer>[0]) =>
  delegated ? `${message}${coAuthorTrailer(viewer)}` : message;

export async function editDocument(
  user: VcsClient,
  state: RepoState,
  input: EditInput,
  deps: WriteDeps = {},
): Promise<WriteResult> {
  const { ref, repo, viewer } = state;
  const allowed = editPermission(state, input);
  if ("ok" in allowed) return allowed;
  const { kind, doc, title } = allowed;

  // 서비스 토큰은 모든 검증을 통과한 뒤에만 받고, 이후 모든 호스팅 호출은 이 클라이언트로 한다.
  const cr = await openTargetChangeRequest(user, state, input);
  if (isResult(cr)) return cr;

  const delegated = allowed.via === "service";
  const vcs = await actingClient(user, delegated, ref, deps);
  if (!vcs) return forbidden(SERVICE_TOKEN_MESSAGE);
  const trailer = (message: string) => withTrailer(message, delegated, viewer);

  let links: ResultLink[] = cr ? [{ label: "PR", url: cr.url }] : [];
  let newBranch: string | null = null;
  const startBranch = cr ? cr.headBranch : repo.defaultBranch;
  const existingId = cr?.id;
  const id = doc.id ?? kind;
  const label = kind === "REQ" ? "pm:request" : "pm:requirement";
  const authorLine = delegated ? proxyAuthorLine(state.locale, viewer.login) : "";
  try {
    let branch = startBranch;
    const file = await readEditTarget(vcs, ref, branch, input);
    if (isResult(file)) return file;
    const content = editedContent(file.content, input.body, title, kind);
    const files = [{ path: input.path, content, baseBlobSha: input.baseBlobSha }];
    const t = contentT(state);

    if (existingId) {
      await vcs.commitFiles(ref, branch, { message: trailer(t.t("content.docEditCommit", { id })), files });
      return { ok: true, message: msg("write.edit.saved", { id }), links, redirectTo: reviewPath(ref, existingId) };
    }

    const head = await vcs.getBranchHead(ref, repo.defaultBranch);
    if (!head) return invalid(msg("write.noDefaultBranch"));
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
      body: requestBody(issue, authorLine),
      labels: [label],
    });
    return {
      ok: true,
      message: msg("write.edit.requested", { id }),
      links: [{ label: "PR", url: pr.url }],
      redirectTo: reviewPath(ref, pr.id),
    };
  } catch (e) {
    if (e instanceof VcsChangeRequestPartialError) return partialEditFailure(e);
    if (newBranch) {
      await discardBranch(vcs, ref, newBranch, repo.defaultBranch);
      links = [];
    }
    return toWriteError(e, links, delegated);
  }
}
