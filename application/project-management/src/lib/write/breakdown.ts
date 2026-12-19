import { msg, type Msg } from "@/i18n/types";
import { assigneeCandidates } from "@/lib/pm/assignees";
import { NOT_APPROVED_MESSAGE, breakdownDecision, isApprovedMerged, isRequirement, planBreakdown, type BreakdownInput, type PlannedDoc } from "@/lib/pm/breakdown";
import { docHref } from "@/lib/pm/detail";
import { isRetired } from "@/lib/pm/lifecycle";
import { LAYERS } from "@/lib/pm/members-write";
import { epicOf } from "@/lib/pm/board";
import { buildGraph } from "@/lib/pm/graph";
import type { ParsedDoc } from "@/lib/pm/okf";
import { can, type Decision } from "@/lib/pm/permissions";
import type { VcsClient } from "@/lib/vcs";
import { assigneeProblemIn, layerProblem, loadCandidatePool } from "./assignment";
import { contentT, permissionContext, type RepoState } from "./context";
import { commitOrPropose, lockReason, viaSuffix, withNumberRetry } from "./direct";
import { INVALID_REQUEST_MESSAGE, forbidden, invalid, type WriteResult } from "./result";

export { NOT_APPROVED_MESSAGE };

export interface BreakdownData {
  start: { id: string; title: string; path: string };
  decision: Decision;
  requirementChoices: { path: string; id: string; title: string }[];
  epics: { path: string; id: string; title: string }[];
  stories: { path: string; id: string; title: string; epicPath: string | null }[];
  candidates: { task: Record<string, string[]>; ops: string[] };
}

const brief = (d: ParsedDoc) => ({ path: d.path, id: d.id ?? d.path, title: d.title ?? d.id ?? d.path });

export async function loadBreakdown(vcs: VcsClient, state: RepoState, startId: string): Promise<BreakdownData | null> {
  const start = state.docs.find((d) => d.id === startId && isRequirement(d) && !isRetired(d));
  if (!start) return null;
  const decision = breakdownDecision(permissionContext(state), start);
  const g = buildGraph(state.docs);
  const { entries, collaborators } = await loadCandidatePool(vcs, state);
  const task: Record<string, string[]> = { "": assigneeCandidates(entries, collaborators, "task", null) };
  for (const layer of LAYERS) task[layer] = assigneeCandidates(entries, collaborators, "task", layer);
  return {
    start: { id: start.id ?? start.path, title: start.title ?? "", path: start.path },
    decision,
    requirementChoices: state.docs.filter(isApprovedMerged).map(brief),
    epics: state.docs.filter((d) => d.type === "epic").map(brief),
    stories: state.docs
      .filter((d) => d.type === "story")
      .map((d) => {
        return { ...brief(d), epicPath: epicOf(g, d)?.path ?? null };
      }),
    candidates: { task, ops: assigneeCandidates(entries, collaborators, "ops-task", null) },
  };
}

function summarize(state: RepoState, input: BreakdownInput, docs: PlannedDoc[]): string {
  const find = (type: "epic" | "story") => docs.find((d) => d.type === type)?.id;
  const idAt = (p: string | undefined) => (p ? state.docs.find((d) => d.path === p)?.id : undefined);
  const storyExisting = input.story && "existing" in input.story ? input.story.existing : undefined;
  const epicExisting = input.epic && "existing" in input.epic ? input.epic.existing : undefined;
  const existingStory = storyExisting ? state.docs.find((d) => d.path === storyExisting) : undefined;
  const parentEpic = existingStory ? epicOf(buildGraph(state.docs), existingStory) : undefined;
  const epicId = find("epic") ?? (storyExisting ? parentEpic?.id : idAt(epicExisting)) ?? undefined;
  const storyId = find("story") ?? idAt(storyExisting);
  const scope = [epicId, storyId].filter(Boolean).join(" ▸ ");
  const count = docs.filter((d) => d.type === "task" || d.type === "ops-task").length;
  const t = contentT(state);
  const what =
    count > 0 ? t.t("content.breakdownTasks", { count }) : t.t("content.breakdownDocs", { count: docs.length });
  const prefix = scope ? `${scope} ` : "";
  return `pm: ${prefix}${what}`;
}

