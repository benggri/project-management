import { msg } from "@/i18n/types";
import { proxyAuthorLine } from "@/lib/pm/markers";
import { can } from "@/lib/pm/permissions";
import { createDocument, setFields } from "@/lib/pm/okf-write";
import { nextDocId, newDocPath } from "@/lib/pm/ids";
import { VcsAuthError, VcsChangeRequestPartialError, VcsConflictError, type VcsClient } from "@/lib/vcs";
import { withNumberingRetry } from "./direct";
import {
  branchLink,
  branchName,
  contentT,
  discardBranch,
  permissionContext,
  reviewPath,
  validateTitleBody,
  type RepoState,
} from "./context";
import {
  FAILED_MESSAGE,
  PARTIAL_MESSAGE,
  SERVICE_TOKEN_MESSAGE,
  coAuthorTrailer,
  forbidden,
  serviceClientOrNull,
  invalid,
  toWriteError,
  type ResultLink,
  type WriteDeps,
  type WriteResult,
} from "./result";

type RequestCtx = {
  vcs: VcsClient;
  state: RepoState;
  delegated: boolean;
  trailer: (message: string) => string;
  title: string;
  body: string;
  requestedBy: string | undefined;
};
type Draft = { id: string; path: string; branch: string; content: string };

function checkRequest(
  state: RepoState,
  input: { title: string; body: string; requestedBy?: string },
): { delegated: boolean; title: string; requestedBy: string | undefined } | WriteResult {
  const ctx = permissionContext(state);
  const proxy = input.requestedBy !== undefined;
  let delegated = false;
  for (const action of proxy ? (["request.create", "request.proxy"] as const) : (["request.create"] as const)) {
    const d = can(action, ctx);
    if (!d.allowed) return forbidden(d.reason);
    if (d.via === "service") delegated = true;
  }
  const title = input.title.trim();
  const problem = validateTitleBody(title, input.body);
  if (problem) return invalid(problem);
  const requestedBy = input.requestedBy?.trim();
  if (proxy && !requestedBy) return invalid(msg("write.request.proxyNeedsRequester"));
  return { delegated, title, requestedBy };
}

async function createRequestBranch(c: RequestCtx, created: ResultLink[]): Promise<Draft | WriteResult> {
  const { vcs, state, delegated, trailer, title } = c;
  const { ref, repo, viewer } = state;
  const t = contentT(state);
  const draft: Draft = { id: "", path: "", branch: "", content: "" };
  try {
    await vcs.ensureLabels(ref, ["pm:request"]);
    const head = await vcs.getBranchHead(ref, repo.defaultBranch);
    if (!head) return invalid(msg("write.noDefaultBranch"));
    const used = [...state.allDocPaths];
    await withNumberingRetry(async () => {
      created.length = 0;
      draft.id = nextDocId("REQ", used);
      draft.path = newDocPath("REQ", draft.id, title);
      draft.branch = branchName(draft.id);
      draft.content = createDocument(
        [
          ["type", "requirement"],
          ["title", title],
          ["x-pm-status", "draft"],
          ["x-pm-author", viewer.login],
          ["x-pm-requested-by", c.requestedBy],
        ],
        c.body,
      );
      const { id, path, branch, content } = draft;
      try {
        // 이미 존재하는 경로는 브랜치를 만들기 전에 걸러 고아 브랜치를 남기지 않는다.
        if (await vcs.readFile(ref, repo.defaultBranch, path)) throw new VcsConflictError("path exists");
        await vcs.createBranch(ref, branch, head);
        created.push(branchLink(ref, branch));
        await vcs.commitFiles(
          ref,
          branch,
          { message: trailer(t.t("content.requestCommit", { id })), files: [{ path, content, baseBlobSha: null }] },
        );
      } catch (e) {
        if (created.length > 0) {
          await discardBranch(vcs, ref, branch, repo.defaultBranch);
          created.length = 0;
        }
        throw e;
      }
    }, { isConflict: (e) => e instanceof VcsConflictError, onRetry: () => used.push(draft.path) });
  } catch (e) {
    return toWriteError(e, created, delegated);
  }
  return draft;
}

