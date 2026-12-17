import { Suspense } from "react";
import { AppHeader } from "@/components/dashboard/app-header";
import { RepoList } from "@/components/dashboard/repo-list";

export default function ReposPage() {
  return (
    <>
      <Suspense>
        <AppHeader />
      </Suspense>
      <main id="main" className="flex flex-col gap-4 p-6">
        <h1 className="text-xl font-semibold">저장소</h1>
        <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중…</p>}>
          <RepoList />
        </Suspense>
      </main>
    </>
  );
}
