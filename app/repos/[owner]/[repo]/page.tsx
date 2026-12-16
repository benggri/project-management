import { Suspense } from "react";
import { AppHeader } from "@/components/dashboard/app-header";
import { DashboardContent } from "@/components/dashboard/dashboard-content";

export default function RepoDashboardPage({ params }: PageProps<"/repos/[owner]/[repo]">) {
  return (
    <>
      <Suspense>
        <AppHeader />
      </Suspense>
      <main className="p-6">
        <Suspense fallback={<p className="text-sm text-muted-foreground">불러오는 중…</p>}>
          <DashboardContent params={params} />
        </Suspense>
      </main>
    </>
  );
}
