import type { Msg } from "@/i18n/types";
import { buildChartData, type ChartData } from "@/lib/pm/charts";
import { buildWorkItems, type WorkItemView } from "@/lib/pm/work";
import { buildGraph, buildTraceRows, releaseTarget, summarize, tagKey, unsplitReqs, type Summary, type TraceRow } from "@/lib/pm/graph";
import { parseMembers, reconcileMembers, rolesOf, type MemberEntry, type ReconciledMember } from "@/lib/pm/members";
import { can, type Decision, type PermissionContext } from "@/lib/pm/permissions";
import { lifecycleChanges } from "@/lib/pm/lifecycle";
import { buildMyWork, type MyWorkList } from "@/lib/pm/my-work";
import { mergeOpenChangeRequests, reviewRowsOf } from "@/lib/pm/review";
import { MEMBERS_PATH, opsChangeRequests, skeletonStatus, type OpsChangeRequests, type SkeletonStatus } from "@/lib/pm/skeleton";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import {
  VcsAuthError,
  VcsForbiddenError,
  atLeast,
  type DocsSnapshot,
  type RepoRef,
  type RepoSummary,
  type VcsClient,
} from "@/lib/vcs/types";

export type DashboardResult =
  | { kind: "no-access" }
  | { kind: "forbidden" }
  | { kind: "empty"; repo: RepoSummary; commitSha: string | null; skeleton: SkeletonStatus; ops: OpsChangeRequests }
  | {
      kind: "ok";
      repo: RepoSummary;
      summary: Summary;
      rows: TraceRow[];
      unsplit: { id: string; title: string; path: string }[];
      charts: ChartData;
      work: WorkItemView[];
      viewer: string | null;
      myWork: MyWorkList[];
      warnings: { path: string; message: Msg }[];
      docPaths: string[];
      members: ReconciledMember[] | null;
      membersEdit: Decision;
      permissions: PermissionContext;
      truncated: boolean;
      commitSha: string | null;
      skeleton: SkeletonStatus;
      ops: OpsChangeRequests;
      fetchedAt: string;
    };

async function lookupTags(
  vcs: VcsClient,
  defaultRepo: string,
  parsed: ParsedDoc[],
): Promise<Record<string, boolean | null>> {
  const targets = new Map<string, { repo: string; tag: string }>();
  for (const d of parsed) {
    if (d.type !== "release") continue;
    const { repo: target, tag } = releaseTarget(d, defaultRepo);
    if (tag) targets.set(tagKey(target, tag), { repo: target, tag });
  }
  const tagExists: Record<string, boolean | null> = {};
  const accessible = new Map<string, Promise<boolean>>();
  const canAccess = (target: string) => {
    if (target.toLowerCase() === defaultRepo.toLowerCase()) return Promise.resolve(true);
    let hit = accessible.get(target.toLowerCase());
    if (!hit) {
      const [owner, name] = target.split("/");
      hit = vcs.getRepository({ owner, name }).then(
        (r) => r !== null,
        (e) => {
          if (e instanceof VcsAuthError) throw e;
          return false;
        },
      );
      accessible.set(target.toLowerCase(), hit);
    }
    return hit;
  };
  await Promise.all(
    [...targets].map(async ([key, { repo: target, tag }]) => {
      try {
        if (!(await canAccess(target))) {
          tagExists[key] = null;
          return;
        }
        const [owner, name] = target.split("/");
        tagExists[key] = await vcs.tagExists({ owner, name }, tag);
      } catch (e) {
        if (e instanceof VcsAuthError) throw e;
        // 태그 조회 실패(레이트 리밋, 접근 제한 등)는 해당 태그만 "알 수 없음"으로 처리한다.
      }
    }),
  );
  return tagExists;
}

async function listReconciled(
  vcs: VcsClient,
  ref: RepoRef,
  entries: MemberEntry[],
): Promise<ReconciledMember[] | null> {
  try {
    return reconcileMembers(entries, await vcs.listMembers(ref));
  } catch (e) {
    if (e instanceof VcsForbiddenError) return null;
    throw e;
  }
}

