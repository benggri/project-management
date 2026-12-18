import { assigneeCandidates } from "@/lib/pm/assignees";
import { NOT_APPROVED_MESSAGE, planBreakdown, type BreakdownInput, type PlannedDoc } from "@/lib/pm/breakdown";
import { docHref } from "@/lib/pm/detail";
import { parseMembers, type MemberEntry } from "@/lib/pm/members";
import { LAYERS } from "@/lib/pm/members-write";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { can, type Decision } from "@/lib/pm/permissions";
import { VcsForbiddenError, type Member, type VcsClient } from "@/lib/vcs";
import { permissionContext, type RepoState } from "./context";
import { commitOrPropose, lockReason } from "./direct";
import { INVALID_REQUEST_MESSAGE, forbidden, invalid, type WriteResult } from "./result";

const MAX_ATTEMPTS = 3;
export { NOT_APPROVED_MESSAGE };

export interface BreakdownData {
  start: { id: string; title: string; path: string };
  decision: Decision;
  requirementChoices: { path: string; id: string; title: string }[];
  epics: { path: string; id: string; title: string }[];
  stories: { path: string; id: string; title: string; epicPath: string | null }[];
  candidates: { task: Record<string, string[]>; ops: string[] };
}

const isRequirement = (d: ParsedDoc) => d.type === "functional-requirement" || d.type === "non-functional-requirement";
// 열린 PR에만 있거나 열린 PR이 바꾸는 문서(review 겹침)는 병합된 것이 아니다.
const isApprovedMerged = (d: ParsedDoc) => isRequirement(d) && d.status === "approved" && !d.review;
const brief = (d: ParsedDoc) => ({ path: d.path, id: d.id ?? d.path, title: d.title ?? d.id ?? d.path });

async function loadCandidatePool(
  vcs: VcsClient,
  state: RepoState,
): Promise<{ entries: MemberEntry[]; collaborators: Member[] | null }> {
  let entries: MemberEntry[] = [];
  if (state.membersPath) {
    const file = await vcs.readFile(state.ref, state.repo.defaultBranch, state.membersPath);
    const doc = file ? parseDocument({ path: state.membersPath, content: file.content }) : null;
    entries = parseMembers(doc ?? undefined).entries;
  }
  let collaborators: Member[] | null = null;
  try {
    collaborators = await vcs.listMembers(state.ref);
  } catch (e) {
    if (!(e instanceof VcsForbiddenError)) throw e;
  }
  return { entries, collaborators };
}

export function breakdownDecision(state: RepoState, doc: ParsedDoc): Decision {
  const decision = can("work.create", permissionContext(state));
  return decision.allowed && !isApprovedMerged(doc) ? { allowed: false, reason: NOT_APPROVED_MESSAGE } : decision;
}

export async function loadBreakdown(vcs: VcsClient, state: RepoState, startId: string): Promise<BreakdownData | null> {
  const start = state.docs.find((d) => d.id === startId && isRequirement(d));
  if (!start) return null;
  const decision = breakdownDecision(state, start);
  const epicPaths = new Set(state.docs.filter((d) => d.type === "epic").map((d) => d.path));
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
        const parts = d.path.split("/");
        const epicPath = parts[parts.length - 3] === "story" ? `${parts.slice(0, -3).join("/")}/epic.md` : null;
        return { ...brief(d), epicPath: epicPath && epicPaths.has(epicPath) ? epicPath : null };
      }),
    candidates: { task, ops: assigneeCandidates(entries, collaborators, "ops-task", null) },
  };
}

