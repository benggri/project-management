import { createTranslator } from "@/i18n/translate";
import { msg, type Locale, type Msg } from "@/i18n/types";
import { cache } from "react";
import { authMode } from "@/lib/env";
import { parseMembers, rolesOf, type Role } from "@/lib/pm/members";
import { docIdFromPath, parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { MAX_TITLE, TITLE_PROBLEM } from "@/lib/pm/breakdown";
import { mergeOpenChangeRequests } from "@/lib/pm/review";
import { MEMBERS_PATH, opsChangeRequests, skeletonStatus, type OpsChangeRequests, type SkeletonStatus } from "@/lib/pm/skeleton";
import type { PermissionContext } from "@/lib/pm/permissions";
import {
  VcsForbiddenError,
  type ChangeRequest,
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
  membersPath: string | null;
  skeleton: SkeletonStatus;
  ops: OpsChangeRequests;
  locale: Locale;
}

export const loadRepoState = cache(async (
  vcs: VcsClient,
  owner: string,
  name: string,
  locale: Locale,
): Promise<RepoState | null> => {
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
  // 역할은 기본 브랜치 내용만 믿는다. 열린 PR에 있는 members.md는 병합 전에는 효력이 없다.
  const mainDocs = parse(snapshot.docs);
  const membersDoc = mainDocs.find((d) => d.path === MEMBERS_PATH) ?? mainDocs.find((d) => d.type === "members");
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
    membersPath: membersDoc?.path ?? null,
    skeleton: skeletonStatus(
      snapshot.docs.map((d) => d.path),
      mainDocs,
    ),
    ops: opsChangeRequests(
      snapshot.changeRequests.map((c) => c.changeRequest),
      repo.defaultBranch,
    ),
    locale,
  };
});

export function permissionContext(state: RepoState, reviewAuthor?: string, docAuthor?: string): PermissionContext {
  const same = (login?: string) => login?.toLowerCase() === state.viewer.login.toLowerCase();
  return {
    roles: state.roles,
    permission: state.repo.permission,
    membersKnown: state.membersKnown,
    isAuthor: same(reviewAuthor),
    isDocAuthor: same(docAuthor),
    serviceWriter: authMode() === "app",
  };
}

const APP_LABELS = new Set(["pm:request", "pm:requirement"]);

// 앱이 결정·수정할 수 있는 변경 요청인지: 같은 저장소의 pm 요청 PR이며 기본 브랜치로 향해야 한다.
export function targetProblem(cr: ChangeRequest, defaultBranch: string): Msg | null {
  if (cr.fromFork) return msg("write.targetFork");
  if (cr.baseBranch !== defaultBranch) return msg("write.targetBase");
  if (!cr.labels.some((l) => APP_LABELS.has(l))) return msg("write.targetNotApp");
  return null;
}

export type DocKind = "REQ" | "FR" | "NFR";

export function kindOfPath(path: string): DocKind | null {
  const m = /^(REQ|FR|NFR)-/.exec(docIdFromPath(path) ?? "");
  return m ? (m[1] as DocKind) : null;
}

// GitHub에 쓰는 문구(커밋 메시지·PR/Issue 제목·본문)는 쓰는 사람의 언어를 따른다.
export const contentT = (state: RepoState) => createTranslator(state.locale);

export const MAX_BODY_BYTES = 100 * 1024;

export function validateTitleBody(title: string, body: string): Msg | null {
  const t = title.trim();
  if (t.length < 1 || t.length > MAX_TITLE) return TITLE_PROBLEM;
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) return msg("write.bodyTooLarge");
  return null;
}

// 실패한 흐름이 남긴 브랜치를 best-effort로 지운다. 기본 브랜치와 앱이 만든 pm/ 브랜치가 아닌 것은 건드리지 않는다.
export async function discardBranch(vcs: VcsClient, ref: RepoRef, branch: string, defaultBranch: string): Promise<void> {
  if (!branch.startsWith("pm/") || branch === defaultBranch) return;
  try {
    await vcs.deleteBranch(ref, branch);
  } catch (e) {
    console.error(`failed to delete branch ${branch}`, e);
  }
}

export function branchName(id: string): string {
  // 브랜치 이름의 무작위 접미사는 충돌만 피하면 되므로 256%36 편향은 무시해도 된다.
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => alphabet[n % alphabet.length]).join("");
  return `pm/${id.toLowerCase()}-${rand}`;
}

export const repoUrl = (ref: RepoRef) => `https://github.com/${ref.owner}/${ref.name}`;

export function branchLink(ref: RepoRef, branch: string): ResultLink {
  return { label: msg("write.branch"), url: `${repoUrl(ref)}/tree/${branch}` };
}

const openDocsCache = new WeakMap<RepoState, { changeRequest: ChangeRequest; docs: ParsedDoc[] }[]>();

// 열린 PR의 head 문서를 파싱해 돌려준다. state 객체마다 한 번만 계산한다.
export function openChangeRequestDocs(state: RepoState): { changeRequest: ChangeRequest; docs: ParsedDoc[] }[] {
  let out = openDocsCache.get(state);
  if (!out) {
    out = state.changeRequests.map(({ changeRequest, docs }) => ({
      changeRequest,
      docs: docs.flatMap((raw) => parseDocument(raw) ?? []),
    }));
    openDocsCache.set(state, out);
  }
  return out;
}

export const reviewPath = (ref: RepoRef, id: string) => `/repos/${ref.owner}/${ref.name}/reviews/${id}`;

// 문서의 x-pm-issue URL 끝의 숫자 → Issue id
export function issueIdOf(fields: Record<string, unknown>): string | null {
  const url = fields["x-pm-issue"];
  return typeof url === "string" ? (/\/(\d+)\/?$/.exec(url)?.[1] ?? null) : null;
}
