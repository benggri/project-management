"use client";

import { useT } from "@/i18n/client";
import { Skeleton } from "@/components/shared/ui";

export function DashboardSkeleton() {
  const { t } = useT();
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">{t("shell.loading")}</span>
      <Skeleton className="h-12 w-64" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
    </div>
  );
}
