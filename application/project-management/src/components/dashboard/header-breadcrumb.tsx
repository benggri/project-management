"use client";

import Link from "next/link";
import { useParams } from "next/navigation";

export function HeaderBreadcrumb() {
  const { owner, repo } = useParams<{ owner?: string; repo?: string }>();
  if (!owner || !repo) return null;
  return (
    <nav aria-label="경로" className="order-last min-w-0 basis-full break-all text-sm text-muted-foreground sm:order-none sm:basis-auto">
      <Link href="/repos" className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        저장소
      </Link>
      <span aria-hidden> / </span>
      <span aria-current="page" className="text-foreground">
        {decodeURIComponent(owner)}/{decodeURIComponent(repo)}
      </span>
    </nav>
  );
}
