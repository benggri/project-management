import { Suspense } from "react";
import { AppHeader } from "@/components/dashboard/app-header";
import { DashboardContent } from "@/components/dashboard/dashboard-content";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";

async function RepoHeader({ params }: Pick<PageProps<"/repos/[owner]/[repo]">, "params">) {
  const { owner, repo } = await params;
  return <AppHeader repo={{ owner, name: repo, fullName: `${owner}/${repo}` }} />;
}

export default function RepoDashboardPage({ params }: PageProps<"/repos/[owner]/[repo]">) {
  return (
    <>
      <Suspense>
        <RepoHeader params={params} />
      </Suspense>
      <main id="main" className="p-6">
        <Suspense fallback={<DashboardSkeleton />}>
          <DashboardContent params={params} />
        </Suspense>
      </main>
    </>
  );
}
