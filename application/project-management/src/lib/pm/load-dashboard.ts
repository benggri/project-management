import { buildGraph, buildTraceRows, summarize, type Summary, type TraceRow } from "@/lib/pm/graph";
import { parseMembers, reconcileMembers, type ReconciledMember } from "@/lib/pm/members";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import {
  VcsAuthError,
  VcsForbiddenError,
  atLeast,
  type RepoRef,
  type RepoSummary,
  type VcsClient,
} from "@/lib/vcs/types";

export type DashboardResult =
  | { kind: "no-access" }
  | { kind: "empty"; repo: RepoSummary }
  | {
      kind: "ok";
      repo: RepoSummary;
      summary: Summary;
      rows: TraceRow[];
      warnings: { path: string; message: string }[];
      members: ReconciledMember[] | null;
      truncated: boolean;
    };

const MEMBERS_PATH = "docs/members.md";

export async function loadDashboard(vcs: VcsClient, ref: RepoRef): Promise<DashboardResult> {
  const repo = await vcs.getRepository(ref);
  if (!repo) return { kind: "no-access" };

  const snapshot = await vcs.readDocs(ref, repo.defaultBranch);
  if (snapshot.docs.length === 0) return { kind: "empty", repo };

  const parsed = snapshot.docs.flatMap((raw) => parseDocument(raw) ?? []);
  const graph = buildGraph(parsed);
  const warnings = [...graph.warnings];

  const membersDoc: ParsedDoc | undefined =
    graph.byPath.get(MEMBERS_PATH) ?? parsed.find((d) => d.type === "members");
  const { entries, warnings: memberWarnings } = parseMembers(membersDoc);
  // parseDocument 경고는 이미 graph.warnings에 있으므로 members 고유 경고만 추가한다.
  for (const message of memberWarnings) warnings.push({ path: membersDoc?.path ?? MEMBERS_PATH, message });

  let members: ReconciledMember[] | null = null;
  if (atLeast(repo.permission, "write")) {
    try {
      members = reconcileMembers(entries, await vcs.listMembers(ref));
    } catch (e) {
      if (!(e instanceof VcsForbiddenError)) throw e;
    }
  }

  const tags = new Set<string>();
  for (const d of parsed) {
    const tag = d.type === "release" ? d.fields["x-pm-tag"] : undefined;
    if (typeof tag === "string" && tag) tags.add(tag);
  }
  const tagExists: Record<string, boolean> = {};
  await Promise.all(
    [...tags].map(async (t) => {
      try {
        tagExists[t] = await vcs.tagExists(ref, t);
      } catch (e) {
        if (e instanceof VcsAuthError) throw e;
        // 태그 조회 실패(레이트 리밋 등)는 해당 태그만 "알 수 없음"으로 처리한다.
      }
    }),
  );

  return {
    kind: "ok",
    repo,
    summary: summarize(graph),
    rows: buildTraceRows(graph, tagExists),
    warnings,
    members,
    truncated: snapshot.truncated,
  };
}
