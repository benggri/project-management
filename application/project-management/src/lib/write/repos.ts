import { skeletonFiles } from "@/lib/pm/skeleton";
import {
  VcsAuthError,
  VcsConflictError,
  VcsForbiddenError,
  type CreateRepositoryInput,
  type RepoSummary,
  type VcsClient,
} from "@/lib/vcs";
import { forbidden, invalid, type WriteResult } from "./result";

export const REPO_NAME_MESSAGE =
  "이름은 영문·숫자·-·_·. 으로 100자 이하여야 합니다";
export const REPO_PARTIAL_MESSAGE =
  "저장소는 만들었지만 골격을 넣지 못했습니다. 대시보드에서 [골격 초기화 PR 만들기]로 이어가세요";

const HEAD_ATTEMPTS = 5;
const HEAD_INTERVAL_MS = 1000;

export function validateRepoName(name: string): string | null {
  if (name === "." || name === ".." || !/^[A-Za-z0-9._-]{1,100}$/.test(name))
    return REPO_NAME_MESSAGE;
  return null;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function createRepositoryWithSkeleton(
  vcs: VcsClient,
  input: CreateRepositoryInput,
  opts: { sleep?: (ms: number) => Promise<void> } = {},
): Promise<WriteResult> {
  const sleep = opts.sleep ?? defaultSleep;
  const problem = validateRepoName(input.name);
  if (problem) return invalid(problem);

  let repo: RepoSummary;
  try {
    repo = await vcs.createRepository(input);
  } catch (e) {
    if (e instanceof VcsConflictError)
      return invalid("같은 이름의 저장소가 있습니다");
    if (e instanceof VcsForbiddenError)
      return forbidden("이 조직에 저장소를 만들 권한이 없습니다");
    throw e;
  }
  const ref = { owner: repo.owner, name: repo.name };
  const link = {
    label: "저장소 ↗",
    url: `https://github.com/${repo.fullName}`,
  };

  try {
    let head: string | null = null;
    for (let i = 0; i <= HEAD_ATTEMPTS; i++) {
      head = await vcs.getBranchHead(ref, repo.defaultBranch);
      if (head || i === HEAD_ATTEMPTS) break;
      await sleep(HEAD_INTERVAL_MS);
    }
    if (!head) throw new Error("기본 브랜치가 나타나지 않았습니다");
    const viewer = await vcs.getViewer();
    const files = skeletonFiles({
      existingPaths: [],
      status: {
        missingIndex: true,
        missingMembers: true,
        membersBroken: false,
        offer: true,
      },
      viewer: viewer.login,
      title: input.name,
      description: input.description,
    });
    await vcs.commitFiles(ref, repo.defaultBranch, {
      message: "docs: 골격 초기화",
      files: files.map((f) => ({
        path: f.path,
        content: f.content,
        baseBlobSha: null,
      })),
      expectedHeadSha: head,
    });
    return {
      ok: true,
      message: "저장소를 만들었습니다",
      links: [link],
      redirectTo: `/repos/${repo.owner}/${repo.name}`,
    };
  } catch (e) {
    if (e instanceof VcsAuthError) throw e;
    console.error(`skeleton commit failed for ${repo.fullName}`, e);
    return {
      ok: false,
      code: "partial",
      message: REPO_PARTIAL_MESSAGE,
      links: [link],
    };
  }
}