export async function loadDashboard(vcs: VcsClient, ref: RepoRef): Promise<DashboardResult> {
  let repo: RepoSummary | null;
  let snapshot: DocsSnapshot;
  try {
    repo = await vcs.getRepository(ref);
    if (!repo) return { kind: "no-access" };
    snapshot = await vcs.readDocs(ref, repo.defaultBranch);
  } catch (e) {
    if (e instanceof VcsForbiddenError) return { kind: "forbidden" };
    throw e;
  }
  const mainDocs = snapshot.docs.flatMap((raw) => parseDocument(raw) ?? []);
  const skeleton = skeletonStatus(
    snapshot.docs.map((d) => d.path),
    mainDocs,
  );
  const ops = opsChangeRequests(
    snapshot.changeRequests.map((c) => c.changeRequest),
    repo.defaultBranch,
  );
  if (snapshot.docs.length === 0) return { kind: "empty", repo, commitSha: snapshot.commitSha, skeleton, ops };

  const openParsed = snapshot.changeRequests.map((cr) => ({
    changeRequest: cr.changeRequest,
    docs: cr.docs.flatMap((raw) => parseDocument(raw) ?? []),
    filesTruncated: cr.filesTruncated,
  }));
  const merged = mergeOpenChangeRequests(mainDocs, openParsed);
  const parsed = merged.docs;
  const graph = buildGraph(parsed);
  const warnings = [...graph.warnings, ...merged.warnings];

  const membersDoc: ParsedDoc | undefined =
    mainDocs.find((d) => d.path === MEMBERS_PATH) ?? mainDocs.find((d) => d.type === "members");
  const { entries, warnings: memberWarnings } = parseMembers(membersDoc);
  // parseDocument 경고는 이미 graph.warnings에 있으므로 members 고유 경고만 추가한다.
  for (const message of memberWarnings) warnings.push({ path: membersDoc?.path ?? MEMBERS_PATH, message });

  const writable = atLeast(repo.permission, "write");
  // 읽기 전용 멤버도 "내 할 일"(WORK §1.1·§5.8)에 역할이 필요하므로, 역할 파일이 있으면 뷰어를 조회한다.
  const viewer = writable || membersDoc !== undefined ? (await vcs.getViewer()).login : null;
  const myRoles = viewer !== null ? rolesOf(viewer, entries) : [];
  // 쓰기 판단용 역할은 쓰기 권한이 있을 때만 의미가 있다.
  const roles = writable ? myRoles : [];
  const permissions: PermissionContext = { roles, permission: repo.permission, membersKnown: membersDoc !== undefined };
  const members = writable ? await listReconciled(vcs, ref, entries) : null;
  const membersEdit = can("members.edit", permissions);

  const defaultRepo = `${ref.owner}/${ref.name}`;
  const tagExists = await lookupTags(vcs, defaultRepo, parsed);

  const rows = buildTraceRows(graph, tagExists, defaultRepo);
  const myWork =
    viewer !== null
      ? buildMyWork({
          viewer,
          roles: myRoles,
          graph,
          rows,
          reviews: reviewRowsOf(
            parsed,
            snapshot.changeRequests.map((c) => c.changeRequest),
            lifecycleChanges(mainDocs, openParsed),
          ),
        })
      : [];

  return {
    kind: "ok",
    repo,
    summary: summarize(graph),
    rows,
    unsplit: unsplitReqs(graph),
    docPaths: parsed.map((d) => d.path),
    charts: buildChartData(parsed),
    work: buildWorkItems(graph),
    viewer,
    myWork,
    warnings,
    members,
    membersEdit,
    permissions,
    truncated: snapshot.truncated,
    commitSha: snapshot.commitSha,
    skeleton,
    ops,
    fetchedAt: new Date().toISOString(),
  };
}
