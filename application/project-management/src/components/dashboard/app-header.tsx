import { LayoutDashboard } from "lucide-react";
import Link from "next/link";
import { HeaderBreadcrumb } from "@/components/dashboard/header-breadcrumb";
import { Button } from "@/components/shared/ui";
import { HeaderMenuSlot } from "@/components/shell/header-menu-slot";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { getSession } from "@/lib/session";

export async function AppHeader() {
  const session = await getSession();
  return (
    <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b bg-background px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-x-3">
        <HeaderMenuSlot />
        <Link href="/repos" className="flex shrink-0 items-center gap-2 rounded-sm font-semibold break-keep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <LayoutDashboard aria-hidden="true" className="size-5" />
          <span className="sr-only sm:not-sr-only">프로젝트 관리 대시보드</span>
        </Link>
        <HeaderBreadcrumb />
      </div>
      <div className="flex shrink-0 items-center gap-3 text-sm">
        <ThemeToggle />
        {session.login ? <span className="hidden sm:inline">@{session.login}</span> : null}
        <form action="/api/auth/logout" method="post">
          <Button type="submit" variant="outline" size="sm">
            로그아웃
          </Button>
        </form>
      </div>
    </header>
  );
}
