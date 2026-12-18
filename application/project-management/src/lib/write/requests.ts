import { can } from "@/lib/pm/permissions";
import { createDocument, setFields } from "@/lib/pm/okf-write";
import { nextDocId, newDocPath } from "@/lib/pm/ids";
import { VcsAuthError, VcsChangeRequestPartialError, VcsConflictError, type VcsClient } from "@/lib/vcs";
import { withNumberingRetry } from "./direct";
import { branchLink, branchName, discardBranch, permissionContext, reviewPath, validateTitleBody, type RepoState } from "./context";
import { FAILED_MESSAGE, PARTIAL_MESSAGE, forbidden, invalid, toWriteError, type ResultLink, type WriteResult } from "./result";

export async function createRequest(
  vcs: VcsClient,
  state: RepoState,
  input: { title: string; body: string; requestedBy?: string },
): Promise<WriteResult> {
  const { ref, repo, viewer } = state;
  const ctx = permissionContext(state);
  const proxy = input.requestedBy !== undefined;
  for (const action of proxy ? (["request.create", "request.proxy"] as const) : (["request.create"] as const)) {
    const d = can(action, ctx);
    if (!d.allowed) return forbidden(d.reason);
  }
  const title = input.title.trim();
  const problem = validateTitleBody(title, input.body);
  if (problem) return invalid(problem);
  const requestedBy = input.requestedBy?.trim();
  if (proxy && !requestedBy) return invalid("대리 작성 시 요청자를 입력하세요");

  const created: ResultLink[] = [];
  let id = "";
  let path = "";
  let branch = "";
  let content = "";
  try {
    await vcs.ensureLabels(ref, ["pm:request"]);
    const head = await vcs.getBranchHead(ref, repo.defaultBranch);
    if (!head) return invalid("기본 브랜치를 찾을 수 없습니다");
    const used = [...state.allDocPaths];
    await withNumberingRetry(async () => {
      created.length = 0;
      id = nextDocId("REQ", used);
      path = newDocPath("REQ", id, title);
      branch = branchName(id);
      content = createDocument(
        [
          ["type", "requirement"],
          ["title", title],
          ["x-pm-status", "draft"],
          ["x-pm-author", viewer.login],
          ["x-pm-requested-by", requestedBy],
        ],
        input.body,
      );
      try {
        // 이미 존재하는 경로는 브랜치를 만들기 전에 걸러 고아 브랜치를 남기지 않는다.
        if (await vcs.readFile(ref, repo.defaultBranch, path)) throw new VcsConflictError("path exists");
        await vcs.createBranch(ref, branch, head);
        created.push(branchLink(ref, branch));
        await vcs.commitFiles(ref, branch, { message: `docs: ${id} 요청 등록`, files: [{ path, content, baseBlobSha: null }] });
      } catch (e) {
        if (created.length > 0) {
          await discardBranch(vcs, ref, branch, repo.defaultBranch);
          created.length = 0;
        }
        throw e;
      }
    }, { isConflict: (e) => e instanceof VcsConflictError, onRetry: () => used.push(path) });
  } catch (e) {
    return toWriteError(e, created);
  }

  let prCreated = false;
  let issueCreated = false;
  try {
    const summary = input.body.slice(0, 200);
    const issueBody = `${summary}\n\n문서: ${path}${requestedBy ? `\n요청자: ${requestedBy}` : ""}`;
    const issue = await vcs.createConversation(ref, { title: `[${id}] ${title}`, body: issueBody, labels: ["pm:request"] });
    issueCreated = true;
    created.push({ label: "Issue", url: issue.url });
    const file = await vcs.readFile(ref, branch, path);
    if (!file) throw new Error("커밋한 문서를 읽을 수 없습니다");
    await vcs.commitFiles(ref, branch, {
      message: `docs: ${id} Issue 링크 추가`,
      files: [{ path, content: setFields(content, { "x-pm-issue": issue.url }), baseBlobSha: file.blobSha }],
    });
    const pr = await vcs.createChangeRequest(ref, {
      head: branch,
      base: repo.defaultBranch,
      title: `[${id}] ${title}`,
      body: `Refs ${issue.url}`,
      labels: ["pm:request"],
    });
    prCreated = true;
    created.push({ label: "PR", url: pr.url });
    await vcs.updateConversation(ref, issue.id, { body: `${issueBody}\nPR: ${pr.url}` });
    return { ok: true, message: `${id} 요청을 등록했습니다`, links: [created[2], created[1]], redirectTo: reviewPath(ref, pr.id) };
  } catch (e) {
    if (e instanceof VcsAuthError) throw e;
    console.error(`createRequest partial failure for ${id}`, e);
    if (e instanceof VcsChangeRequestPartialError) {
      prCreated = true;
      created.push({ label: "PR", url: e.changeRequest.url });
    }
    // Issue나 PR이 이미 브랜치의 문서를 가리키면 브랜치를 지우지 않는다.
    if (!prCreated && !issueCreated) {
      await discardBranch(vcs, ref, branch, repo.defaultBranch);
      created.shift();
    }
    if (created.length === 0) return invalid(FAILED_MESSAGE(id));
    return { ok: false, code: "partial", message: PARTIAL_MESSAGE(id), links: created };
  }
}
