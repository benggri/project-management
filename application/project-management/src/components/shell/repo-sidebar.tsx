"use client";

import { MsgText } from "@/i18n/msg-text";
import Link from "next/link";
import { useId } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Badge, Button, Separator, Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/shared/ui";
import { HeaderMenuPortal } from "@/components/shell/header-menu-slot";
import type { Decision } from "@/lib/pm/permissions";
import { cn } from "@/lib/utils";

interface Props {
  owner: string;
  repo: string;
  reviewCount: number | null;
  canCreate: Decision;
  canRelease: Decision;
}

function SidebarNav({ owner, repo, reviewCount, canCreate, canRelease }: Props) {
  const pathname = usePathname();
  const reasonId = useId();
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const item = (active: boolean) =>
    cn(
      "relative flex min-h-9 items-center justify-between gap-2 rounded-md px-3 text-sm hover:bg-sidebar-accent/60",
      active && "bg-sidebar-accent font-medium text-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-sidebar-primary",
    );
  const current = (href: string) => (pathname === href ? ("page" as const) : undefined);
  const board = `${base}/board`;
  const reviews = `${base}/reviews`;
  const inReviews = pathname === reviews || pathname.startsWith(`${reviews}/`);
  const create = `${base}/requests/new`;
  const release = `${base}/releases/new`;
  return (
    <nav aria-label="저장소 메뉴" className="flex flex-col gap-1">
      <Link href={base} aria-current={current(base)} className={item(pathname === base)}>
        대시보드
      </Link>
      <Link href={board} aria-current={current(board)} className={item(pathname === board)}>
        작업 보드
      </Link>
      <Link
        href={reviews}
        aria-current={inReviews ? "page" : undefined}
        className={item(inReviews)}
      >
        검토 중
        {reviewCount !== null ? <Badge variant="secondary" className="font-mono tabular-nums">{reviewCount}</Badge> : null}
      </Link>
      {canCreate.allowed ? (
        <Link href={create} aria-current={current(create)} className={item(pathname === create)}>
          새 요청
        </Link>
      ) : (
        <div className="flex min-h-9 flex-col justify-center gap-0.5 px-3 text-sm text-muted-foreground">
          <span aria-disabled="true" aria-describedby={`${reasonId}-create`}>
            새 요청
          </span>
          <span id={`${reasonId}-create`} className="text-xs">
            <MsgText msg={canCreate.reason} />
          </span>
        </div>
      )}
      {canRelease.allowed ? (
        <Link href={release} aria-current={current(release)} className={item(pathname === release)}>
          새 RELEASE
        </Link>
      ) : (
        <div className="flex min-h-9 flex-col justify-center gap-0.5 px-3 text-sm text-muted-foreground">
          <span aria-disabled="true" aria-describedby={`${reasonId}-release`}>
            새 RELEASE
          </span>
          <span id={`${reasonId}-release`} className="text-xs">
            <MsgText msg={canRelease.reason} />
          </span>
        </div>
      )}
      <Separator className="my-2" />
      <Link href="/repos" className={item(false)}>
        저장소 목록
      </Link>
    </nav>
  );
}

export function RepoSidebar(props: Props) {
  return (
    <>
      <HeaderMenuPortal>
        <Sheet>
          <SheetTrigger render={<Button variant="outline" size="sm" />}>
            <Menu aria-hidden="true" />
            메뉴
          </SheetTrigger>
          <SheetContent side="left" className="p-4">
            <SheetHeader>
              <SheetTitle>저장소 메뉴</SheetTitle>
            </SheetHeader>
            <SidebarNav {...props} />
          </SheetContent>
        </Sheet>
      </HeaderMenuPortal>
      <aside className="sticky top-12 hidden h-[calc(100dvh-3rem)] w-56 shrink-0 overflow-y-auto border-r bg-sidebar p-3 md:block">
        <SidebarNav {...props} />
      </aside>
    </>
  );
}
