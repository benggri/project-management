import { createTranslator } from "@/i18n/translate";
import { msg, type Locale, type Msg } from "@/i18n/types";
import { skeletonFiles } from "@/lib/pm/skeleton";
import {
  VcsAuthError,
  VcsConflictError,
  VcsForbiddenError,
  installUrl,
  type CreatableOwner,
  type CreateRepositoryInput,
  type RepoSummary,
  type ServiceInstallation,
  type VcsClient,
} from "@/lib/vcs";
import { repoUrl } from "./context";
import {
  REPO_CREATED_MESSAGE,
  REPO_NAME_MESSAGE,
  REPO_NO_APP_ACCESS_MESSAGE,
  REPO_PARTIAL_MESSAGE,
  forbidden,
  invalid,
  type WriteResult,
} from "./result";

const HEAD_ATTEMPTS = 5;
const HEAD_INTERVAL_MS = 1000;

export function validateRepoName(name: string): Msg | null {
  if (name === "." || name === ".." || !/^[A-Za-z0-9._-]{1,100}$/.test(name)) return REPO_NAME_MESSAGE;
  return null;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// installations가 null이면 OAuth 모드(설치 개념 없음)라 그대로 둔다.
export function creatableOwnersForMode(
  owners: CreatableOwner[],
  installations: ServiceInstallation[] | null,
): { owners: CreatableOwner[]; hidden: number } {
  if (!installations) return { owners, hidden: 0 };
  const installed = new Set(installations.map((i) => i.account.toLowerCase()));
  const kept = owners.filter((o) => installed.has(o.login.toLowerCase()));
  return { owners: kept, hidden: owners.length - kept.length };
}

// 전체 저장소 설치는 접근이 보장되므로 확인하지 않는다. 그 외는 반영 지연을 감안해 재시도하고 403은 접근 불가로 본다.
async function appCanAccess(
  vcs: VcsClient,
  ref: { owner: string; name: string },
  owner: string,
  installations: ServiceInstallation[],
  sleep: (ms: number) => Promise<void>,
): Promise<boolean> {
  if (installations.some((i) => i.allRepositories && i.account.toLowerCase() === owner.toLowerCase())) return true;
  try {
    for (let i = 0; i <= HEAD_ATTEMPTS; i++) {
      if (await vcs.getRepository(ref)) return true;
      if (i < HEAD_ATTEMPTS) await sleep(HEAD_INTERVAL_MS);
    }
  } catch (e) {
    if (!(e instanceof VcsForbiddenError)) throw e;
  }
  return false;
}

async function waitForHead(
  vcs: VcsClient,
  ref: { owner: string; name: string },
  branch: string,
  sleep: (ms: number) => Promise<void>,
): Promise<string | null> {
  let head: string | null = null;
  for (let i = 0; i <= HEAD_ATTEMPTS && !head; i++) {
    if (i > 0) await sleep(HEAD_INTERVAL_MS);
    head = await vcs.getBranchHead(ref, branch);
  }
  return head;
}

function noAppAccessResult(
  installations: ServiceInstallation[],
  owner: string,
  link: { label: Msg; url: string },
): WriteResult {
  const owned = installations.find((i) => i.account.toLowerCase() === owner.toLowerCase());
  const settingsUrl = owned?.settingsUrl ?? installUrl();
  return {
    ok: true,
    message: REPO_NO_APP_ACCESS_MESSAGE,
    links: [...(settingsUrl ? [{ label: msg("write.repo.installSettings"), url: settingsUrl }] : []), link],
  };
}

export async function createRepositoryWithSkeleton(
  vcs: VcsClient,
  input: CreateRepositoryInput,
  // installations를 넘기면 다시 조회하지 않는다(null은 OAuth 모드).
  opts: { sleep?: (ms: number) => Promise<void>; installations?: ServiceInstallation[] | null; locale?: Locale } = {},
): Promise<WriteResult> {
  const sleep = opts.sleep ?? defaultSleep;
  const locale = opts.locale ?? "ko";
  const problem = validateRepoName(input.name);
  if (problem) return invalid(problem);

  let repo: RepoSummary;
  try {
    repo = await vcs.createRepository(input);
  } catch (e) {
    if (e instanceof VcsConflictError) return invalid(msg("write.repo.nameTaken"));
    if (e instanceof VcsForbiddenError) return forbidden(msg("write.repo.noCreateAccess"));
    throw e;
  }
  const ref = { owner: repo.owner, name: repo.name };
  const link = {
    label: msg("write.repo.link"),
    url: repoUrl(ref),
  };

  const installations = opts.installations === undefined ? await vcs.listInstallations() : opts.installations;
  if (installations && !(await appCanAccess(vcs, ref, repo.owner, installations, sleep))) {
    return noAppAccessResult(installations, repo.owner, link);
  }

  try {
    const head = await waitForHead(vcs, ref, repo.defaultBranch, sleep);
    if (!head) throw new Error("default branch did not appear");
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
      locale,
    });
    await vcs.commitFiles(ref, repo.defaultBranch, {
      message: createTranslator(locale).t("content.skeletonCommit"),
      files: files.map((f) => ({
        path: f.path,
        content: f.content,
        baseBlobSha: null,
      })),
      expectedHeadSha: head,
    });
    return {
      ok: true,
      message: REPO_CREATED_MESSAGE,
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
      links: [link, { label: msg("write.repo.dashboard"), url: `/repos/${repo.owner}/${repo.name}` }],
    };
  }
}
