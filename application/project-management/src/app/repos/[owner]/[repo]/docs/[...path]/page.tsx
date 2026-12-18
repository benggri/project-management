import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DocDetailView } from "@/components/detail/doc-detail";
import { Skeleton } from "@/components/shared/ui";
import { buildDocDetail, pathFromSegments } from "@/lib/pm/detail";
import { buildGraph } from "@/lib/pm/graph";
import { withVcs } from "@/lib/with-vcs";
import { loadRepoState } from "@/lib/write/context";

async function DocContent({ params }: { params: Promise<{ owner: string; repo: string; path: string[] }> }) {
  const { owner, repo, path: segments } = await params;
  const path = pathFromSegments(segments);
  if (!path) notFound();
  const state = await withVcs((vcs) => loadRepoState(vcs, owner, repo));
  if (!state) notFound();
  const detail = buildDocDetail(buildGraph(state.docs), path);
  if (!detail) notFound();
  return <DocDetailView detail={detail} repoPath={`${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`} />;
}

export default function DocDetailPage({ params }: PageProps<"/repos/[owner]/[repo]/docs/[...path]">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <DocContent params={params} />
    </Suspense>
  );
}
