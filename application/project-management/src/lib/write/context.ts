import { cache } from "react";
import { parseMembers, rolesOf, type Role } from "@/lib/pm/members";
import { docIdFromPath, parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { mergeOpenChangeRequests } from "@/lib/pm/review";
import type { PermissionContext } from "@/lib/pm/permissions";
import {
  VcsForbiddenError,
  type OpenChangeRequestDocs,
  type RepoRef,
  type RepoSummary,
  type VcsClient,
  type VcsUser,
} from "@/lib/vcs";
import type { ResultLink } from "./result";

export interface RepoState {
  ref: RepoRef;
  repo: RepoSummary;
  viewer: VcsUser;
  roles: Role[];
  membersKnown: boolean;
  docs: ParsedDoc[];
  changeRequests: OpenChangeRequestDocs[];
  allDocPaths: string[];
}

const MEMBERS_PATH = "docs/members.md";

export const loadRepoState = cache(async (vcs: VcsClient, owner: string, name: string): Promise<RepoState | null> => {
  const ref = { owner, name };
  const repo = await vcs.getRepository(ref);
  if (!repo) return null;
  let snapshot;
  try {
    snapshot = await vcs.readDocs(ref, repo.defaultBranch);
  } catch (e) {
    if (e instanceof VcsForbiddenError) return null;
    throw e;
  }
  const viewer = await vcs.getViewer();
  const parse = (raws: { path: string; content: string }[]) => raws.flatMap((raw) => parseDocument(raw) ?? []);
  const merged = mergeOpenChangeRequests(
    parse(snapshot.docs),
    snapshot.changeRequests.map((cr) => ({
      changeRequest: cr.changeRequest,
      docs: parse(cr.docs),
      filesTruncated: cr.filesTruncated,
    })),
  );
  const membersDoc = merged.docs.find((d) => d.path === MEMBERS_PATH) ?? merged.docs.find((d) => d.type === "members");
  const { entries } = parseMembers(membersDoc);
  const allDocPaths = [
    ...new Set([...snapshot.docs.map((d) => d.path), ...snapshot.changeRequests.flatMap((cr) => cr.docs.map((d) => d.path))]),
  ];
  return {
    ref,
    repo,
    viewer,
    roles: rolesOf(viewer.login, entries),
    membersKnown: membersDoc !== undefined,
    docs: merged.docs,
    changeRequests: snapshot.changeRequests,
    allDocPaths,
  };
});

export function permissionContext(state: RepoState, authorLogin?: string): PermissionContext {
  return {
    roles: state.roles,
    permission: state.repo.permission,
    membersKnown: state.membersKnown,
    isAuthor: authorLogin !== undefined && authorLogin.toLowerCase() === state.viewer.login.toLowerCase(),
  };
}

export type DocKind = "REQ" | "FR" | "NFR";

export function kindOfPath(path: string): DocKind | null {
  const m = /^(REQ|FR|NFR)-/.exec(docIdFromPath(path) ?? "");
  return m ? (m[1] as DocKind) : null;
}

export const MAX_TITLE = 100;
export const MAX_BODY_BYTES = 100 * 1024;

export function validateTitleBody(title: string, body: string): string | null {
  const t = title.trim();
  if (t.length < 1 || t.length > MAX_TITLE) return "제목은 1~100자로 입력하세요";
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) return "본문은 100KB 이하여야 합니다";
  return null;
}

export function branchName(id: string): string {
  const rand = Array.from({ length: 4 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");
  return `pm/${id.toLowerCase()}-${rand}`;
}

export function branchLink(ref: RepoRef, branch: string): ResultLink {
  return { label: "브랜치", url: `https://github.com/${ref.owner}/${ref.name}/tree/${branch}` };
}

export const reviewPath = (ref: RepoRef, id: string) => `/repos/${ref.owner}/${ref.name}/reviews/${id}`;

// 문서의 x-pm-issue URL 끝의 숫자 → Issue id
export function issueIdOf(fields: Record<string, unknown>): string | null {
  const url = fields["x-pm-issue"];
  return typeof url === "string" ? (/\/(\d+)\/?$/.exec(url)?.[1] ?? null) : null;
}
