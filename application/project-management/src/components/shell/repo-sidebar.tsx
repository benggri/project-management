"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Badge, Button, Separator, Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/shared/ui";
import type { Decision } from "@/lib/pm/permissions";
import { cn } from "@/lib/utils";

interface Props {
  owner: string;
  repo: string;
  reviewCount: number | null;
  canCreate: Decision;
}

function SidebarNav({ owner, repo, reviewCount, canCreate }: Props) {
  const pathname = usePathname();
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const item = (active: boolean) =>
    cn(
      "flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted",
      active && "bg-muted font-medium",
    );
  const current = (href: string) => (pathname === href ? ("page" as const) : undefined);
  const reviews = `${base}/reviews`;
  const create = `${base}/requests/new`;
  return (
    <nav aria-label="저장소 메뉴" className="flex flex-col gap-1">
      <Link href={base} aria-current={current(base)} className={item(pathname === base)}>
        대시보드
      </Link>
      <Link
        href={reviews}
        prefetch={false}
        aria-current={pathname === reviews || pathname.startsWith(`${reviews}/`) ? "page" : undefined}
        className={item(pathname.startsWith(reviews))}
      >
        검토 중
        {reviewCount !== null ? <Badge variant="secondary">{reviewCount}</Badge> : null}
      </Link>
      {canCreate.allowed ? (
        <Link href={create} prefetch={false} aria-current={current(create)} className={item(pathname === create)}>
          새 요청
        </Link>
      ) : (
        <div className="flex flex-col gap-0.5 px-3 py-2 text-sm text-muted-foreground">
          <span aria-disabled="true">새 요청</span>
          <span className="text-xs">{canCreate.reason}</span>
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
      <div className="border-b px-4 py-2 md:hidden">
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
      </div>
      <aside className="hidden w-56 shrink-0 border-r p-4 md:block">
        <SidebarNav {...props} />
      </aside>
    </>
  );
}