async function openRequestIssueAndPr(c: RequestCtx, draft: Draft, created: ResultLink[]): Promise<WriteResult> {
  const { vcs, state, delegated, trailer, title, requestedBy } = c;
  const { ref, repo, viewer } = state;
  const { id, path, branch, content } = draft;
  const t = contentT(state);
  const authorLine = delegated ? proxyAuthorLine(state.locale, viewer.login) : null;
  const flags = { pr: false, issue: false };
  try {
    const summary = c.body.slice(0, 200);
    const by = requestedBy ? `\n${t.t("content.issueRequestedBy", { name: requestedBy })}` : "";
    const issueBody = `${summary}\n\n${t.t("content.issueDoc", { path })}${by}`;
    const withAuthor = (text: string) => (authorLine ? `${text}\n\n${authorLine}` : text);
    const issue = await vcs.createConversation(ref, { title: `[${id}] ${title}`, body: withAuthor(issueBody), labels: ["pm:request"] });
    flags.issue = true;
    created.push({ label: "Issue", url: issue.url });
    const file = await vcs.readFile(ref, branch, path);
    if (!file) throw new Error("committed document could not be read");
    await vcs.commitFiles(ref, branch, {
      message: trailer(t.t("content.issueLinkCommit", { id })),
      files: [{ path, content: setFields(content, { "x-pm-issue": issue.url }), baseBlobSha: file.blobSha }],
    });
    const pr = await vcs.createChangeRequest(ref, {
      head: branch,
      base: repo.defaultBranch,
      title: `[${id}] ${title}`,
      body: withAuthor(`Refs ${issue.url}`),
      labels: ["pm:request"],
    });
    flags.pr = true;
    created.push({ label: "PR", url: pr.url });
    await vcs.updateConversation(ref, issue.id, { body: withAuthor(`${issueBody}\nPR: ${pr.url}`) });
    return {
      ok: true,
      message: msg("write.request.registered", { id }),
      links: [created[2], created[1]],
      redirectTo: reviewPath(ref, pr.id),
    };
  } catch (e) {
    return requestFailure(c, draft, created, e, flags);
  }
}

async function requestFailure(
  c: RequestCtx,
  draft: Draft,
  created: ResultLink[],
  e: unknown,
  flags: { pr: boolean; issue: boolean },
): Promise<WriteResult> {
  const { vcs, state, delegated } = c;
  const { id, branch } = draft;
  if (e instanceof VcsAuthError && !delegated) throw e;
  console.error(`createRequest partial failure for ${id}`, e);
  if (e instanceof VcsChangeRequestPartialError) {
    flags.pr = true;
    created.push({ label: "PR", url: e.changeRequest.url });
  }
  // Issue나 PR이 이미 브랜치의 문서를 가리키면 브랜치를 지우지 않는다.
  if (!flags.pr && !flags.issue) {
    await discardBranch(vcs, state.ref, branch, state.repo.defaultBranch);
    created.shift();
  }
  if (created.length === 0) {
    return e instanceof VcsAuthError ? forbidden(SERVICE_TOKEN_MESSAGE) : invalid(FAILED_MESSAGE(id));
  }
  if (e instanceof VcsAuthError) return forbidden(SERVICE_TOKEN_MESSAGE, created);
  return { ok: false, code: "partial", message: PARTIAL_MESSAGE(id), links: created };
}

export async function createRequest(
  user: VcsClient,
  state: RepoState,
  input: { title: string; body: string; requestedBy?: string },
  deps: WriteDeps = {},
): Promise<WriteResult> {
  const checked = checkRequest(state, input);
  if ("ok" in checked) return checked;
  const { delegated, title, requestedBy } = checked;
  // 서비스 토큰은 판단과 검증을 통과한 뒤에만 받고, 이후 모든 호스팅 호출은 이 클라이언트로 한다.
  const vcs = delegated ? await serviceClientOrNull(state.ref, deps) : user;
  if (!vcs) return forbidden(SERVICE_TOKEN_MESSAGE);
  const trailer = (message: string) => (delegated ? `${message}${coAuthorTrailer(state.viewer)}` : message);
  const c: RequestCtx = { vcs, state, delegated, trailer, title, body: input.body, requestedBy };

  const created: ResultLink[] = [];
  const draft = await createRequestBranch(c, created);
  if ("ok" in draft) return draft;
  return openRequestIssueAndPr(c, draft, created);
}
