import { Suspense } from "react";
import { msg, type Msg } from "@/i18n/types";
import { MsgText } from "@/i18n/msg-text";
import Link from "next/link";
import { CircleX, GitMerge } from "lucide-react";
import { notFound } from "next/navigation";
import { LocalTime } from "@/components/dashboard/local-time";
import { MarkdownView } from "@/components/editor/markdown-view";
import { REVIEW_BADGE_LABEL } from "@/components/dashboard/status-labels";
import { PageHelp } from "@/components/help/page-help";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, Button, Skeleton } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { DocEditForm } from "@/components/write/doc-edit-form";
import { ReviewActions } from "@/components/write/review-actions";
import { ReviewThread } from "@/components/write/review-thread";
import { docHrefIn } from "@/lib/pm/detail";
import { lifecycleChangeOf, lifecycleEditLocked, lifecycleSentence, lifecycleVerbOf } from "@/lib/pm/lifecycle";
import { parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { can, type Decision } from "@/lib/pm/permissions";
import { reviewBadge, serviceAuthorOf } from "@/lib/pm/review";
import {
  kindOfPath,
  loadRepoState,
  openChangeRequestDocs,
  permissionContext,
  targetProblem,
} from "@/lib/write/context";
import { MULTI_DOC_MESSAGE, SERVICE_NOTICE } from "@/lib/write/result";
import { withVcs } from "@/lib/with-vcs";
import { commentAction, decideAction, editAction } from "./actions";
import { getLocale, getT } from "@/i18n/server";

const NO_DOC_MESSAGE = msg("write.noDocForDecision");
const text = (v: unknown) => (typeof v === "string" ? v : null);
const FINAL_STATUS: Record<string, "accept" | "reject"> = { accepted: "accept", rejected: "reject" };

type ReviewParams = Promise<{ owner: string; repo: string; id: string }>;
type Change = NonNullable<ReturnType<typeof lifecycleChangeOf>>;
type Parsed = ReturnType<typeof parseDocument>;
type ReviewData = NonNullable<Awaited<ReturnType<typeof loadReviewData>>>;
type Translate = Awaited<ReturnType<typeof getT>>["t"];

const docPathOf = (change: Change | null, docPaths: string[]): string | null => {
  if (!change) return docPaths[0] ?? null;
  return change.kind === "supersede-new" ? change.newPath : change.oldPath;
};

const newPathOf = (change: Change | null): string | null => {
  if (change?.kind === "supersede-new") return change.newPath;
  return change?.kind === "supersede" ? change.targetPath : null;
};

async function loadReviewData(owner: string, repo: string, id: string) {
  return withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    if (!state) return null;
    const cr = await vcs.getChangeRequest(state.ref, id);
    if (!cr) return null;
    const docPaths = cr.changedPaths.filter((p) => p.startsWith("docs/") && p.endsWith(".md"));
    const open = cr.state === "open" ? openChangeRequestDocs(state).find((o) => o.changeRequest.id === id) : undefined;
    const headDocs = open?.docs ?? [];
    const mainByPath = new Map(state.docs.filter((d) => !d.review?.isNew).map((d) => [d.path, d]));
    const change = cr.state === "open" ? lifecycleChangeOf(cr, headDocs, mainByPath) : null;
    const path = docPathOf(change, docPaths);
    const branch = cr.state === "open" ? cr.headBranch : state.repo.defaultBranch;
    const [file, entries] = await Promise.all([
      path ? vcs.readFile(state.ref, branch, path) : Promise.resolve(null),
      vcs.listReviews(state.ref, id),
    ]);
    const isEdit = path ? !cr.addedPaths.includes(path) : false;
    return { state, cr, docPaths, path, file, isEdit, entries, change, mainByPath, headDocs };
  });
}

function StateBadges({ cr, parsed, t }: Readonly<{ cr: ReviewData["cr"]; parsed: Parsed; t: Translate }>) {
  const finalVerdict = parsed?.status ? FINAL_STATUS[parsed.status] : undefined;
  if (cr.state === "merged") {
    return (
      <StatusBadge tone="success" icon={GitMerge}>
        {finalVerdict
          ? t("review.mergedWithStatus", { status: t(`write.verdict.${finalVerdict}`) })
          : t("review.merged")}
      </StatusBadge>
    );
  }
  return cr.state === "closed" ? (
    <StatusBadge tone="neutral" icon={CircleX}>
      {t("status.closed")}
    </StatusBadge>
  ) : null;
}

