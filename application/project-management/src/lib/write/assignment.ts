import { assigneeCandidates } from "@/lib/pm/assignees";
import { LAYERS } from "@/lib/pm/members-write";
import type { BoardType } from "@/lib/pm/transitions";
import type { VcsClient } from "@/lib/vcs";
import { loadCandidatePool } from "./breakdown";
import type { RepoState } from "./context";

export const LAYER_PROBLEM = "레이어를 확인하세요";
export const ASSIGNEE_PROBLEM = "담당자를 후보에서 고르세요";

export const layerProblem = (layer: string | null): string | null =>
  layer !== null && !(LAYERS as readonly string[]).includes(layer) ? LAYER_PROBLEM : null;

export async function assigneeProblem(
  vcs: VcsClient,
  state: RepoState,
  type: BoardType,
  layer: string | null,
  assignee: string | null,
): Promise<string | null> {
  if (assignee === null) return null;
  const { entries, collaborators } = await loadCandidatePool(vcs, state);
  return assigneeCandidates(entries, collaborators, type, layer).includes(assignee) ? null : ASSIGNEE_PROBLEM;
}
