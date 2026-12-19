"use client";

import Link from "next/link";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";

export function HelpLink({ className }: Readonly<{ className?: string }>) {
  const { t } = useT();
  return (
    <Link
      href="/help"
      className={cn(
        "rounded-sm text-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
    >
      {t("common.help")}
    </Link>
  );
}