function summarize(state: RepoState, input: BreakdownInput, docs: PlannedDoc[]): string {
  const find = (type: "epic" | "story") => docs.find((d) => d.type === type)?.id;
  const idAt = (p: string | undefined) => (p ? state.docs.find((d) => d.path === p)?.id : undefined);
  const storyExisting = input.story && "existing" in input.story ? input.story.existing : undefined;
  const epicExisting = input.epic && "existing" in input.epic ? input.epic.existing : undefined;
  // 기존 Story의 상위 Epic = Story 폴더를 품은 폴더의 epic.md
  const parentEpic = storyExisting
    ? state.docs.find((d) => d.type === "epic" && storyExisting.startsWith(`${d.path.slice(0, d.path.lastIndexOf("/"))}/`))
    : undefined;
  const epicId = find("epic") ?? (storyExisting ? parentEpic?.id : idAt(epicExisting)) ?? undefined;
  const storyId = find("story") ?? idAt(storyExisting);
  const scope = [epicId, storyId].filter(Boolean).join(" ▸ ");
  const count = docs.filter((d) => d.type === "task" || d.type === "ops-task").length;
  const what = count > 0 ? `작업 ${count}건 추가` : `문서 ${docs.length}건 추가`;
  return `pm: ${scope ? `${scope} ` : ""}${what}`;
}

export async function createBreakdown(vcs: VcsClient, state: RepoState, input: BreakdownInput): Promise<WriteResult> {
  const d = can("work.create", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason);
  const requirements = [...new Set(input.requirements)];
  const reqDocs = requirements.map((p) => state.docs.find((doc) => doc.path === p));
  if (reqDocs.length === 0 || reqDocs.some((doc) => !doc || !isApprovedMerged(doc))) return invalid(NOT_APPROVED_MESSAGE);

  const refs = [
    input.story && "existing" in input.story ? { path: input.story.existing, type: "story" } : null,
    input.story && "existing" in input.story ? null : input.epic && "existing" in input.epic ? { path: input.epic.existing, type: "epic" } : null,
  ];
  for (const ref of refs) {
    if (!ref) continue;
    if (state.docs.find((doc) => doc.path === ref.path)?.type !== ref.type) return invalid(INVALID_REQUEST_MESSAGE);
    const locked = lockReason(state, ref.path);
    if (locked) return invalid(locked);
  }

  const { entries, collaborators } = await loadCandidatePool(vcs, state);
  const items: BreakdownInput["items"] = [];
  for (const item of input.items) {
    if (item.type !== "task" && item.type !== "ops-task") return invalid(INVALID_REQUEST_MESSAGE);
    const layer = item.type === "task" ? item.layer : null;
    if (layer !== null && !(LAYERS as readonly string[]).includes(layer)) return invalid(INVALID_REQUEST_MESSAGE);
    let assignee: string | null = null;
    if (item.assignee) {
      assignee = assigneeCandidates(entries, collaborators, item.type, layer).find((c) => c === item.assignee) ?? null;
      if (!assignee) return invalid(INVALID_REQUEST_MESSAGE);
    }
    items.push({ ...item, layer, assignee });
  }
  const planInput: BreakdownInput = { ...input, requirements, items };

  // state는 재사용한다. 앞 시도에서 계획한 경로는 extraUsed로 제외된다.
  const extraUsed: string[] = [];
  let result: WriteResult | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const plan = planBreakdown(planInput, [...state.allDocPaths, ...extraUsed]);
    if ("error" in plan) return invalid(plan.error);
    const { docs } = plan;
    const first = summarize(state, planInput, docs);
    result = await commitOrPropose(vcs, state, {
      message: `${first}\n\n${docs.map((doc) => `- ${doc.id} ${doc.title}`).join("\n")}`,
      title: first,
      files: docs.map((doc) => ({ path: doc.path, content: doc.content, baseBlobSha: null })),
    });
    if (result.ok) {
      const via = result.message === "저장소에 반영했습니다" ? "" : ` · ${result.message}`;
      return {
        ok: true,
        message: `문서 ${docs.length}건을 만들었습니다${via}`,
        links: [
          ...docs.map((doc) => ({ label: doc.id, url: docHref(state.ref.owner, state.ref.name, doc.path) })),
          ...result.links,
        ],
      };
    }
    if (result.code !== "conflict") return result;
    extraUsed.push(...docs.map((doc) => doc.path));
  }
  return result!;
}
