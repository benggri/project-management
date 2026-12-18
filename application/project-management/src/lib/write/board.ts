import { assigneeCandidates } from "@/lib/pm/assignees";
import {
  buildBoardCards,
  describeChange,
  missingMessage,
  staleMessage,
  storyChain,
  type BoardCard,
  type BoardChange,
} from "@/lib/pm/board";
import { buildGraph } from "@/lib/pm/graph";
import type { Role } from "@/lib/pm/members";
import { LAYERS } from "@/lib/pm/members-write";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { setFields } from "@/lib/pm/okf-write";
import { can, type Decision } from "@/lib/pm/permissions";
import { canTransition } from "@/lib/pm/transitions";
import type { VcsClient } from "@/lib/vcs";
import { loadCandidatePool } from "./breakdown";
import { permissionContext, type RepoState } from "./context";
import { commitOrPropose, directTarget, lockReason, readForWrite } from "./direct";
import { INVALID_REQUEST_MESSAGE, forbidden, invalid, type WriteResult } from "./result";

export const MAX_BOARD_CHANGES = 50;
export const TOO_MANY_CHANGES_MESSAGE = `한 번에 ${MAX_BOARD_CHANGES}건까지 저장할 수 있습니다`;

export interface BoardData {
  cards: BoardCard[];
  viewer: string;
  roles: Role[];
  canEdit: Decision;
  canAssign: Decision;
  candidates: { task: Record<string, string[]>; bug: Record<string, string[]>; ops: string[] };
  stories: { path: string; label: string }[];
}

export interface BoardSaveResult {
  result: WriteResult;
  stale: { path: string; message: string }[];
  rejected: { path: string; message: string }[];
}

const rawLabel = (s: string | null) => s ?? "상태 없음";

function boardCards(state: RepoState) {
  const target = directTarget(state).changeRequest;
  // 대상 pm:direct PR이 건드린 문서는 PR 브랜치 내용이 화면과 저장의 기준이다(readForWrite와 같다).
  const inPr = new Map<string, ParsedDoc>();
  for (const raw of state.changeRequests.find((c) => c.changeRequest.id === target?.id)?.docs ?? []) {
    const doc = parseDocument(raw);
    if (doc && target?.changedPaths.includes(raw.path)) inPr.set(raw.path, doc);
  }
  const g = buildGraph(state.docs.map((d) => inPr.get(d.path) ?? d));
  const cards = buildBoardCards(g, {
    review: (path) => (target?.changedPaths.includes(path) ? { id: target.id, url: target.url } : null),
    lock: (path) => lockReason(state, path),
  });
  return { g, cards };
}

export async function loadBoard(vcs: VcsClient, state: RepoState): Promise<BoardData> {
  const { g, cards } = boardCards(state);
  const { entries, collaborators } = await loadCandidatePool(vcs, state);
  const byLayer = (type: "task" | "bug") => {
    const out: Record<string, string[]> = { "": assigneeCandidates(entries, collaborators, type, null) };
    for (const layer of LAYERS) out[layer] = assigneeCandidates(entries, collaborators, type, layer);
    return out;
  };
  const ctx = permissionContext(state);
  return {
    cards,
    viewer: state.viewer.login,
    roles: state.roles,
    canEdit: can("work.status", ctx),
    canAssign: can("work.assign", ctx),
    candidates: { task: byLayer("task"), bug: byLayer("bug"), ops: assigneeCandidates(entries, collaborators, "ops-task", null) },
    stories: g.docs
      .filter((d) => d.type === "story")
      .map((d) => ({ path: d.path, label: [storyChain(g, d).storyLabel, d.id ?? d.path].filter(Boolean).join(" ▸ ") })),
  };
}

const fail = (result: WriteResult, stale: BoardSaveResult["stale"] = [], rejected: BoardSaveResult["rejected"] = []) => ({
  result,
  stale,
  rejected,
});

const wellFormed = (c: BoardChange) =>
  typeof c?.path === "string" &&
  (c.status !== undefined || c.assignee !== undefined) &&
  (c.status === undefined || typeof c.status.to === "string") &&
  (c.assignee === undefined || c.assignee.to === null || typeof c.assignee.to === "string");

