import { Suspense } from "react";
import { DashboardContent } from "@/components/dashboard/dashboard-content";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";

export default function RepoDashboardPage({ params }: PageProps<"/repos/[owner]/[repo]">) {
  return (
    <main id="main" className="p-6">
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent params={params} />
      </Suspense>
    </main>
  );
}
