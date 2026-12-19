"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { BoardCardView, cardName, type MenuOption } from "@/components/board/board-card";
import { BoardFilters, type BoardFilterValues } from "@/components/board/board-filters";
import { useT } from "@/i18n/client";
import { MsgText } from "@/i18n/msg-text";
import { msg, type Msg } from "@/i18n/types";
import { statusLabel } from "@/components/dashboard/status-labels";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { Alert, AlertDescription, Button } from "@/components/shared/ui";
import { WriteResultView } from "@/components/write/write-result";
import {
  applyPending,
  nextAllowedColumn,
  reapplyPending,
  type BoardCard,
  type BoardChange,
} from "@/lib/pm/board";
import { STATUSES } from "@/lib/pm/okf";
import type { Decision } from "@/lib/pm/permissions";
import { BOARD_TYPES, canTransition } from "@/lib/pm/transitions";
import { docHref } from "@/lib/pm/detail";
import { cn } from "@/lib/utils";
import { compareStrings } from "@/lib/strings";
import type { BoardData, BoardSaveResult } from "@/lib/write/board";

type Note = { path: string; message: Msg };

const label = (s: string | null): Msg | string => statusLabel(s)?.label ?? s ?? msg("status.none");
const ALLOW: Decision = { allowed: true, via: "user" };
const NO_STATUS_REASON = msg("pm.board.noStatusColumn");
const NO_MOVABLE_COLUMN = msg("pm.board.noMovableColumn");
const NONE_KEY = "__none__";

const mergeNotes = (a: Note[], b: Note[]) => [...a, ...b.filter((n) => !a.some((x) => x.path === n.path))];

function Column({
  status,
  count,
  dragging,
  reason,
  children,
}: Readonly<{
  status: string | null;
  count: number;
  dragging: boolean;
  reason: Msg | null;
  children: React.ReactNode;
}>) {
  const refused = dragging && reason !== null;
  const { setNodeRef, isOver } = useDroppable({ id: status ?? NONE_KEY, disabled: refused });
  const t = useT();
  const name = t.msg(label(status));
  return (
    <section
      ref={setNodeRef}
      className={cn(
        "flex min-h-48 min-w-0 flex-col gap-2 rounded-xl border bg-muted/40 p-2",
        refused && "opacity-50",
        isOver && !refused && "ring-2 ring-ring",
      )}
    >
      <header>
        <h2 className="text-sm font-semibold">
          {name} <span className="font-normal text-muted-foreground">{count}</span>
        </h2>
        {refused ? (
          <p className="text-xs text-muted-foreground">
            <MsgText msg={reason} />
          </p>
        ) : null}
      </header>
      <ul aria-label={t.t("board.columnCount", { name, count })} className="flex flex-1 flex-col gap-2">
        {children}
      </ul>
    </section>
  );
}

function readFilters(params: Pick<URLSearchParams, "get">, roles: readonly string[]): BoardFilterValues {
  const typeParam = params.get("type");
  const type = BOARD_TYPES.find((t) => t === typeParam) ?? "task";
  const defaultAssignee = roles.includes("developer") ? "me" : "all";
  return {
    type,
    story: params.get("story") ?? "",
    layer: type === "ops-task" ? "" : (params.get("layer") ?? ""),
    assignee: params.get("assignee") ?? defaultAssignee,
  };
}

function useUnloadWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
}

function moveDecision(
  canEdit: Decision,
  base: BoardCard,
  to: string,
  current: string | null,
  viewer: string,
  roles: Parameters<typeof canTransition>[0]["roles"],
): Decision {
  if (!canEdit.allowed) return canEdit;
  if (base.lock) return { allowed: false, reason: base.lock };
  if (to === current) return { allowed: false, reason: msg("pm.board.sameStatus") };
  if (to === base.rawStatus) return ALLOW;
  return canTransition({ type: base.type, from: base.rawStatus, to, assignee: base.assignee, viewer, roles });
}

function matchesFilters(c: BoardCard, filters: BoardFilterValues, viewer: string): boolean {
  if (c.type !== filters.type) return false;
  if (filters.story && c.storyPath !== filters.story) return false;
  if (filters.layer && filters.type !== "ops-task" && c.layer !== filters.layer) return false;
  const a = filters.assignee;
  if (a === "all") return true;
  if (a === "none") return c.assignee === null;
  return c.assignee?.toLowerCase() === (a === "me" ? viewer : a).toLowerCase();
}

