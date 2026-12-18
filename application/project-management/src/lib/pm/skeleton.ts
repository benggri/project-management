import { createTranslator } from "@/i18n/translate";
import { msg, type Locale, type Msg } from "@/i18n/types";
import { parseMembers } from "@/lib/pm/members";
import type { ParsedDoc } from "@/lib/pm/okf";
import { createDocument } from "@/lib/pm/okf-write";
import { can, type Decision } from "@/lib/pm/permissions";
import type { ChangeRequest, Permission } from "@/lib/vcs";

export const INDEX_PATH = "docs/index.md";
export const MEMBERS_PATH = "docs/members.md";
export const SKELETON_PATHS: readonly string[] = [
  INDEX_PATH,
  MEMBERS_PATH,
  "docs/requirements/functional/.gitkeep",
  "docs/requirements/non-functional/.gitkeep",
  "docs/development/epic/.gitkeep",
  "docs/test/.gitkeep",
  "docs/release/.gitkeep",
];

export interface SkeletonStatus {
  missingIndex: boolean;
  missingMembers: boolean;
  membersBroken: boolean;
  offer: boolean;
}

export function skeletonStatus(rawPaths: string[], mainDocs: ParsedDoc[]): SkeletonStatus {
  const missingIndex = !rawPaths.includes(INDEX_PATH) && !mainDocs.some((d) => d.type === "index");
  const hasMembersRaw = rawPaths.includes(MEMBERS_PATH);
  const missingMembers = !hasMembersRaw && !mainDocs.some((d) => d.type === "members");
  let membersBroken = false;
  if (hasMembersRaw) {
    const doc = mainDocs.find((d) => d.path === MEMBERS_PATH);
    membersBroken = !doc || doc.type !== "members" || parseMembers(doc).warnings.length > 0;
  }
  return { missingIndex, missingMembers, membersBroken, offer: (missingIndex || missingMembers) && !membersBroken };
}

export interface SkeletonFile {
  path: string;
  content: string;
}

export function skeletonFiles(input: {
  existingPaths: string[];
  status: SkeletonStatus;
  viewer: string;
  title: string;
  description?: string;
  locale?: Locale;
}): SkeletonFile[] {
  const { existingPaths, status, viewer, title, description } = input;
  const files: SkeletonFile[] = [];
  if (status.missingIndex) {
    files.push({
      path: INDEX_PATH,
      content: createDocument(
        [
          ["type", "index"],
          ["title", title],
          ["description", description || undefined],
          ["okf_version", "0.3"],
        ],
        `# ${title}`,
      ),
    });
  }
  if (status.missingMembers) {
    files.push({
      path: MEMBERS_PATH,
      content: createDocument(
        [
          ["type", "members"],
          ["x-pm-members", [{ login: viewer, roles: ["owner"] }]],
        ],
        `# ${createTranslator(input.locale ?? "ko").t("content.membersHeading")}`,
      ),
    });
  }
  for (const path of SKELETON_PATHS.slice(2)) {
    const dir = path.slice(0, path.lastIndexOf("/") + 1);
    if (!existingPaths.some((p) => p === path || p.startsWith(dir))) files.push({ path, content: "" });
  }
  return files;
}

export interface OpsChangeRequests {
  init: ChangeRequest[];
  members: ChangeRequest[];
  direct: ChangeRequest[];
}

export function opsChangeRequests(crs: ChangeRequest[], defaultBranch: string): OpsChangeRequests {
  const eligible = crs
    .filter((c) => !c.fromFork && c.baseBranch === defaultBranch)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const by = (label: string) => eligible.filter((c) => c.labels.includes(label));
  return { init: by("pm:init"), members: by("pm:members"), direct: by("pm:direct") };
}

export const NO_FIRST_COMMIT_REASON: Msg = msg("pm.skeleton.noFirstCommit");

export function skeletonDecision(permission: Permission, commitSha: string | null): Decision {
  const decision = can("skeleton.init", { roles: [], permission, membersKnown: false });
  if (!decision.allowed) return decision;
  return commitSha === null ? { allowed: false, reason: NO_FIRST_COMMIT_REASON } : { allowed: true, via: "user" };
}
