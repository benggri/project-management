import { Suspense } from "react";
import { MsgText } from "@/i18n/msg-text";
import { msg } from "@/i18n/types";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { ReviewList } from "@/components/write/review-list";
import { Skeleton } from "@/components/shared/ui";
import { loadRepoState } from "@/lib/write/context";
import { withVcs } from "@/lib/with-vcs";
import { buildReviewRows } from "@/lib/write/review-rows";
import { notFound } from "next/navigation";
import { getLocale } from "@/i18n/server";

async function ReviewsContent({ params }: Readonly<{ params: Promise<{ owner: string; repo: string }> }>) {
  const { owner, repo } = await params;
  const state = await withVcs(async (vcs) => loadRepoState(vcs, owner, repo, await getLocale()));
  if (!state) notFound();
  const rows = buildReviewRows(state);
  return <ReviewList owner={owner} repo={repo} rows={rows} />;
}

export default function ReviewsPage({ params }: Readonly<PageProps<"/repos/[owner]/[repo]/reviews">>) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <h1 className="text-title font-semibold">
          <MsgText msg={msg("review.heading")} />
        </h1>
        <PageHelp section="screen-reviews" page={msg("review.heading")} />
        <span className="ml-6 inline-flex">
          <HelpTip tip="review-list" />
        </span>
      </div>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ReviewsContent params={params} />
      </Suspense>
    </section>
  );
}
