import Link from "next/link";
import { MsgText } from "@/i18n/msg-text";
import { msg } from "@/i18n/types";
import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { ConversationThread } from "@/components/detail/conversation-thread";
import { DocEditPanel } from "@/components/detail/doc-edit-panel";
import { DocDetailView } from "@/components/detail/doc-detail";
import { TestRecordForm } from "@/components/detail/test-record-form";
import { Button, Skeleton, buttonVariants } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { CONVERSATION_TYPES } from "@/lib/pm/conversation";
import { can, lifecycleDecision } from "@/lib/pm/permissions";
import { LIFECYCLE_TYPES, pendingLifecycle } from "@/lib/pm/lifecycle";
import { breakdownAction, breakdownOffered, isRequirement } from "@/lib/pm/breakdown";
import { buildDocDetail, docHrefIn, pathFromSegments } from "@/lib/pm/detail";
import { buildGraph } from "@/lib/pm/graph";
import { withVcs } from "@/lib/with-vcs";
import { editRefusal, tryLoadDocEdit } from "@/lib/write/doc-edit";
import { bugFromTestHref } from "@/lib/write/tests";
import { loadConversation } from "@/lib/write/conversation";
import { issueIdOf, loadRepoState, openChangeRequestDocs, permissionContext, reviewPath } from "@/lib/write/context";
import { LIFECYCLE_SEGMENT, LifecycleContent } from "./lifecycle-content";
import { changeStatusAction, commentConversationAction, editWorkDocumentAction, recordTestRunAction, updateAssignmentAction } from "./actions";
import { getLocale, getT } from "@/i18n/server";

async function DocContent({ params }: { params: Promise<{ owner: string; repo: string; path: string[] }> }) {
  const [{ owner, repo, path: segments }, { t }] = await Promise.all([params, getT()]);
  if (segments.length > 1 && segments[segments.length - 1] === LIFECYCLE_SEGMENT) {
    return <LifecycleContent owner={owner} repo={repo} segments={segments.slice(0, -1)} />;
  }
  const path = pathFromSegments(segments);
  if (!path) notFound();
  const state = await withVcs(async (vcs) => loadRepoState(vcs, owner, repo, await getLocale()));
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
          {t("detail.actions.breakdown")}
        </Link>
      </div>
    ) : (
      <DisabledReason decision={decision}>
        <Button type="button" variant="outline">
          {t("detail.actions.breakdown")}
        </Button>
      </DisabledReason>
    )
  ) : undefined;
  const ctx = permissionContext(state);
  const testWrite = can("test.write", ctx);
  const writeTest =
    isRequirement(doc) && breakdownOffered(ctx) ? (
      testWrite.allowed ? (
        <div>
          <Link href={`/repos/${repoPath}/tests/new?requirement=${encodeURIComponent(doc.path)}`} className={buttonVariants({ variant: "outline" })}>
            {t("detail.actions.writeTest")}
          </Link>
        </div>
      ) : (
        <DisabledReason decision={testWrite}>
          <Button type="button" variant="outline">
            {t("detail.actions.writeTest")}
          </Button>
        </DisabledReason>
      )
    ) : undefined;
  const retired = detail.lifecycle.retired;
  const lifecycle = lifecycleDecision(ctx, doc.type);
  const lifecycleLabel = retired ? t("detail.actions.restore") : t("detail.actions.lifecycle");
  const lifecycleEntry =
    ctx.membersKnown && !doc.review?.isNew && LIFECYCLE_TYPES.includes(doc.type) ? (
      lifecycle.allowed ? (
        <div>
          <Link href={`${docHrefIn(repoPath, doc.path)}/lifecycle`} className={buttonVariants({ variant: "outline" })}>
            {lifecycleLabel}
          </Link>
        </div>
      ) : (
        <DisabledReason decision={lifecycle}>
          <Button type="button" variant="outline">
            {lifecycleLabel}
          </Button>
        </DisabledReason>
      )
    ) : undefined;
  const refusal = edit ? null : editRefusal(state, doc.type);
  const workActions =
    breakdown || writeTest || lifecycleEntry || edit || refusal ? (
      <>
        {breakdown}
        {writeTest}
        {lifecycleEntry}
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
          <p className="text-sm text-muted-foreground">
            <MsgText msg={refusal} />
          </p>
        ) : null}
      </>
    ) : undefined;
  const actions = retired ? lifecycleEntry : workActions;
  let testRecord: ReactNode;
  if (doc.type === "test" && !retired && breakdownOffered(ctx)) {
    const decision = !testWrite.allowed
      ? testWrite
      : ["ready", "passed", "failed"].includes(doc.status ?? "")
        ? testWrite
        : ({ allowed: false, reason: msg("pm.testRun.needReady") } as const);
    const bug = can("bug.create", ctx);
    const bugLink = (
      <Link href={bugFromTestHref(owner, repo, doc.path)} className={buttonVariants({ variant: "outline" })}>
        {t("write.test.createBug")}
      </Link>
    );
    testRecord = (
      <>
        <TestRecordForm owner={owner} repo={repo} path={doc.path} decision={decision} action={recordTestRunAction} />
        {bug.allowed ? (
          <div>{bugLink}</div>
        ) : (
          <DisabledReason decision={bug}>
            <Button type="button" variant="outline">
              {t("write.test.createBug")}
            </Button>
          </DisabledReason>
        )}
      </>
    );
  }
  const issueId = CONVERSATION_TYPES.includes(doc.type) ? issueIdOf(doc.fields) : null;
  let conversation: ReactNode;
  if (issueId) {
    if (doc.review) {
      conversation = (
        <section aria-labelledby="conversation-heading" className="flex flex-col gap-2">
          <h2 id="conversation-heading" className="text-section font-semibold">
            {t("detail.conversation.heading")}
          </h2>
          <p className="flex gap-2 text-sm">
            <span>{t("detail.conversation.leaveInReview")}</span>
            <Link href={reviewPath(state.ref, doc.review.changeRequestId)} className="underline">
              {t("detail.conversation.reviewScreen")}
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
  const mainByPath = new Map(state.docs.filter((d) => !d.review?.isNew).map((d) => [d.path, d]));
  const pending = pendingLifecycle(doc.path, mainByPath, openChangeRequestDocs(state));
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <DocDetailView
        detail={detail}
        repoPath={repoPath}
        actions={actions}
        pending={pending}
        reviewHref={pending ? reviewPath(state.ref, pending.changeRequestId) : null}
      />
      {testRecord}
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
