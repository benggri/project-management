"use client";

import { useT } from "@/i18n/client";
import { MsgText } from "@/i18n/msg-text";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { HelpTip } from "@/components/help/help-tip";
import { StatusBadge } from "@/components/shared/status-badge";
import { statusLabel } from "@/components/dashboard/status-labels";
import { docHrefIn } from "@/lib/pm/detail";
import type { MyWorkItem, MyWorkList } from "@/lib/pm/my-work";

const moreLink = (href: Exclude<MyWorkList["moreHref"], "expand">, repoPath: string) =>
  ({
    "board-me": `/repos/${repoPath}/board?assignee=me`,
    reviews: `/repos/${repoPath}/reviews`,
    trace: "#trace",
  })[href];

function Item({ item, repoPath }: Readonly<{ item: MyWorkItem; repoPath: string }>) {
  const href =
    item.href === "review"
      ? `/repos/${repoPath}/reviews/${encodeURIComponent(item.reviewId ?? "")}`
      : docHrefIn(repoPath, item.path);
  const label = statusLabel(item.status);
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <Link href={href} className="underline">
        <span className="font-mono text-[13px] font-medium tabular-nums">{item.id}</span> {item.title}
      </Link>
      {label ? (
        <StatusBadge tone={label.tone} icon={label.icon}>
          <MsgText msg={label.label} />
        </StatusBadge>
      ) : null}
      {item.meta ? (
        <span className="text-muted-foreground">
          <MsgText msg={item.meta} />
        </span>
      ) : null}
    </li>
  );
}

function WorkList({ list, repoPath }: Readonly<{ list: MyWorkList; repoPath: string }>) {
  const { t, msg } = useT();
  const [expanded, setExpanded] = useState(false);
  const items = expanded ? [...list.items, ...list.rest] : list.items;
  const moreLabel = t("dashboard.myWork.more", { count: list.more });
  let more: ReactNode = null;
  if (list.more > 0 && list.moreHref !== "expand") {
    more = (
      <Link href={moreLink(list.moreHref, repoPath)} className="text-sm underline">
        {moreLabel}
      </Link>
    );
  } else if (list.more > 0 && !expanded) {
    more = (
      <button type="button" className="self-start text-sm underline" onClick={() => setExpanded(true)}>
        {moreLabel}
      </button>
    );
  }
  return (
    <section aria-label={msg(list.title)} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
      <h3 className="font-medium">
        <MsgText msg={list.title} />
      </h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("dashboard.myWork.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {items.map((item) => (
            <Item key={`${item.href}:${item.reviewId ?? item.path}`} item={item} repoPath={repoPath} />
          ))}
        </ul>
      )}
      {more}
    </section>
  );
}

export function MyWork({ lists, repoPath }: Readonly<{ lists: MyWorkList[]; repoPath: string }>) {
  const { t } = useT();
  return (
    <section id="my-work" aria-labelledby="my-work-heading" className="flex scroll-mt-36 md:scroll-mt-24 flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 id="my-work-heading" className="text-section font-semibold">
          {t("dashboard.myWork.heading")}
        </h2>
        <HelpTip tip="my-work" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {lists.map((list) => (
          <WorkList key={list.role} list={list} repoPath={repoPath} />
        ))}
      </div>
    </section>
  );
}
