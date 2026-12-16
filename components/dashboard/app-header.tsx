import Link from "next/link";
import { Button } from "@/components/shared/ui";
import { getSession } from "@/lib/session";

export async function AppHeader() {
  const session = await getSession();
  return (
    <header className="flex items-center justify-between border-b px-6 py-3">
      <Link href="/repos" className="font-semibold">
        프로젝트 관리 대시보드
      </Link>
      <div className="flex items-center gap-3 text-sm">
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