function existingRefsProblem(state: RepoState, input: BreakdownInput): Msg | null {
  const story = input.story && "existing" in input.story ? { path: input.story.existing, type: "story" } : null;
  const epicRef = input.epic && "existing" in input.epic ? { path: input.epic.existing, type: "epic" } : null;
  for (const ref of [story, story ? null : epicRef]) {
    if (!ref) continue;
    if (state.docs.find((doc) => doc.path === ref.path)?.type !== ref.type) return INVALID_REQUEST_MESSAGE;
    const locked = lockReason(state, ref.path);
    if (locked) return locked;
  }
  return null;
}

function checkItems(
  pool: Awaited<ReturnType<typeof loadCandidatePool>>,
  input: BreakdownInput["items"],
): { items: BreakdownInput["items"] } | { error: Msg } {
  const items: BreakdownInput["items"] = [];
  for (const item of input) {
    if (item.type !== "task" && item.type !== "ops-task") return { error: INVALID_REQUEST_MESSAGE };
    const layer = item.type === "task" ? item.layer : null;
    const badLayer = layerProblem(layer);
    if (badLayer) return { error: badLayer };
    const assignee = item.assignee || null;
    // 담당자 후보 위반은 WORK §5.2가 `잘못된 요청입니다`로 고정한다.
    if (assigneeProblemIn(pool, item.type, layer, assignee)) return { error: INVALID_REQUEST_MESSAGE };
    items.push({ ...item, layer, assignee });
  }
  return { items };
}

export async function createBreakdown(
  vcs: VcsClient,
  state: RepoState,
  input: BreakdownInput,
  startPath: string,
): Promise<WriteResult> {
  const d = can("work.create", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason);
  const requirements = [...new Set(input.requirements)];
  if (requirements.length === 0) return invalid(NOT_APPROVED_MESSAGE);
  // 시작 FR/NFR은 해제할 수 없다(WORK §5.2). 폼을 조작해 빼면 거부한다.
  if (!requirements.includes(startPath)) return invalid(INVALID_REQUEST_MESSAGE);
  const reqDocs = requirements.map((p) => state.docs.find((doc) => doc.path === p));
  if (reqDocs.some((doc) => !doc || !isApprovedMerged(doc))) return invalid(NOT_APPROVED_MESSAGE);

  const refsBad = existingRefsProblem(state, input);
  if (refsBad) return invalid(refsBad);

  const pool = await loadCandidatePool(vcs, state);
  const checked = checkItems(pool, input.items);
  if ("error" in checked) return invalid(checked.error);
  const items = checked.items;
  const planInput: BreakdownInput = { ...input, requirements, items };

  // state는 재사용한다. 앞 시도에서 계획한 경로는 extraUsed로 제외된다.
  return withNumberRetry(async (extraUsed) => {
    const plan = planBreakdown(planInput, [...state.allDocPaths, ...extraUsed]);
    if ("error" in plan) return { result: invalid(plan.error), paths: [] };
    const { docs } = plan;
    const first = summarize(state, planInput, docs);
    const list = docs.map((doc) => `- ${doc.id} ${doc.title}`).join("\n");
    const result = await commitOrPropose(vcs, state, {
      message: `${first}\n\n${list}`,
      title: first,
      files: docs.map((doc) => ({ path: doc.path, content: doc.content, baseBlobSha: null })),
    });
    const paths = docs.map((doc) => doc.path);
    if (!result.ok) return { result, paths };
    return {
      paths,
      result: {
        ok: true,
        message: msg("write.breakdown.created", { count: docs.length, via: viaSuffix(result) }),
        links: [
          ...docs.map((doc) => ({ label: doc.id, url: docHref(state.ref.owner, state.ref.name, doc.path) })),
          ...result.links,
        ],
      },
    };
  });
}
