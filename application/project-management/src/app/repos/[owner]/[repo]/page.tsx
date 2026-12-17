import { Suspense } from "react";
import { AppHeader } from "@/components/dashboard/app-header";
import { DashboardContent } from "@/components/dashboard/dashboard-content";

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
        <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중…</p>}>
          <DashboardContent params={params} />
        </Suspense>
      </main>
    </>
  );
}
