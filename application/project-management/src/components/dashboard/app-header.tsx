import Link from "next/link";
import { Button } from "@/components/shared/ui";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { getSession } from "@/lib/session";

export async function AppHeader({
  repo,
}: {
  repo?: { owner: string; name: string; fullName: string };
}) {
  const session = await getSession();
  return (
    <header className="flex items-center justify-between gap-4 border-b px-6 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <Link href="/repos" className="shrink-0 font-semibold">
          프로젝트 관리 대시보드
        </Link>
        {repo ? (
          <nav aria-label="경로" className="min-w-0 truncate text-sm text-muted-foreground">
            <Link href="/repos" className="hover:underline">
              저장소
            </Link>
            <span aria-hidden> / </span>
            <span aria-current="page" className="text-foreground">
              {repo.fullName}
            </span>
          </nav>
        ) : null}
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
