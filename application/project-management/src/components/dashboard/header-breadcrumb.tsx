"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useT } from "@/i18n/client";

export function HeaderBreadcrumb() {
  const { t } = useT();
  const { owner, repo } = useParams<{ owner?: string; repo?: string }>();
  if (!owner || !repo) return null;
  return (
    <nav aria-label={t("shell.breadcrumb.label")} className="min-w-0 truncate text-sm text-muted-foreground">
      <Link href="/repos" className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {t("shell.breadcrumb.repos")}
      </Link>
      <span aria-hidden> / </span>
      <span aria-current="page" className="text-foreground">
        {decodeURIComponent(owner)}/{decodeURIComponent(repo)}
      </span>
    </nav>
  );
}
