import { compareIds } from "@/lib/pm/compare";
import type { DocGraph } from "@/lib/pm/graph";
import { isRetired } from "@/lib/pm/lifecycle";
import { STATUSES, docIdFromPath, type ParsedDoc } from "@/lib/pm/okf";
import type { Decision } from "@/lib/pm/permissions";
import { BOARD_TYPES, type BoardType } from "@/lib/pm/transitions";

export interface BoardCard {
  path: string;
  id: string;
  title: string;
  type: BoardType;
  status: string | null;
  rawStatus: string | null;
  assignee: string | null;
  layer: string | null;
  storyPath: string | null;
  storyLabel: string | null;
  review: { id: string; url: string } | null;
  lock: string | null;
}

export interface BoardChange {
  path: string;
  status?: { from: string | null; to: string };
  assignee?: { from: string | null; to: string | null };
}

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const idOf = (d: ParsedDoc) => d.id ?? d.path;

function chainOf(g: DocGraph, doc: ParsedDoc): { story: ParsedDoc | null; epic: ParsedDoc | null } {
  let story: ParsedDoc | null = null;
  let epic: ParsedDoc | null = null;
  for (let p = g.parentOf(doc.path); p; p = g.parentOf(p.path)) {
    if (p.type === "story" && !story) story = p;
    else if (p.type === "epic" && !epic) epic = p;
  }
  return { story, epic };
}

// 문서의 상위 Epic(Story의 Epic 포함). 보드·BUG·분해 화면이 같은 규칙을 쓴다.
export const epicOf = (g: DocGraph, doc: ParsedDoc): ParsedDoc | null => chainOf(g, doc).epic;

export function storyChain(g: DocGraph, doc: ParsedDoc): { storyPath: string | null; storyLabel: string | null } {
  const { story, epic } = chainOf(g, doc);
  const labels = [epic, story].filter((d): d is ParsedDoc => d !== null).map(idOf);
  return { storyPath: story?.path ?? null, storyLabel: labels.length ? labels.join(" ▸ ") : null };
}

export function buildBoardCards(
  g: DocGraph,
  opts: { review: (path: string) => BoardCard["review"]; lock: (path: string) => string | null },
): BoardCard[] {
  return g.docs
    .filter((d) => (BOARD_TYPES as readonly string[]).includes(d.type) && !isRetired(d))
    .map((d): BoardCard => {
      const type = d.type as BoardType;
      return {
        path: d.path,
        id: idOf(d),
        title: d.title ?? idOf(d),
        type,
        status: d.status !== null && STATUSES[type].includes(d.status) ? d.status : null,
        rawStatus: d.status,
        assignee: str(d.fields["x-pm-assignee"]),
        layer: str(d.fields["x-pm-layer"]),
        ...storyChain(g, d),
        review: opts.review(d.path),
        lock: opts.lock(d.path),
      };
    })
    .sort((a, b) => compareIds(a.id, b.id));
}

export function applyPending(cards: BoardCard[], pending: BoardChange[]): BoardCard[] {
  const byPath = new Map(pending.map((c) => [c.path, c]));
  return cards.map((card) => {
    const c = byPath.get(card.path);
    if (!c) return card;
    return {
      ...card,
      status: c.status ? c.status.to : card.status,
      assignee: c.assignee ? c.assignee.to : card.assignee,
    };
  });
}

export const missingMessage = (path: string) => `${docIdFromPath(path) ?? path}을(를) 찾을 수 없어 대기에서 뺐습니다`;

// 변경이 가정한 값이 현재와 다르면 문구를, 같으면 null을 준다.
export function staleMessage(
  change: BoardChange,
  id: string,
  current: { status: string | null; assignee: string | null },
  label: (s: string | null) => string,
): string | null {
  if (change.status && change.status.from !== current.status) {
    return `다른 사람이 먼저 바꿨습니다: ${id} ${label(change.status.from)} → ${label(current.status)}`;
  }
  if (change.assignee && change.assignee.from !== current.assignee) {
    return `다른 사람이 먼저 바꿨습니다: ${id} 담당 ${change.assignee.from ?? "없음"} → ${current.assignee ?? "없음"}`;
  }
  return null;
}

export function reapplyPending(
  pending: BoardChange[],
  cards: BoardCard[],
  label: (s: string | null) => string,
): { kept: BoardChange[]; dropped: { change: BoardChange; message: string }[] } {
  const byPath = new Map(cards.map((c) => [c.path, c]));
  const kept: BoardChange[] = [];
  const dropped: { change: BoardChange; message: string }[] = [];
  for (const change of pending) {
    const card = byPath.get(change.path);
    const message = !card
      ? missingMessage(change.path)
      : (card.lock ?? staleMessage(change, card.id, { status: card.rawStatus, assignee: card.assignee }, label));
    if (message) dropped.push({ change, message });
    else kept.push(change);
  }
  return { kept, dropped };
}

export function describeChange(c: BoardChange, card: BoardCard): string {
  const parts: string[] = [];
  if (c.status) parts.push(`${c.status.from ?? "없음"} → ${c.status.to}`);
  if (c.assignee) parts.push(`담당 ${c.assignee.from ?? "없음"} → ${c.assignee.to ?? "없음"}`);
  return `- ${card.id}: ${parts.join(", ")}`;
}

// 방향으로 가장 가까운, 놓을 수 있는 열. 상태 없음(null) 열은 목적지가 될 수 없다.
export function nextAllowedColumn(
  columns: (string | null)[],
  card: BoardCard,
  dir: -1 | 1,
  allowed: (to: string) => Decision,
): string | null {
  for (let i = columns.indexOf(card.status) + dir; i >= 0 && i < columns.length; i += dir) {
    const to = columns[i];
    if (to !== null && allowed(to).allowed) return to;
  }
  return null;
}