async function ReviewHeader({
  cr,
  parsed,
  label,
  dashboard,
}: Readonly<{
  cr: ReviewData["cr"];
  parsed: Parsed;
  label: (typeof REVIEW_BADGE_LABEL)[keyof typeof REVIEW_BADGE_LABEL] | null;
  dashboard: string;
}>) {
  const { t } = await getT();
  const fields = parsed?.fields ?? {};
  const issue = text(fields["x-pm-issue"]);
  const requestedBy = text(fields["x-pm-requested-by"]);
  const author = text(fields["x-pm-author"]) ?? cr.author;
  const serviceAuthor = serviceAuthorOf(cr);
  const mergedHint = t("review.checkOnDashboard", { link: "{link}" }).split("{link}");
  return (
    <header className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h1 className="text-title font-semibold">
          {parsed?.id ?? ""} {parsed?.title ?? cr.title}
        </h1>
        <PageHelp section="screen-review-detail" page={t("review.detailPage")} />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {label ? (
          <StatusBadge tone={label.tone} icon={label.icon}>
            <MsgText msg={label.label} />
          </StatusBadge>
        ) : null}
        <StateBadges cr={cr} parsed={parsed} t={t} />
        <a href={cr.url} target="_blank" rel="noreferrer" className="underline">
          PR ↗
        </a>
        {issue && /^https?:\/\//i.test(issue) ? (
          <a href={issue} target="_blank" rel="noreferrer" className="underline">
            Issue ↗
          </a>
        ) : null}
        <span>{t("review.author", { author })}</span>
        {requestedBy ? <span>{t("review.requestedBy", { login: requestedBy })}</span> : null}
        <span>
          {t("review.created")} <LocalTime iso={cr.createdAt} />
        </span>
      </div>
      {serviceAuthor ? (
        <p className="text-sm text-muted-foreground">{t("review.serviceAuthor", { author: serviceAuthor })}</p>
      ) : null}
      {cr.state === "merged" ? (
        <p className="text-sm">
          {mergedHint[0]}
          <Link href={dashboard} className="underline">
            {t("shell.nav.dashboard")}
          </Link>
          {mergedHint[1]}
        </p>
      ) : null}
    </header>
  );
}

function LifecycleNote({
  change,
  repoPath,
  oldDoc,
  newDoc,
}: Readonly<{
  change: Change;
  repoPath: string;
  oldDoc: ParsedDoc | undefined;
  newDoc: ParsedDoc | undefined;
}>) {
  const newPath = newPathOf(change);
  const docLabel = (d: ParsedDoc | undefined, p: string) => d?.id ?? p;
  return (
    <div className="flex flex-col gap-1 rounded-xl border bg-muted/40 p-4 text-sm">
      <p>
        <MsgText
          msg={lifecycleSentence(change, {
            old: docLabel(oldDoc, change.oldPath),
            new: newPath ? docLabel(newDoc, newPath) : undefined,
          })}
        />
      </p>
      <p className="flex flex-wrap gap-3">
        <Link href={docHrefIn(repoPath, change.oldPath)} className="underline">
          {docLabel(oldDoc, change.oldPath)} {oldDoc?.title}
        </Link>
        {newPath ? (
          <Link href={docHrefIn(repoPath, newPath)} className="underline">
            {docLabel(newDoc, newPath)} {newDoc?.title}
          </Link>
        ) : null}
      </p>
    </div>
  );
}

async function EditSection({
  owner,
  repo,
  cr,
  path,
  file,
  parsed,
  editDecision,
}: Readonly<{
  owner: string;
  repo: string;
  cr: ReviewData["cr"];
  path: string;
  file: NonNullable<ReviewData["file"]>;
  parsed: NonNullable<Parsed>;
  editDecision: Decision;
}>) {
  const { t } = await getT();
  if (!editDecision.allowed) {
    return (
      <DisabledReason decision={editDecision}>
        <Button type="button" variant="outline" className="self-start">
          {t("review.edit")}
        </Button>
      </DisabledReason>
    );
  }
  return (
    <>
      {editDecision.via === "service" ? (
        <p className="text-sm text-muted-foreground">
          <MsgText msg={SERVICE_NOTICE} />
        </p>
      ) : null}
      <DocEditForm
        key={file.blobSha}
        owner={owner}
        repo={repo}
        path={path}
        baseBlobSha={file.blobSha}
        changeRequestId={cr.state === "open" ? cr.id : undefined}
        initialTitle={parsed.title ?? ""}
        initialBody={parsed.body}
        action={editAction}
      />
    </>
  );
}

function DecisionSection({
  owner,
  repo,
  data,
  problem,
  kind,
  decision,
}: Readonly<{
  owner: string;
  repo: string;
  data: ReviewData;
  problem: Msg | null;
  kind: ReturnType<typeof kindOfPath>;
  decision: Decision;
}>) {
  const { cr, docPaths, isEdit, change } = data;
  if (cr.state === "open" && problem) {
    return (
      <Alert>
        <AlertDescription>
          <MsgText msg={problem} />
        </AlertDescription>
      </Alert>
    );
  }
  if ((docPaths.length === 1 || change !== null) && kind) {
    return (
      <ReviewActions
        owner={owner}
        repo={repo}
        changeRequestId={cr.id}
        expectedHeadSha={cr.headSha}
        kind={kind}
        isEdit={isEdit}
        decision={decision}
        action={decideAction}
        done={cr.state !== "open"}
        lifecycle={change ? lifecycleVerbOf(change) : undefined}
      />
    );
  }
  if (cr.state !== "open") return null;
  return (
    <Alert>
      <AlertDescription>
        <MsgText msg={docPaths.length === 0 ? NO_DOC_MESSAGE : MULTI_DOC_MESSAGE} />
      </AlertDescription>
    </Alert>
  );
}

