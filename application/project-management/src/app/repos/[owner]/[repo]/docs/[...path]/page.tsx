import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DocDetailView } from "@/components/detail/doc-detail";
import { Button, Skeleton, buttonVariants } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { breakdownDecision, breakdownOffered } from "@/lib/pm/breakdown";
import { buildDocDetail, pathFromSegments } from "@/lib/pm/detail";
import { buildGraph } from "@/lib/pm/graph";
import { withVcs } from "@/lib/with-vcs";
import { loadRepoState, permissionContext } from "@/lib/write/context";

async function DocContent({ params }: { params: Promise<{ owner: string; repo: string; path: string[] }> }) {
  const { owner, repo, path: segments } = await params;
  const path = pathFromSegments(segments);
  if (!path) notFound();
  const state = await withVcs((vcs) => loadRepoState(vcs, owner, repo));
  if (!state) notFound();
  const detail = buildDocDetail(buildGraph(state.docs), path);
  if (!detail) notFound();
  const repoPath = `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const { doc } = detail;
  const ctx = permissionContext(state);
  const isRequirement = doc.type === "functional-requirement" || doc.type === "non-functional-requirement";
  const decision = doc.id && isRequirement && breakdownOffered(ctx) ? breakdownDecision(ctx, doc) : null;
  const actions = decision ? (
    decision.allowed ? (
      <div>
        <Link href={`/repos/${repoPath}/requirements/${encodeURIComponent(doc.id!)}/breakdown`} className={buttonVariants({ variant: "outline" })}>
          분해
        </Link>
      </div>
    ) : (
      <DisabledReason decision={decision}>
        <Button type="button" variant="outline">
          분해
        </Button>
      </DisabledReason>
    )
  ) : undefined;
  return <DocDetailView detail={detail} repoPath={repoPath} actions={actions} />;
}

export default function DocDetailPage({ params }: PageProps<"/repos/[owner]/[repo]/docs/[...path]">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <DocContent params={params} />
    </Suspense>
  );
}