function nextPending(
  cur: BoardChange[],
  base: BoardCard,
  part: { status?: string; assignee?: string | null },
): BoardChange[] {
  const old = cur.find((c) => c.path === base.path);
  const next: BoardChange = { path: base.path };
  const status = part.status ?? old?.status?.to;
  if (status !== undefined && status !== base.rawStatus) next.status = { from: base.rawStatus, to: status };
  const oldAssignee = old?.assignee ? old.assignee.to : base.assignee;
  const assignee = part.assignee === undefined ? oldAssignee : part.assignee;
  if (assignee !== base.assignee) next.assignee = { from: base.assignee, to: assignee };
  const rest = cur.filter((c) => c.path !== base.path);
  return next.status || next.assignee ? [...rest, next] : rest;
}

// 이웃 열이 없거나(undefined) 상태 없음 열(null)이거나, 규칙이 막는 열일 때 안내할 이유.
function blockedReason(neighbor: string | null | undefined, decide: (to: string) => Decision): Msg {
  if (neighbor === undefined) return NO_MOVABLE_COLUMN;
  if (neighbor === null) return NO_STATUS_REASON;
  const d = decide(neighbor);
  return d.allowed ? NO_MOVABLE_COLUMN : d.reason;
}

const shouldRefresh = (code: string | null) => code !== "invalid" && code !== "forbidden";

function candidateNames(candidates: BoardData["candidates"], base: BoardCard): string[] {
  if (base.type === "ops-task") return candidates.ops;
  const byLayer = candidates[base.type];
  return byLayer[base.layer ?? ""] ?? byLayer[""] ?? [];
}

function assignDecision(canAssign: Decision, base: BoardCard, to: string | null, current: string | null): Decision {
  if (!canAssign.allowed) return canAssign;
  if (base.lock) return { allowed: false, reason: base.lock };
  if (to === current) return { allowed: false, reason: msg("pm.board.currentAssignee") };
  return ALLOW;
}

