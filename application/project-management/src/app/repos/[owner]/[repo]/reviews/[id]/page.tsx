import { Suspense } from "react";
import { notFound } from "next/navigation";
import { MarkdownView } from "@/components/editor/markdown-view";
import { REVIEW_BADGE_LABEL } from "@/components/dashboard/status-labels";
import { StatusBadge } from "@/components/shared/status-badge";
import { Skeleton } from "@/components/shared/ui";
import { reviewBadge } from "@/lib/pm/review";
import { loadRepoState } from "@/lib/write/context";
import { withVcs } from "@/lib/with-vcs";

async function ReviewContent({ params }: { params: Promise<{ owner: string; repo: string; id: string }> }) {
  const { owner, repo, id } = await params;
  const state = await withVcs((vcs) => loadRepoState(vcs, owner, repo));
  const doc = state?.docs.find((d) => d.review?.changeRequestId === id);
  const cr = state?.changeRequests.find((c) => c.changeRequest.id === id)?.changeRequest;
  if (!state || !doc || !cr) notFound();

  const badge = reviewBadge(doc);
  const label = badge ? REVIEW_BADGE_LABEL[badge] : null;
  const issue = typeof doc.fields["x-pm-issue"] === "string" ? doc.fields["x-pm-issue"] : null;
  const requestedBy = typeof doc.fields["x-pm-requested-by"] === "string" ? doc.fields["x-pm-requested-by"] : null;
  const author = typeof doc.fields["x-pm-author"] === "string" ? doc.fields["x-pm-author"] : cr.author;

  return (
    <article className="flex max-w-3xl flex-col gap-4">
      <header className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold">
          {doc.id} {doc.title}
        </h1>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {label ? (
            <StatusBadge tone={label.tone} icon={label.icon}>
              {label.label}
            </StatusBadge>
          ) : null}
          <a href={cr.url} target="_blank" rel="noreferrer" className="underline">
            PR ↗
          </a>
          {issue ? (
            <a href={issue} target="_blank" rel="noreferrer" className="underline">
              Issue ↗
            </a>
          ) : null}
          <span>작성 {author}</span>
          {requestedBy ? <span>요청자 {requestedBy}</span> : null}
        </div>
      </header>
      <MarkdownView source={doc.body} />
    </article>
  );
}

export default function ReviewPage({ params }: PageProps<"/repos/[owner]/[repo]/reviews/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <ReviewContent params={params} />
    </Suspense>
  );
}
