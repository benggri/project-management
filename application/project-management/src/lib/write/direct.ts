import { msg, type Msg } from "@/i18n/types";
import { atLeast, PM_LABELS, VcsProtectedError, type ChangeRequest, type FileChange, type VcsClient } from "@/lib/vcs";
import { branchName, type RepoState } from "./context";
import {
  DIRECT_CONTINUED_MESSAGE,
  DIRECT_TOO_MANY_FILES,
  forbidden,
  invalid,
  LOCKED_MESSAGE,
  toWriteError,
  type WriteResult,
} from "./result";

export const DIRECT_MESSAGE = msg("write.direct");
// 저장소에 바로 반영한 경우가 아니면 " · 이어서 반영한 방식"을 성공 문구 뒤에 붙인다.
export const viaSuffix = (result: { message: Msg }): Msg | "" =>
  result.message.key === DIRECT_MESSAGE.key ? "" : msg("write.via", { message: result.message });

export const MAX_ATTEMPTS = 3;

// 번호를 새로 뽑아 시도하는 한 단계(step)를 최대 3회 되풀이한다. 충돌(isConflict)일 때만 다시 시도하며,
// 다시 시도하기 직전에 onRetry로 쓴 경로를 제외 목록에 넣을 기회를 준다. 마지막 시도의 오류는 그대로 던진다.
export async function withNumberingRetry<T>(
  step: (attempt: number) => Promise<T>,
  opts: { isConflict: (e: unknown) => boolean; onRetry?: () => void },
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await step(attempt);
    } catch (e) {
      if (attempt >= MAX_ATTEMPTS || !opts.isConflict(e)) throw e;
      opts.onRetry?.();
    }
  }
}

// 번호 경로가 충돌하면 앞 시도의 경로를 제외하고 다시 시도한다(최대 3회).
export async function withNumberRetry(
  attempt: (extraUsed: string[]) => Promise<{ result: WriteResult; paths: string[] }>,
): Promise<WriteResult> {
  const extraUsed: string[] = [];
  let result: WriteResult | null = null;
  for (let n = 1; n <= MAX_ATTEMPTS; n++) {
    const tried = await attempt(extraUsed);
    result = tried.result;
    if (result.ok || result.code !== "conflict") return result;
    extraUsed.push(...tried.paths);
  }
  return result!;
}

export interface DirectTarget {
  branch: string;
  changeRequest: ChangeRequest | null;
  truncated: boolean;
}

const byAge = (a: ChangeRequest, b: ChangeRequest) => a.createdAt.localeCompare(b.createdAt);

// 가장 오래된 열린 pm:direct PR이 이어 쓸 대상이다.
export function directTarget(state: RepoState): DirectTarget {
  const changeRequest = [...state.ops.direct].sort(byAge)[0] ?? null;
  if (!changeRequest) return { branch: state.repo.defaultBranch, changeRequest: null, truncated: false };
  const truncated = state.changeRequests.find((c) => c.changeRequest.id === changeRequest.id)?.filesTruncated ?? false;
  return { branch: changeRequest.headBranch, changeRequest, truncated };
}

export function lockReason(state: RepoState, path: string): Msg | null {
  const targetId = directTarget(state).changeRequest?.id;
  const locker = state.changeRequests
    .map((c) => c.changeRequest)
    .filter((c) => c.id !== targetId && c.labels.some((l) => (PM_LABELS as readonly string[]).includes(l)))
    .sort(byAge)
    .find((c) => c.changedPaths.includes(path));
  return locker ? LOCKED_MESSAGE(locker.id) : null;
}

export interface WriteBase {
  content: string;
  baseBlobSha: string | null;
}

// 화면이 보는 버전(대상 PR이 바꾼 파일은 PR 브랜치, 아니면 기본 브랜치)을 읽고, blob은 커밋할 브랜치 기준으로 준다.
export async function readForWrite(vcs: VcsClient, state: RepoState, path: string): Promise<WriteBase | null> {
  const target = directTarget(state);
  const touched = target.changeRequest?.changedPaths.includes(path) ?? false;
  const seen = await vcs.readFile(state.ref, touched ? target.branch : state.repo.defaultBranch, path);
  if (!seen) return null;
  if (touched || target.branch === state.repo.defaultBranch) return { content: seen.content, baseBlobSha: seen.blobSha };
  const onTarget = await vcs.readFile(state.ref, target.branch, path);
  return { content: seen.content, baseBlobSha: onTarget?.blobSha ?? null };
}

export async function commitOrPropose(
  vcs: VcsClient,
  state: RepoState,
  input: { message: string; files: FileChange[]; title: string },
): Promise<WriteResult> {
  const { ref, repo } = state;
  if (!atLeast(repo.permission, "write")) return forbidden(msg("write.noWriteAccess"));
  if (!input.message.trim() || !input.title.trim() || input.files.length === 0) return invalid(msg("write.badChange"));
  const target = directTarget(state);
  if (target.changeRequest) {
    if (target.truncated) return invalid(DIRECT_TOO_MANY_FILES(target.changeRequest.id));
    try {
      await vcs.commitFiles(ref, target.branch, { message: input.message, files: input.files });
      return {
        ok: true,
        message: DIRECT_CONTINUED_MESSAGE(target.changeRequest.id),
        links: [{ label: "PR", url: target.changeRequest.url }],
      };
    } catch (e) {
      return toWriteError(e);
    }
  }
  try {
    await vcs.commitFiles(ref, repo.defaultBranch, { message: input.message, files: input.files });
    return { ok: true, message: DIRECT_MESSAGE, links: [] };
  } catch (e) {
    if (!(e instanceof VcsProtectedError)) return toWriteError(e);
  }
  try {
    const head = await vcs.getBranchHead(ref, repo.defaultBranch);
    if (!head) return invalid(msg("write.noDefaultBranch"));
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
    return { ok: true, message: msg("write.directViaPr"), links: [{ label: "PR", url: pr.url }] };
  } catch (e) {
    return toWriteError(e);
  }
}
