import { Suspense } from "react";
import { ReviewList, type ReviewRow } from "@/components/write/review-list";
import { Skeleton } from "@/components/shared/ui";
import { loadRepoState } from "@/lib/write/context";
import { withVcs } from "@/lib/with-vcs";
import { reviewBadge } from "@/lib/pm/review";
import { notFound } from "next/navigation";

async function ReviewsContent({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  const state = await withVcs((vcs) => loadRepoState(vcs, owner, repo));
  if (!state) notFound();
  const rows: ReviewRow[] = state.docs.flatMap((doc) => {
    const review = doc.review;
    const cr = state.changeRequests.find((c) => c.changeRequest.id === review?.changeRequestId)?.changeRequest;
    const badge = reviewBadge(doc);
    if (!review || !cr || !badge) return [];
    const author = typeof doc.fields["x-pm-author"] === "string" ? doc.fields["x-pm-author"] : cr.author;
    return [
      {
        changeRequestId: cr.id,
        docId: doc.id ?? "",
        title: doc.title ?? cr.title,
        kind: doc.id?.split("-")[0] ?? "-",
        badge,
        author,
        createdAt: cr.createdAt,
        updatedAt: cr.updatedAt,
      },
    ];
  });
  rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return <ReviewList owner={owner} repo={repo} rows={rows} />;
}

export default function ReviewsPage({ params }: PageProps<"/repos/[owner]/[repo]/reviews">) {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">검토 중</h1>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ReviewsContent params={params} />
      </Suspense>
    </section>
  );
}
