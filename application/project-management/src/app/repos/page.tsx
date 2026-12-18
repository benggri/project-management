import Link from "next/link";
import { Suspense } from "react";
import { RepoList } from "@/components/dashboard/repo-list";
import { RepoListSkeleton } from "@/components/dashboard/repo-list-skeleton";
import { buttonVariants } from "@/components/shared/ui";

export default function ReposPage() {
  return (
    <>
      <main id="main" className="flex flex-col gap-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-title font-semibold">저장소</h1>
            <p className="text-sm text-muted-foreground">docs/ 폴더로 관리할 저장소를 선택하세요.</p>
          </div>
          {/* Button render=Link는 role=button이 되므로, 링크 의미를 유지하려고 버튼 스타일을 입힌 Link를 쓴다. */}
          <Link href="/repos/new" prefetch={false} className={buttonVariants({ size: "sm" })}>
            새 저장소
          </Link>
        </div>
        <Suspense fallback={<RepoListSkeleton />}>
          <RepoList />
        </Suspense>
      </main>
    </>
  );
}
