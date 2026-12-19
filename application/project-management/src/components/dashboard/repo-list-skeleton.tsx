"use client";

import { useT } from "@/i18n/client";
import { Skeleton } from "@/components/shared/ui";

export function RepoListSkeleton() {
  const { t } = useT();
  return (
    <div className="flex flex-col gap-3" role="status" aria-busy="true" aria-label={t("shell.loading")}>
      <Skeleton className="h-8 w-64" />
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}
