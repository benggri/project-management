import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { ConversationThread } from "@/components/detail/conversation-thread";
import { DocEditPanel } from "@/components/detail/doc-edit-panel";
import { DocDetailView } from "@/components/detail/doc-detail";
import { Button, Skeleton, buttonVariants } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { CONVERSATION_TYPES } from "@/lib/pm/conversation";
import { can } from "@/lib/pm/permissions";
import { breakdownAction } from "@/lib/pm/breakdown";
import { buildDocDetail, pathFromSegments } from "@/lib/pm/detail";
import { buildGraph } from "@/lib/pm/graph";
import { withVcs } from "@/lib/with-vcs";
import { editRefusal, tryLoadDocEdit } from "@/lib/write/doc-edit";
import { loadConversation } from "@/lib/write/conversation";
import { issueIdOf, loadRepoState, permissionContext, reviewPath } from "@/lib/write/context";
import { changeStatusAction, commentConversationAction, editWorkDocumentAction, updateAssignmentAction } from "./actions";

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
  const decision = breakdownAction(permissionContext(state), doc);
  const edit = await withVcs((vcs) => tryLoadDocEdit(vcs, state, doc.path));
  const breakdown = decision ? (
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
  const refusal = edit ? null : editRefusal(state, doc.type);
  const actions =
    breakdown || edit || refusal ? (
      <>
        {breakdown}
        {edit ? (
          <DocEditPanel
            owner={owner}
            repo={repo}
            data={edit}
            statusAction={changeStatusAction}
            assignmentAction={updateAssignmentAction}
            editAction={editWorkDocumentAction}
          />
        ) : refusal ? (
          <p className="text-sm text-muted-foreground">{refusal}</p>
        ) : null}
      </>
    ) : undefined;
  const issueId = CONVERSATION_TYPES.includes(doc.type) ? issueIdOf(doc.fields) : null;
  let conversation: ReactNode;
  if (issueId) {
    if (doc.review) {
      conversation = (
        <section aria-labelledby="conversation-heading" className="flex flex-col gap-2">
          <h2 id="conversation-heading" className="text-lg font-semibold">
            Issue 댓글
          </h2>
          <p className="flex gap-2 text-sm">
            <span>검토 화면에서 의견을 남기세요</span>
            <Link href={reviewPath(state.ref, doc.review.changeRequestId)} className="underline">
              검토 화면
            </Link>
          </p>
        </section>
      );
    } else {
      const { entries, failed } = await withVcs((vcs) => loadConversation(vcs, state.ref, issueId));
      conversation = (
        <ConversationThread
          owner={owner}
          repo={repo}
          path={doc.path}
          entries={entries}
          loadFailed={failed}
          decision={can("review.comment", permissionContext(state))}
          action={commentConversationAction}
        />
      );
    }
  }
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <DocDetailView detail={detail} repoPath={repoPath} actions={actions} />
      {conversation}
    </div>
  );
}

export default function DocDetailPage({ params }: PageProps<"/repos/[owner]/[repo]/docs/[...path]">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <DocContent params={params} />
    </Suspense>
  );
}
