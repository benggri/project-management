import { msg, type Msg, type MsgParam } from "@/i18n/types";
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
import { assigneeProblemIn, loadCandidatePool } from "./assignment";
import { contentT, permissionContext, type RepoState } from "./context";
import { commitOrPropose, directTarget, lockReason, readForWrite, type WriteBase } from "./direct";
import { INVALID_REQUEST_MESSAGE, NOT_ON_DIRECT_BRANCH_MESSAGE, forbidden, invalid, type WriteResult } from "./result";

export const MAX_BOARD_CHANGES = 50;
export const TOO_MANY_CHANGES_MESSAGE = msg("write.board.tooMany", { count: MAX_BOARD_CHANGES });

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
  stale: { path: string; message: Msg }[];
  rejected: { path: string; message: Msg }[];
}

function boardCards(state: RepoState) {
  const target = directTarget(state).changeRequest;
  // 대상 pm:direct PR이 건드린 문서는 PR 브랜치 내용이 화면과 저장의 기준이다(readForWrite와 같다).
  const inPr = new Map<string, ParsedDoc>();
  for (const raw of state.changeRequests.find((c) => c.changeRequest.id === target?.id)?.docs ?? []) {
    const doc = parseDocument(raw);
    if (doc && target?.changedPaths.includes(raw.path)) inPr.set(raw.path, doc);
  }
  // PR이 지운 문서(changedPaths에는 있으나 PR 문서에는 없음)는 보드에서 뺀다. 일부만 읽은 PR은 판단하지 않는다.
  const prDocs = state.changeRequests.find((c) => c.changeRequest.id === target?.id);
  const deleted = new Set(
    prDocs && !prDocs.filesTruncated ? target!.changedPaths.filter((p) => !prDocs.docs.some((d) => d.path === p)) : [],
  );
  const g = buildGraph(state.docs.filter((d) => !deleted.has(d.path)).map((d) => inPr.get(d.path) ?? d));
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

const cardProblem = (id: string, problem: Msg): Msg => msg("write.board.cardProblem", { id, problem });

const fail = (result: WriteResult, stale: BoardSaveResult["stale"] = [], rejected: BoardSaveResult["rejected"] = []) => ({
  result,
  stale,
  rejected,
});

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const strOrNull = (v: unknown) => v === null || typeof v === "string";

const wellFormed = (c: BoardChange) => {
  if (!isObject(c) || typeof c.path !== "string" || (c.status === undefined && c.assignee === undefined)) return false;
  if (c.status !== undefined) {
    const s: unknown = c.status;
    if (!isObject(s) || !strOrNull(s.from) || typeof s.to !== "string" || s.to === "") return false;
  }
  if (c.assignee !== undefined) {
    const a: unknown = c.assignee;
    if (!isObject(a) || !strOrNull(a.from) || !strOrNull(a.to)) return false;
  }
  return true;
};

type ChangeProblem = { message: Msg; denied: boolean };

function statusProblem(
  status: NonNullable<BoardChange["status"]>,
  card: BoardCard,
  state: RepoState,
  ctx: ReturnType<typeof permissionContext>,
): ChangeProblem | null {
  if (status.from === status.to) return { message: cardProblem(card.id, msg("pm.board.sameStatus")), denied: false };
  const base = can("work.status", ctx);
  const d = base.allowed
    ? canTransition({
        type: card.type,
        from: status.from,
        to: status.to,
        assignee: card.assignee,
        viewer: state.viewer.login,
        roles: state.roles,
      })
    : base;
  return d.allowed ? null : { message: cardProblem(card.id, d.reason), denied: true };
}

function assigneeChangeProblem(
  assignee: NonNullable<BoardChange["assignee"]>,
  card: BoardCard,
  ctx: ReturnType<typeof permissionContext>,
  pool: Awaited<ReturnType<typeof loadCandidatePool>>,
): ChangeProblem | null {
  const d = can("work.assign", ctx);
  if (!d.allowed) return { message: cardProblem(card.id, d.reason), denied: true };
  const problem =
    assignee.to === assignee.from
      ? INVALID_REQUEST_MESSAGE
      : assigneeProblemIn(pool, card.type, card.layer, assignee.to);
  return problem ? { message: cardProblem(card.id, problem), denied: false } : null;
}

function changeProblem(
  change: BoardChange,
  card: BoardCard,
  state: RepoState,
  ctx: ReturnType<typeof permissionContext>,
  pool: Awaited<ReturnType<typeof loadCandidatePool>>,
): ChangeProblem | null {
  if (card.lock) return { message: card.lock, denied: true };
  const status = change.status ? statusProblem(change.status, card, state, ctx) : null;
  if (status) return status;
  return change.assignee ? assigneeChangeProblem(change.assignee, card, ctx, pool) : null;
}

export async function saveBoard(
  vcs: VcsClient,
  state: RepoState,
  changes: BoardChange[],
  label: (s: string | null) => MsgParam,
  // 호출자가 이미 읽은 문서 내용(경로별). 있으면 다시 읽지 않는다.
  prefetched?: Map<string, WriteBase>,
): Promise<BoardSaveResult> {
  if (changes.length === 0 || !changes.every(wellFormed) || new Set(changes.map((c) => c.path)).size !== changes.length) {
    return fail(invalid(INVALID_REQUEST_MESSAGE));
  }
  if (changes.length > MAX_BOARD_CHANGES) return fail(invalid(TOO_MANY_CHANGES_MESSAGE));

  const { cards } = boardCards(state);
  const byPath = new Map(cards.map((c) => [c.path, c]));
  const ctx = permissionContext(state);
  const pool = await loadCandidatePool(vcs, state);
  const stale: BoardSaveResult["stale"] = [];
  const rejected: BoardSaveResult["rejected"] = [];
  let denied = false;
  const reject = (path: string, message: Msg, isDenied: boolean) => {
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
    const message = staleMessage(change, card.id, { status: card.rawStatus, assignee: card.assignee }, label);
    if (message) {
      stale.push({ path: change.path, message });
      continue;
    }
    const problem = changeProblem(change, card, state, ctx, pool);
    if (problem) {
      reject(change.path, problem.message, problem.denied);
      continue;
    }
    planned.push({ change, card });
  }
  if (rejected.length > 0) {
    const first = rejected[0].message;
    return fail(denied ? forbidden(first) : invalid(first), stale, rejected);
  }

  const bases = await Promise.all(
    planned.map(async ({ change }) => prefetched?.get(change.path) ?? readForWrite(vcs, state, change.path)),
  );
  const files: { path: string; content: string; baseBlobSha: string | null }[] = [];
  planned.forEach(({ change, card }, i) => {
    const base = bases[i];
    if (!base) {
      stale.push({ path: change.path, message: missingMessage(change.path) });
      return;
    }
    if (base.baseBlobSha === null) {
      reject(change.path, cardProblem(card.id, NOT_ON_DIRECT_BRANCH_MESSAGE), false);
      return;
    }
    const doc = parseDocument({ path: change.path, content: base.content });
    const current = {
      status: doc?.status ?? null,
      assignee: typeof doc?.fields["x-pm-assignee"] === "string" ? (doc.fields["x-pm-assignee"] as string) || null : null,
    };
    const message = staleMessage(change, card.id, current, label);
    if (message) {
      stale.push({ path: change.path, message });
      return;
    }
    const patch: Record<string, unknown> = {};
    if (change.status) patch["x-pm-status"] = change.status.to;
    if (change.assignee) patch["x-pm-assignee"] = change.assignee.to ?? undefined;
    files.push({ path: change.path, content: setFields(base.content, patch), baseBlobSha: base.baseBlobSha });
  });
  if (rejected.length > 0) return fail(invalid(rejected[0].message), stale, rejected);
  if (stale.length > 0) {
    const order = (path: string) => changes.findIndex((c) => c.path === path);
    stale.sort((a, b) => order(a.path) - order(b.path));
    return fail({ ok: false, code: "conflict", message: stale[0].message, links: [] }, stale);
  }

  const t = contentT(state);
  const title = t.t("content.boardTitle", { count: planned.length });
  const result = await commitOrPropose(vcs, state, {
    title,
    message: `${title}\n\n${planned.map((p) => t.msg(describeChange(p.change, p.card))).join("\n")}`,
    files,
  });
  return fail(result);
}