function SaveFeedback({
  limitMessage,
  result,
  withheld,
  notes,
  saved,
}: Readonly<{
  limitMessage: Msg | null;
  result: BoardSaveResult["result"] | undefined;
  withheld: Exclude<BoardSaveResult["result"], { ok: true }> | null;
  notes: Note[];
  saved: BoardSaveResult | null;
}>) {
  return (
    <>
      {limitMessage ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            <MsgText msg={limitMessage} />
          </AlertDescription>
        </Alert>
      ) : null}
      {result?.ok ? <WriteResultView result={result} /> : null}
      {withheld?.code === "conflict" && notes.length > 0 ? (
        <Alert role="status">
          <AlertDescription>
            <ul className="list-disc pl-4">
              {notes.map((n) => (
                <li key={n.path}>
                  <MsgText msg={n.message} />
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
      {withheld && withheld.code !== "conflict" ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            {saved && saved.rejected.length > 0 ? (
              <ul className="list-disc pl-4">
                {saved.rejected.map((r) => (
                  <li key={r.path}>
                    <MsgText msg={r.message} />
                  </li>
                ))}
              </ul>
            ) : (
              <MsgText msg={withheld.message} />
            )}
          </AlertDescription>
        </Alert>
      ) : null}
      {withheld?.code === "conflict" && notes.length === 0 ? (
        <Alert role="status">
          <AlertDescription>
            <MsgText msg={withheld.message} />
          </AlertDescription>
        </Alert>
      ) : null}
    </>
  );
}

export function WorkBoard({
  owner,
  repo,
  data,
  action,
  limit,
}: Readonly<{
  owner: string;
  repo: string;
  data: BoardData;
  action: (prev: BoardSaveResult | null, form: FormData) => Promise<BoardSaveResult>;
  limit: { max: number; message: Msg };
}>) {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const { viewer, roles, canEdit, canAssign } = data;

  const filters = readFilters(params, roles);

  // router.replace는 URL을 바로 바꾸지 않으므로, 연달아 바꾼 필터가 서로 덮어쓰지 않게 마지막 쿼리를 들고 있는다.
  const latestQuery = useRef<string | null>(null);
  useEffect(() => {
    if (latestQuery.current === params.toString()) latestQuery.current = null;
  }, [params]);
  const setFilter = (key: keyof BoardFilterValues, value: string) => {
    const next = new URLSearchParams(latestQuery.current ?? window.location.search);
    next.set(key, value);
    if (key === "type" && value === "ops-task") next.delete("layer");
    latestQuery.current = next.toString();
    router.replace(`?${latestQuery.current}`, { scroll: false });
  };

  const [pending, setPending] = useState<BoardChange[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [limitMessage, setLimitMessage] = useState<Msg | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<BoardSaveResult | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const [wasRefreshing, setWasRefreshing] = useState(false);
  const [awaitingCards, setAwaitingCards] = useState(false);
  const focusAfterRender = useRef<string | null>(null);

  // 충돌 뒤 다시 읽기(전환)가 끝나면 남은 대기를 그때의 카드에 맞춰 한 번 다시 검사한다.
  if (refreshing !== wasRefreshing) {
    setWasRefreshing(refreshing);
    if (!refreshing && awaitingCards) {
      const { kept, dropped } = reapplyPending(pending, data.cards, label);
      setAwaitingCards(false);
      setPending(kept);
      setNotes((cur) => mergeNotes(cur, dropped.map((d) => ({ path: d.change.path, message: d.message }))));
    }
  }

  const [saved, formAction, saving] = useActionState(async (prev: BoardSaveResult | null, form: FormData) => {
    setNotes([]);
    const out = await action(prev, form);
    const code = out.result.ok ? null : out.result.code;
    if (code === "conflict") {
      const stale = new Set(out.stale.map((s) => s.path));
      setPending((cur) => cur.filter((c) => !stale.has(c.path)));
      setNotes(out.stale.map((s) => ({ path: s.path, message: s.message })));
      setAwaitingCards(true);
    } else if (out.result.ok) {
      setPending([]);
    }
    if (shouldRefresh(code)) startRefresh(() => router.refresh());
    return out;
  }, null);

  useUnloadWarning(pending.length > 0 && !saving);

  useEffect(() => {
    const id = focusAfterRender.current;
    focusAfterRender.current = null;
    if (id) document.getElementById(`card-${id}`)?.focus();
  });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const baseByPath = new Map(data.cards.map((c) => [c.path, c]));
  const pendingByPath = new Map(pending.map((c) => [c.path, c]));
  const visible = applyPending(data.cards.filter((c) => matchesFilters(c, filters, viewer)), pending);
  const statuses = STATUSES[filters.type];
  const columns: (string | null)[] = visible.some((c) => c.status === null) ? [null, ...statuses] : [...statuses];
  const assignees = [
    ...new Set(data.cards.map((c) => c.assignee).filter((a): a is string => a !== null && a !== viewer))
  ].sort(compareStrings);

  const readOnly = !canEdit.allowed;
  const effectiveStatus = (base: BoardCard) => {
    const c = pendingByPath.get(base.path);
    return c?.status ? c.status.to : base.status;
  };

  const decide = (base: BoardCard, to: string): Decision =>
    moveDecision(canEdit, base, to, effectiveStatus(base), viewer, roles);

  const patch = (base: BoardCard, part: { status?: string; assignee?: string | null }) => {
    if (!pendingByPath.has(base.path) && pending.length >= limit.max) {
      setLimitMessage(limit.message);
      return;
    }
    setLimitMessage(null);
    setPending((cur) => nextPending(cur, base, part));
  };

  const moveStatus = (base: BoardCard, to: string, focus = false) => {
    if (!decide(base, to).allowed) return;
    patch(base, { status: to });
    setAnnouncement(t.t("board.moved", { id: base.id, status: t.msg(label(to)) }));
    if (focus) focusAfterRender.current = base.id;
  };

  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const base = baseByPath.get(String(e.active.id));
    if (!base || !e.over || e.over.id === NONE_KEY) return;
    moveStatus(base, String(e.over.id));
  };

  const arrow = (card: BoardCard, dir: -1 | 1) => {
    const base = baseByPath.get(card.path);
    if (!base) return;
    const to = nextAllowedColumn(columns, card, dir, (t) => decide(base, t));
    if (to !== null) return moveStatus(base, to, true);
    const reason = blockedReason(columns[columns.indexOf(card.status) + dir], (to) => decide(base, to));
    setAnnouncement(`${base.id}: ${t.msg(reason)}`);
  };

  const menuFor = (card: BoardCard) => {
    if (readOnly) return null;
    const base = baseByPath.get(card.path)!;
    const change = pendingByPath.get(card.path);
    const currentAssignee = change?.assignee ? change.assignee.to : base.assignee;
    const status: MenuOption[] = statuses.map((s) => ({ value: s, label: label(s), decision: decide(base, s) }));
    const names = candidateNames(data.candidates, base);
    const pick = (to: string | null): MenuOption => ({
      value: to,
      label: to ?? msg("pm.board.unassigned"),
      decision: assignDecision(canAssign, base, to, currentAssignee),
    });
    return { status, assign: [pick(null), ...names.map(pick)] };
  };

  const active = activeId ? baseByPath.get(activeId) : undefined;
  const columnReason = (status: string | null) => {
    if (!active || status === effectiveStatus(active)) return null;
    if (status === null) return NO_STATUS_REASON;
    const d = decide(active, status);
    return d.allowed ? null : d.reason;
  };

  const cancel = () => {
    setPending([]);
    setNotes([]);
    setDismissed(saved);
    setLimitMessage(null);
    setAnnouncement("");
  };

  const result = saved === dismissed ? undefined : saved?.result;
  const withheld = !result || result.ok ? null : result;

  return (
    <div className="flex flex-col gap-4" aria-busy={saving}>
      <div className="flex items-center gap-2">
        <h1 className="text-title font-semibold">{t.t("board.title")}</h1>
        <PageHelp section="screen-board" page={t.t("board.title")} />
        <span className="ml-6 inline-flex">
          <HelpTip tip="board" />
        </span>
      </div>
      <BoardFilters values={filters} stories={data.stories} assignees={assignees} onChange={setFilter} />

      <form action={formAction} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="owner" value={owner} />
        <input type="hidden" name="repo" value={repo} />
        <input type="hidden" name="changes" value={JSON.stringify(pending)} />
        <p className="text-sm font-medium">{t.t("board.pending", { count: pending.length })}</p>
        {readOnly ? (
          <p className="text-sm text-muted-foreground">
            <MsgText msg={canEdit.reason} />
          </p>
        ) : (
          <>
            <Button type="button" variant="outline" disabled={saving || pending.length === 0} onClick={cancel}>
              {t.t("board.cancel")}
            </Button>
            <Button type="submit" disabled={saving || pending.length === 0}>
              {t.t("board.save")}
            </Button>
          </>
        )}
      </form>

      <SaveFeedback limitMessage={limitMessage} result={result} withheld={withheld} notes={notes} saved={saved} />

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        accessibility={{
          screenReaderInstructions: { draggable: t.t("board.dragInstructions") },
          announcements: {
            onDragStart: () => undefined,
            onDragOver: () => undefined,
            onDragEnd: () => undefined,
            onDragCancel: () => undefined,
          },
        }}
        onDragStart={(e) => setActiveId(String(e.active.id))}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div
          className="grid gap-3 overflow-x-auto pb-2"
          style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(9rem, 1fr))` }}
        >
          {columns.map((status) => {
            const cards = visible.filter((c) => c.status === status);
            return (
              <Column
                key={status ?? NONE_KEY}
                status={status}
                count={cards.length}
                dragging={activeId !== null}
                reason={columnReason(status)}
              >
                {cards.map((card) => (
                  <BoardCardView
                    key={card.path}
                    card={card}
                    hasPending={pendingByPath.has(card.path)}
                    href={docHref(owner, repo, card.path)}
                    blocked={card.lock}
                    readOnly={readOnly}
                    menu={menuFor(card)}
                    busy={saving}
                    onArrow={(dir) => arrow(card, dir)}
                    onStatus={(to) => moveStatus(baseByPath.get(card.path)!, to, true)}
                    onAssign={(to) => patch(baseByPath.get(card.path)!, { assignee: to })}
                  />
                ))}
              </Column>
            );
          })}
        </div>
        <DragOverlay>
          {active ? (
            <div className="rounded-md border bg-card p-2 text-sm shadow-lg" aria-hidden="true">
              {cardName(applyPending([active], pending)[0], t)}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
