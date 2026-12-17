import { can } from "@/lib/pm/permissions";
import { SKELETON_PATHS, skeletonFiles } from "@/lib/pm/skeleton";
import {
  VcsAuthError,
  VcsChangeRequestPartialError,
  type VcsClient,
} from "@/lib/vcs";
import {
  branchLink,
  branchName,
  discardBranch,
  permissionContext,
  type RepoState,
} from "./context";
import {
  forbidden,
  invalid,
  toWriteError,
  type ResultLink,
  type WriteResult,
} from "./result";

export const NO_FIRST_COMMIT_MESSAGE =
  "첫 커밋이 없는 저장소입니다. GitHub에서 README를 추가한 뒤 다시 시도하세요";
export const MEMBERS_BROKEN_MESSAGE =
  "members.md가 올바르지 않아 골격 초기화를 할 수 없습니다. 경고 패널을 확인해 고치세요";
export const SKELETON_COMPLETE_MESSAGE = "골격 파일이 이미 모두 있습니다";
export const SKELETON_OPEN_MESSAGE = "이미 열린 골격 초기화 PR이 있습니다";
export const SKELETON_PARTIAL_MESSAGE =
  "골격 파일은 브랜치에 커밋했지만 PR을 만들지 못했습니다. 아래 브랜치에서 GitHub로 이어서 처리하세요.";

export async function initSkeleton(
  vcs: VcsClient,
  state: RepoState,
): Promise<WriteResult> {
  const { ref, repo, viewer } = state;
  const decision = can("skeleton.init", permissionContext(state));
  if (!decision.allowed) return forbidden(decision.reason);
  const open = state.ops.init[0];
  if (open)
    return {
      ok: true,
      message: SKELETON_OPEN_MESSAGE,
      links: [{ label: "PR ↗", url: open.url }],
    };

  const created: ResultLink[] = [];
  let branch = "";
  try {
    const head = await vcs.getBranchHead(ref, repo.defaultBranch);
    if (!head) return invalid(NO_FIRST_COMMIT_MESSAGE);
    if (state.skeleton.membersBroken) return invalid(MEMBERS_BROKEN_MESSAGE);
    const existingPaths = [...state.allDocPaths];
    for (const path of SKELETON_PATHS.slice(2)) {
      if (await vcs.readFile(ref, repo.defaultBranch, path))
        existingPaths.push(path);
    }
    const files = skeletonFiles({
      existingPaths,
      status: state.skeleton,
      viewer: viewer.login,
      title: repo.name,
    });
    if (files.length === 0) return invalid(SKELETON_COMPLETE_MESSAGE);

    await vcs.ensureLabels(ref, ["pm:init"]);
    branch = branchName("init");
    await vcs.createBranch(ref, branch, head);
    created.push(branchLink(ref, branch));
    await vcs.commitFiles(ref, branch, {
      message: "docs: 골격 초기화",
      files: files.map((f) => ({
        path: f.path,
        content: f.content,
        baseBlobSha: null,
      })),
    });
    try {
      const pr = await vcs.createChangeRequest(ref, {
        head: branch,
        base: repo.defaultBranch,
        title: "docs/ 골격 초기화",
        body: files.map((f) => `- ${f.path}`).join("\n"),
        labels: ["pm:init"],
      });
      return {
        ok: true,
        message: "골격 초기화 PR을 만들었습니다",
        links: [{ label: "PR ↗", url: pr.url }],
        redirectTo: `/repos/${ref.owner}/${ref.name}`,
      };
    } catch (e) {
      if (e instanceof VcsAuthError) throw e;
      console.error("initSkeleton partial failure", e);
      if (e instanceof VcsChangeRequestPartialError)
        created.push({ label: "PR ↗", url: e.changeRequest.url });
      return {
        ok: false,
        code: "partial",
        message: SKELETON_PARTIAL_MESSAGE,
        links: created,
      };
    }
  } catch (e) {
    if (created.length > 0)
      await discardBranch(vcs, ref, branch, repo.defaultBranch);
    return toWriteError(e);
  }
}
