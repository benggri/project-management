import { can } from "@/lib/pm/permissions";
import { NO_FIRST_COMMIT_REASON, SKELETON_PATHS, skeletonFiles } from "@/lib/pm/skeleton";
import { VcsAuthError, VcsChangeRequestPartialError, type VcsClient } from "@/lib/vcs";
import { branchLink, branchName, contentT, discardBranch, permissionContext, type RepoState } from "./context";
import {
  MEMBERS_BROKEN_MESSAGE,
  SKELETON_COMPLETE_MESSAGE,
  SKELETON_CREATED_MESSAGE,
  SKELETON_OPEN_MESSAGE,
  SKELETON_PARTIAL_MESSAGE,
  forbidden,
  invalid,
  toWriteError,
  type ResultLink,
  type WriteResult,
} from "./result";

async function withExistingSkeletonFiles(vcs: VcsClient, state: RepoState): Promise<string[]> {
  const paths = [...state.allDocPaths];
  for (const path of SKELETON_PATHS.slice(2)) {
    if (await vcs.readFile(state.ref, state.repo.defaultBranch, path)) paths.push(path);
  }
  return paths;
}

export async function initSkeleton(vcs: VcsClient, state: RepoState): Promise<WriteResult> {
  const { ref, repo, viewer } = state;
  const decision = can("skeleton.init", permissionContext(state));
  if (!decision.allowed) return forbidden(decision.reason);
  const open = state.ops.init[0];
  if (open) return { ok: true, message: SKELETON_OPEN_MESSAGE, links: [{ label: "PR", url: open.url }] };

  const created: ResultLink[] = [];
  let branch = "";
  try {
    const head = await vcs.getBranchHead(ref, repo.defaultBranch);
    if (!head) return invalid(NO_FIRST_COMMIT_REASON);
    if (state.skeleton.membersBroken) return invalid(MEMBERS_BROKEN_MESSAGE);
    if (!state.skeleton.offer) return invalid(SKELETON_COMPLETE_MESSAGE);
    const existingPaths = await withExistingSkeletonFiles(vcs, state);
    const files = skeletonFiles({
      existingPaths,
      status: state.skeleton,
      viewer: viewer.login,
      title: repo.name,
      locale: state.locale,
    });
    if (files.length === 0) return invalid(SKELETON_COMPLETE_MESSAGE);

    await vcs.ensureLabels(ref, ["pm:init"]);
    branch = branchName("init");
    await vcs.createBranch(ref, branch, head);
    created.push(branchLink(ref, branch));
    await vcs.commitFiles(ref, branch, {
      message: contentT(state).t("content.skeletonCommit"),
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
        title: contentT(state).t("content.skeletonTitle"),
        body: files.map((f) => `- ${f.path}`).join("\n"),
        labels: ["pm:init"],
      });
      return {
        ok: true,
        message: SKELETON_CREATED_MESSAGE,
        links: [{ label: "PR", url: pr.url }],
        redirectTo: `/repos/${ref.owner}/${ref.name}`,
      };
    } catch (e) {
      if (e instanceof VcsAuthError) throw e;
      console.error("initSkeleton partial failure", e);
      if (e instanceof VcsChangeRequestPartialError) created.push({ label: "PR", url: e.changeRequest.url });
      return {
        ok: false,
        code: "partial",
        message: SKELETON_PARTIAL_MESSAGE,
        links: created,
      };
    }
  } catch (e) {
    // 세션 만료(VcsAuthError)도 여기로 온다: 만든 브랜치를 먼저 치우고, toWriteError가 그 오류를 다시 던진다.
    if (created.length > 0) await discardBranch(vcs, ref, branch, repo.defaultBranch);
    return toWriteError(e);
  }
}
