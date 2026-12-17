import { atLeast, VcsProtectedError, type FileChange, type VcsClient } from "@/lib/vcs";
import { branchName, type RepoState } from "./context";
import { forbidden, invalid, toWriteError, type WriteResult } from "./result";

export async function commitOrPropose(
  vcs: VcsClient,
  state: RepoState,
  input: { message: string; files: FileChange[]; title: string },
): Promise<WriteResult> {
  const { ref, repo } = state;
  if (!atLeast(repo.permission, "write")) return forbidden("저장소 쓰기 권한이 없습니다");
  if (!input.message.trim() || !input.title.trim() || input.files.length === 0) return invalid("변경 내용이 올바르지 않습니다");
  try {
    await vcs.commitFiles(ref, repo.defaultBranch, { message: input.message, files: input.files });
    return { ok: true, message: "저장소에 반영했습니다", links: [] };
  } catch (e) {
    if (!(e instanceof VcsProtectedError)) return toWriteError(e);
  }
  try {
    const head = await vcs.getBranchHead(ref, repo.defaultBranch);
    if (!head) return invalid("기본 브랜치를 찾을 수 없습니다");
    await vcs.ensureLabels(ref, ["pm:direct"]);
    const branch = branchName("direct");
    await vcs.createBranch(ref, branch, head);
    await vcs.commitFiles(ref, branch, { message: input.message, files: input.files });
    const pr = await vcs.createChangeRequest(ref, {
      head: branch,
      base: repo.defaultBranch,
      title: input.title,
      body: input.message,
      labels: ["pm:direct"],
    });
    return { ok: true, message: "브랜치 보호로 PR 경유 중", links: [{ label: "PR", url: pr.url }] };
  } catch (e) {
    return toWriteError(e);
  }
}
