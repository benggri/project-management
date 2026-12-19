"use client";

import { Archive, Replace } from "lucide-react";
import { useT } from "@/i18n/client";
import { StatusBadge } from "@/components/shared/status-badge";

export function RetiredBadge({ retired }: Readonly<{ retired: "superseded" | "retired" }>) {
  const { t } = useT();
  return retired === "superseded" ? (
    <StatusBadge tone="neutral" icon={Replace}>
      {t("dashboard.retired.superseded")}
    </StatusBadge>
  ) : (
    <StatusBadge tone="neutral" icon={Archive}>
      {t("dashboard.retired.retired")}
    </StatusBadge>
  );
}
