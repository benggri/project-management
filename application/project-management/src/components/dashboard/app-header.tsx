import Link from "next/link";
import { HeaderBreadcrumb } from "@/components/dashboard/header-breadcrumb";
import { Button } from "@/components/shared/ui";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { getSession } from "@/lib/session";

export async function AppHeader() {
  const session = await getSession();
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-3 sm:px-6">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <Link href="/repos" className="font-semibold">
          프로젝트 관리 대시보드
        </Link>
        <HeaderBreadcrumb />
      </div>
      <div className="flex items-center gap-3 text-sm">
        <ThemeToggle />
        {session.login ? <span>@{session.login}</span> : null}
        <form action="/api/auth/logout" method="post">
          <Button type="submit" variant="outline" size="sm">
            로그아웃
          </Button>
        </form>
      </div>
    </header>
  );
}
