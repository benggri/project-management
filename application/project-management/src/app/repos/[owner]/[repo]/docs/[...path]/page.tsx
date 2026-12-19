import Link from "next/link";
import { MsgText } from "@/i18n/msg-text";
import { msg } from "@/i18n/types";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ConversationThread } from "@/components/detail/conversation-thread";
import { DocEditPanel } from "@/components/detail/doc-edit-panel";
import { DocDetailView } from "@/components/detail/doc-detail";
import { TestRecordForm } from "@/components/detail/test-record-form";
import { Button, Skeleton, buttonVariants } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { CONVERSATION_TYPES } from "@/lib/pm/conversation";
import { can, lifecycleDecision, type Decision } from "@/lib/pm/permissions";
import { LIFECYCLE_TYPES, pendingLifecycle } from "@/lib/pm/lifecycle";
import { breakdownAction, breakdownOffered, isRequirement } from "@/lib/pm/breakdown";
import { buildDocDetail, docHrefIn, pathFromSegments } from "@/lib/pm/detail";
import { buildGraph } from "@/lib/pm/graph";
import { withVcs } from "@/lib/with-vcs";
import { editRefusal, tryLoadDocEdit } from "@/lib/write/doc-edit";
import { bugFromTestHref } from "@/lib/write/tests";
import { loadConversation } from "@/lib/write/conversation";
import {
  issueIdOf,
  loadRepoState,
  openChangeRequestDocs,
  permissionContext,
  reviewPath,
  type RepoState,
} from "@/lib/write/context";
import { LIFECYCLE_SEGMENT, LifecycleContent } from "./lifecycle-content";
import { changeStatusAction, commentConversationAction, editWorkDocumentAction, recordTestRunAction, updateAssignmentAction } from "./actions";
import { getLocale, getT } from "@/i18n/server";

type DocParams = Promise<{ owner: string; repo: string; path: string[] }>;
type Detail = NonNullable<ReturnType<typeof buildDocDetail>>;

function ActionEntry({ decision, href, label }: Readonly<{ decision: Decision; href: string; label: string }>) {
  if (decision.allowed) {
    return (
      <div>
        <Link href={href} className={buttonVariants({ variant: "outline" })}>
          {label}
        </Link>
      </div>
    );
  }
  return (
    <DisabledReason decision={decision}>
      <Button type="button" variant="outline">
        {label}
      </Button>
    </DisabledReason>
  );
}

function testRunDecision(testWrite: Decision, status: string | null | undefined): Decision {
  if (!testWrite.allowed || ["ready", "passed", "failed"].includes(status ?? "")) return testWrite;
  return { allowed: false, reason: msg("pm.testRun.needReady") };
}

async function ConversationSection({
  owner,
  repo,
  state,
  doc,
  issueId,
}: Readonly<{ owner: string; repo: string; state: RepoState; doc: Detail["doc"]; issueId: string }>) {
  const { t } = await getT();
  if (doc.review) {
    return (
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
  }
  const { entries, failed } = await withVcs((vcs) => loadConversation(vcs, state.ref, issueId));
  return (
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

async function TestRecordSection({
  owner,
  repo,
  doc,
  ctx,
}: Readonly<{ owner: string; repo: string; doc: Detail["doc"]; ctx: ReturnType<typeof permissionContext> }>) {
  const { t } = await getT();
  const testWrite = can("test.write", ctx);
  return (
    <>
      <TestRecordForm
        owner={owner}
        repo={repo}
        path={doc.path}
        decision={testRunDecision(testWrite, doc.status)}
        action={recordTestRunAction}
      />
      <ActionEntry
        decision={can("bug.create", ctx)}
        href={bugFromTestHref(owner, repo, doc.path)}
        label={t("write.test.createBug")}
      />
    </>
  );
}

async function LifecycleEntry({
  state,
  doc,
  repoPath,
  retired,
}: Readonly<{ state: RepoState; doc: Detail["doc"]; repoPath: string; retired: boolean }>) {
  const { t } = await getT();
  const ctx = permissionContext(state);
  if (!ctx.membersKnown || doc.review?.isNew || !LIFECYCLE_TYPES.includes(doc.type)) return null;
  return (
    <ActionEntry
      decision={lifecycleDecision(ctx, doc.type)}
      href={`${docHrefIn(repoPath, doc.path)}/lifecycle`}
      label={retired ? t("detail.actions.restore") : t("detail.actions.lifecycle")}
    />
  );
}

async function EditEntry({
  owner,
  repo,
  state,
  doc,
}: Readonly<{ owner: string; repo: string; state: RepoState; doc: Detail["doc"] }>) {
  const edit = await withVcs((vcs) => tryLoadDocEdit(vcs, state, doc.path));
  if (edit) {
    return (
      <DocEditPanel
        owner={owner}
        repo={repo}
        data={edit}
        statusAction={changeStatusAction}
        assignmentAction={updateAssignmentAction}
        editAction={editWorkDocumentAction}
      />
    );
  }
  const refusal = editRefusal(state, doc.type);
  if (!refusal) return null;
  return (
    <p className="text-sm text-muted-foreground">
      <MsgText msg={refusal} />
    </p>
  );
}

async function WorkActions({
  owner,
  repo,
  state,
  doc,
  repoPath,
}: Readonly<{ owner: string; repo: string; state: RepoState; doc: Detail["doc"]; repoPath: string }>) {
  const { t } = await getT();
  const ctx = permissionContext(state);
  const decision = breakdownAction(ctx, doc);
  const offerTest = isRequirement(doc) && breakdownOffered(ctx);
  return (
    <>
      {decision ? (
        <ActionEntry
          decision={decision}
          href={`/repos/${repoPath}/requirements/${encodeURIComponent(doc.id!)}/breakdown`}
          label={t("detail.actions.breakdown")}
        />
      ) : null}
      {offerTest ? (
        <ActionEntry
          decision={can("test.write", ctx)}
          href={`/repos/${repoPath}/tests/new?requirement=${encodeURIComponent(doc.path)}`}
          label={t("detail.actions.writeTest")}
        />
      ) : null}
      <LifecycleEntry state={state} doc={doc} repoPath={repoPath} retired={false} />
      <EditEntry owner={owner} repo={repo} state={state} doc={doc} />
    </>
  );
}

async function DocContent({ params }: Readonly<{ params: DocParams }>) {
  const { owner, repo, path: segments } = await params;
  if (segments.length > 1 && segments.at(-1) === LIFECYCLE_SEGMENT) {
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
  const ctx = permissionContext(state);
  const retired = detail.lifecycle.retired;
  const actions = retired ? (
    <LifecycleEntry state={state} doc={doc} repoPath={repoPath} retired />
  ) : (
    <WorkActions owner={owner} repo={repo} state={state} doc={doc} repoPath={repoPath} />
  );
  const testRecord =
    doc.type === "test" && !retired && breakdownOffered(ctx) ? (
      <TestRecordSection owner={owner} repo={repo} doc={doc} ctx={ctx} />
    ) : null;
  const issueId = CONVERSATION_TYPES.includes(doc.type) ? issueIdOf(doc.fields) : null;
  const conversation =
    issueId ? <ConversationSection owner={owner} repo={repo} state={state} doc={doc} issueId={issueId} /> : null;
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

export default function DocDetailPage({ params }: Readonly<PageProps<"/repos/[owner]/[repo]/docs/[...path]">>) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <DocContent params={params} />
    </Suspense>
  );
}
