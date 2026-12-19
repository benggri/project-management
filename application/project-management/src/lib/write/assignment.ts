import { msg, type Msg } from "@/i18n/types";
import { assigneeCandidates } from "@/lib/pm/assignees";
import { parseMembers, type MemberEntry } from "@/lib/pm/members";
import { LAYERS } from "@/lib/pm/members-write";
import { parseDocument } from "@/lib/pm/okf";
import type { BoardType } from "@/lib/pm/transitions";
import { VcsForbiddenError, type Member, type VcsClient } from "@/lib/vcs";
import type { RepoState } from "./context";

export const LAYER_PROBLEM = msg("write.layerProblem");
export const ASSIGNEE_PROBLEM = msg("write.assigneeProblem");

export interface CandidatePool {
  entries: MemberEntry[];
  collaborators: Member[] | null;
}

export async function loadCandidatePool(vcs: VcsClient, state: RepoState): Promise<CandidatePool> {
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

export const layerProblem = (layer: string | null): Msg | null =>
  layer !== null && !(LAYERS as readonly string[]).includes(layer) ? LAYER_PROBLEM : null;

export const assigneeProblemIn = (
  pool: CandidatePool,
  type: BoardType,
  layer: string | null,
  assignee: string | null,
): Msg | null =>
  assignee === null || assigneeCandidates(pool.entries, pool.collaborators, type, layer).includes(assignee)
    ? null
    : ASSIGNEE_PROBLEM;

export async function assigneeProblem(
  vcs: VcsClient,
  state: RepoState,
  type: BoardType,
  layer: string | null,
  assignee: string | null,
): Promise<Msg | null> {
  if (assignee === null) return null;
  return assigneeProblemIn(await loadCandidatePool(vcs, state), type, layer, assignee);
}