export async function saveBoard(vcs: VcsClient, state: RepoState, changes: BoardChange[]): Promise<BoardSaveResult> {
  if (changes.length === 0 || !changes.every(wellFormed) || new Set(changes.map((c) => c.path)).size !== changes.length) {
    return fail(invalid(INVALID_REQUEST_MESSAGE));
  }
  if (changes.length > MAX_BOARD_CHANGES) return fail(invalid(TOO_MANY_CHANGES_MESSAGE));

  const { cards } = boardCards(state);
  const byPath = new Map(cards.map((c) => [c.path, c]));
  const ctx = permissionContext(state);
  const { entries, collaborators } = await loadCandidatePool(vcs, state);
  const stale: BoardSaveResult["stale"] = [];
  const rejected: BoardSaveResult["rejected"] = [];
  let denied = false;
  const reject = (path: string, message: string, isDenied: boolean) => {
    rejected.push({ path, message });
    denied ||= isDenied;
  };
  const planned: { change: BoardChange; card: BoardCard }[] = [];

  for (const change of changes) {
    const card = byPath.get(change.path);
    if (!card) {
      stale.push({ path: change.path, message: missingMessage(change.path) });
      continue;
    }
    const message = staleMessage(change, card.id, { status: card.rawStatus, assignee: card.assignee }, rawLabel);
    if (message) {
      stale.push({ path: change.path, message });
      continue;
    }
    if (card.lock) {
      reject(change.path, card.lock, true);
      continue;
    }
    if (change.status) {
      const base = can("work.status", ctx);
      const d = base.allowed
        ? canTransition({
            type: card.type,
            from: change.status.from,
            to: change.status.to,
            assignee: card.assignee,
            viewer: state.viewer.login,
            roles: state.roles,
          })
        : base;
      if (!d.allowed) {
        reject(change.path, `${card.id}: ${d.reason}`, true);
        continue;
      }
    }
    if (change.assignee) {
      const d = can("work.assign", ctx);
      if (!d.allowed) {
        reject(change.path, `${card.id}: ${d.reason}`, true);
        continue;
      }
      const to = change.assignee.to;
      const candidates = assigneeCandidates(entries, collaborators, card.type, card.layer);
      if (to === change.assignee.from || (to !== null && !candidates.includes(to))) {
        reject(change.path, INVALID_REQUEST_MESSAGE, false);
        continue;
      }
    }
    planned.push({ change, card });
  }
  if (rejected.length > 0) {
    const first = rejected[0].message;
    return fail(denied ? forbidden(first) : invalid(first), stale, rejected);
  }

  const files: { path: string; content: string; baseBlobSha: string | null }[] = [];
  for (const { change, card } of planned) {
    const base = await readForWrite(vcs, state, change.path);
    if (!base) {
      stale.push({ path: change.path, message: missingMessage(change.path) });
      continue;
    }
    const doc = parseDocument({ path: change.path, content: base.content });
    const current = {
      status: doc?.status ?? null,
      assignee: typeof doc?.fields["x-pm-assignee"] === "string" ? (doc.fields["x-pm-assignee"] as string) : null,
    };
    const message = staleMessage(change, card.id, current, rawLabel);
    if (message) {
      stale.push({ path: change.path, message });
      continue;
    }
    const patch: Record<string, unknown> = {};
    if (change.status) patch["x-pm-status"] = change.status.to;
    if (change.assignee) patch["x-pm-assignee"] = change.assignee.to ?? undefined;
    files.push({ path: change.path, content: setFields(base.content, patch), baseBlobSha: base.baseBlobSha });
  }
  if (stale.length > 0) {
    const order = (path: string) => changes.findIndex((c) => c.path === path);
    stale.sort((a, b) => order(a.path) - order(b.path));
    return fail({ ok: false, code: "conflict", message: stale[0].message, links: [] }, stale);
  }

  const title = `pm: 상태·담당자 변경 ${planned.length}건`;
  const result = await commitOrPropose(vcs, state, {
    title,
    message: `${title}\n\n${planned.map((p) => describeChange(p.change, p.card)).join("\n")}`,
    files,
  });
  return fail(result);
}
