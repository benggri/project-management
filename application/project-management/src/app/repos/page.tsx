import { Suspense } from "react";
import { AppHeader } from "@/components/dashboard/app-header";
import { RepoList } from "@/components/dashboard/repo-list";
import { RepoListSkeleton } from "@/components/dashboard/repo-list-skeleton";

export default function ReposPage() {
  return (
    <>
      <Suspense>
        <AppHeader />
      </Suspense>
      <main id="main" className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">저장소</h1>
          <p className="text-sm text-muted-foreground">docs/ 폴더로 관리할 저장소를 선택하세요.</p>
        </div>
        <Suspense fallback={<RepoListSkeleton />}>
          <RepoList />
        </Suspense>
      </main>
    </>
  );
}
