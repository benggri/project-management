"use client";

import Link from "next/link";
import { useDraggable } from "@dnd-kit/core";
import { MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/shared/ui";
import { LAYER_OPTIONS } from "@/components/board/layer-options";
import { useT } from "@/i18n/client";
import { MsgText } from "@/i18n/msg-text";
import type { Translator } from "@/i18n/translate";
import { msg, type Msg } from "@/i18n/types";
import { statusLabel } from "@/components/dashboard/status-labels";
import type { BoardCard } from "@/lib/pm/board";
import type { Decision } from "@/lib/pm/permissions";
import { cn } from "@/lib/utils";

export interface MenuOption {
  value: string | null;
  label: Msg | string;
  decision: Decision;
}

export const cardName = (card: BoardCard, t: Translator) =>
  t.t("board.cardName", {
    id: card.id,
    title: card.title,
    status: t.msg(statusLabel(card.status)?.label ?? msg("status.none")),
    assignee: card.assignee ?? t.t("pm.board.none"),
  });

const layerLabel = (layer: string | null) => LAYER_OPTIONS.find((o) => o.value === layer)?.label ?? null;

function MenuItems({ options, onPick }: { options: MenuOption[]; onPick: (value: string | null) => void }) {
  return options.map((o) => (
    <DropdownMenuItem
      key={o.value ?? "none"}
      disabled={!o.decision.allowed}
      onClick={() => onPick(o.value)}
      className="flex-col items-start gap-0"
    >
      <MsgText msg={o.label} />
      {!o.decision.allowed ? (
        <span className="text-xs text-muted-foreground">
          <MsgText msg={o.decision.reason} />
        </span>
      ) : null}
    </DropdownMenuItem>
  ));
}

function CardMenu({
  cardId,
  menu,
  blocked,
  reasonId,
  busy,
  onStatus,
  onAssign,
}: Readonly<{
  cardId: string;
  menu: { status: MenuOption[]; assign: MenuOption[] };
  blocked: boolean;
  reasonId: string;
  busy: boolean;
  onStatus: (to: string) => void;
  onAssign: (to: string | null) => void;
}>) {
  const t = useT();
  if (blocked) {
    return (
      <button
        type="button"
        aria-label={t.t("board.menu", { id: cardId })}
        aria-disabled="true"
        aria-describedby={reasonId}
        className="inline-flex size-7 items-center justify-center rounded-md opacity-50"
      >
        <MoreHorizontal className="size-4" aria-hidden />
      </button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t.t("board.menu", { id: cardId })}
        disabled={busy}
        className="inline-flex size-7 items-center justify-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
      >
        <MoreHorizontal className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-auto min-w-44">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t.t("board.changeStatus")}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <MenuItems options={menu.status} onPick={(v) => v !== null && onStatus(v)} />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t.t("board.changeAssignee")}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <MenuItems options={menu.assign} onPick={onAssign} />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BoardCardView({
  card,
  hasPending,
  href,
  blocked,
  readOnly,
  menu,
  busy,
  onArrow,
  onStatus,
  onAssign,
}: Readonly<{
  card: BoardCard;
  hasPending: boolean;
  href: string;
  // 드래그와 메뉴를 막는 이유(잠금·읽기 전용)
  blocked: Msg | null;
  readOnly: boolean;
  menu: { status: MenuOption[]; assign: MenuOption[] } | null;
  busy: boolean;
  onArrow: (dir: -1 | 1) => void;
  onStatus: (to: string) => void;
  onAssign: (to: string | null) => void;
}>) {
  const inactive = busy || readOnly || blocked !== null;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: card.path, disabled: inactive });
  const reasonId = `card-reason-${card.id}`;
  const t = useT();
  const layer = layerLabel(card.layer);

  return (
    <li
      className={cn("flex flex-col gap-1 rounded-md border bg-card p-2 text-sm shadow-xs", isDragging && "opacity-50")}
    >
      <div className="flex items-start gap-1">
        <button
          type="button"
          {...attributes}
          {...listeners}
          ref={setNodeRef}
          id={`card-${card.id}`}
          aria-label={cardName(card, t)}
          aria-disabled={inactive}
          aria-describedby={blocked ? reasonId : attributes["aria-describedby"]}
          className={cn(
            "min-w-0 flex-1 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            inactive ? "cursor-default" : "cursor-grab touch-none",
          )}
          onKeyDown={(e) => {
            if (inactive || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
            e.preventDefault();
            onArrow(e.key === "ArrowLeft" ? -1 : 1);
          }}
        >
          <span className="block font-mono text-[13px] font-medium tabular-nums">{card.id}</span>
          <span className="block break-words">{card.title}</span>
          <span className="block text-xs text-muted-foreground">
            {[layer, card.assignee ? `@${card.assignee}` : t.t("pm.board.unassigned")].filter(Boolean).join(" · ")}
          </span>
        </button>
        {menu ? (
          <CardMenu
            cardId={card.id}
            menu={menu}
            blocked={blocked !== null}
            reasonId={reasonId}
            busy={busy}
            onStatus={onStatus}
            onAssign={onAssign}
          />
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1 text-xs">
        {hasPending ? (
          <span className="rounded-full bg-info px-2 py-0.5 font-medium text-info-foreground">
            {t.t("board.unsaved")}
          </span>
        ) : null}
        {card.review ? (
          <a
            href={card.review.url}
            target="_blank"
            rel="noreferrer"
            className="rounded-full bg-warning px-2 py-0.5 font-medium text-warning-foreground underline"
          >
            {t.t("board.reviewing", { id: String(card.review.id) })}
          </a>
        ) : null}
        <Link
          href={href}
          prefetch={false}
          aria-label={t.t("board.detailsAria", { id: card.id })}
          className="ml-auto inline-flex min-h-7 items-center rounded-sm px-1.5 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {t.t("board.details")}
        </Link>
      </div>
      {blocked ? (
        <p id={reasonId} className="text-xs text-muted-foreground">
          <MsgText msg={blocked} />
        </p>
      ) : null}
    </li>
  );
}