const underReview = (crState: string, stateDoc: ParsedDoc | undefined, path: string | null) =>
  crState === "open" && stateDoc?.path === path && stateDoc.review?.isNew === true;

function badgeLabelOf(crState: string, stateDoc: ParsedDoc | undefined) {
  const badge = stateDoc ? reviewBadge(stateDoc) : null;
  return crState === "open" && badge ? REVIEW_BADGE_LABEL[badge] : null;
}

function editDecisionOf(
  kind: ReturnType<typeof kindOfPath>,
  ctx: ReturnType<typeof permissionContext>,
): Decision | null {
  if (!kind) return null;
  return can(kind === "REQ" ? "request.edit" : "requirement.edit", ctx);
}

function isEditable(data: ReviewData, kind: ReturnType<typeof kindOfPath>, problem: Msg | null): boolean {
  const { cr, change, file, path } = data;
  if (lifecycleEditLocked(change) || kind === null || file === null || path === null) return false;
  return cr.state === "open" ? problem === null : cr.state === "merged" && kind === "REQ";
}

async function ReviewContent({ params }: Readonly<{ params: ReviewParams }>) {
  const { owner, repo, id } = await params;
  const { t } = await getT();
  const data = await loadReviewData(owner, repo, id);
  if (!data) notFound();
  const { state, cr, path, file, entries, change, mainByPath, headDocs } = data;

  const parsed = path && file ? parseDocument({ path, content: file.content }) : null;
  const stateDoc = state.docs.find((d) => d.review?.changeRequestId === id);
  const label = badgeLabelOf(cr.state, stateDoc);
  const pageAuthor = text(parsed?.fields["x-pm-author"]) ?? undefined;
  const kind = path ? kindOfPath(path) : null;
  // 작성자 예외는 열린 변경 요청이 새로 추가한 (검토 중인) REQ에만 적용한다.
  const docAuthor = underReview(cr.state, stateDoc, path) ? pageAuthor : undefined;
  const problem = targetProblem(cr, state.repo.defaultBranch);
  const ctx = permissionContext(state);
  const dashboard = `/repos/${owner}/${repo}`;
  const newPath = newPathOf(change);
  const oldDoc = change ? mainByPath.get(change.oldPath) : undefined;
  const newDoc = newPath ? (headDocs.find((d) => d.path === newPath) ?? mainByPath.get(newPath)) : undefined;

  const decision = can(kind === "REQ" ? "request.decide" : "requirement.decide", ctx);
  const editDecision = editDecisionOf(kind, permissionContext(state, docAuthor, pageAuthor));
  const editable = isEditable(data, kind, problem);
  const splittable = kind === "REQ" && parsed?.status === "accepted" && parsed.id;

  return (
    <article className="flex max-w-3xl flex-col gap-4">
      <ReviewHeader cr={cr} parsed={parsed} label={label} dashboard={dashboard} />

      {change ? <LifecycleNote change={change} repoPath={`${owner}/${repo}`} oldDoc={oldDoc} newDoc={newDoc} /> : null}

      {parsed ? (
        <MarkdownView source={parsed.body} />
      ) : (
        <p className="text-sm text-muted-foreground">{t("review.cannotShow")}</p>
      )}

      {editable && path && file && parsed && editDecision ? (
        <EditSection
          owner={owner}
          repo={repo}
          cr={cr}
          path={path}
          file={file}
          parsed={parsed}
          editDecision={editDecision}
        />
      ) : null}

      {splittable ? (
        <SplitLink
          href={`${dashboard}/requirements/${encodeURIComponent(parsed.id!)}/split`}
          decision={can("requirement.split", ctx)}
          label={t("review.split")}
        />
      ) : null}

      <DecisionSection owner={owner} repo={repo} data={data} problem={problem} kind={kind} decision={decision} />

      <ReviewThread
        owner={owner}
        repo={repo}
        changeRequestId={cr.state === "open" ? cr.id : null}
        entries={entries}
        decision={can("review.comment", ctx)}
        action={commentAction}
      />
    </article>
  );
}

function SplitLink({ href, decision, label }: Readonly<{ href: string; decision: Decision; label: string }>) {
  return (
    <DisabledReason decision={decision}>
      {decision.allowed ? (
        <Button render={<Link href={href} />} nativeButton={false} variant="outline" className="self-start">
          {label}
        </Button>
      ) : (
        <Button type="button" variant="outline" className="self-start">
          {label}
        </Button>
      )}
    </DisabledReason>
  );
}

export default function ReviewPage({ params }: Readonly<PageProps<"/repos/[owner]/[repo]/reviews/[id]">>) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <ReviewContent params={params} />
    </Suspense>
  );
}
