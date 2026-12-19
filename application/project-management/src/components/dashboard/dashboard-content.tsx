import Link from "next/link";
import { FolderOpen, Lock, ShieldX } from "lucide-react";
import { ChartsSection } from "@/components/dashboard/charts/charts-section";
import { RetryButton } from "@/components/dashboard/retry-button";
import { DirectBanner } from "@/components/dashboard/direct-banner";
import { SkeletonOffer } from "@/components/dashboard/skeleton-offer";
import { MembersPanel } from "@/components/dashboard/members-panel";
import { PipelineCards } from "@/components/dashboard/pipeline-cards";
import { RepoMeta } from "@/components/dashboard/repo-meta";
import { DashboardSections } from "@/components/dashboard/dashboard-sections";
import { MyWork } from "@/components/dashboard/my-work";
import { WorkExplorer } from "@/components/dashboard/work-explorer";
import { WarningsPanel } from "@/components/dashboard/warnings-panel";
import { PageHelp } from "@/components/help/page-help";
import { StateMessage } from "@/components/shared/state-message";
import { Button, Separator } from "@/components/shared/ui";
import { UnsplitReqs } from "@/components/dashboard/unsplit-reqs";
import { can } from "@/lib/pm/permissions";
import { skeletonDecision } from "@/lib/pm/skeleton";
import { initSkeletonAction } from "@/app/repos/[owner]/[repo]/actions";
import { loadDashboard } from "@/lib/pm/load-dashboard";
import { attention, toTraceViews } from "@/lib/pm/view";
import { InstallLink } from "@/components/shared/install-link";
import { getT } from "@/i18n/server";
import { installUrl } from "@/lib/vcs";
import { withVcs } from "@/lib/with-vcs";

const backToList = (label: string) => (
  <div className="flex gap-2">
    <RetryButton />
    <Button render={<Link href="/repos" />} nativeButton={false} variant="outline">
      {label}
    </Button>
  </div>
);

export async function DashboardContent({ params }: Readonly<{ params: Promise<{ owner: string; repo: string }> }>) {
  const [{ owner, repo }, { t }] = await Promise.all([params, getT()]);
  const backLink = backToList(t("shell.backToList"));
  const dashboardHelp = <PageHelp section="screen-dashboard" page={t("shell.nav.dashboard")} />;
  const result = await withVcs((vcs) => loadDashboard(vcs, { owner, name: repo }));

  const appInstallUrl = installUrl();
  if (result.kind === "no-access") {
    return (
      <StateMessage
        as="h1"
        headingExtra={dashboardHelp}
        icon={Lock}
        tone="danger"
        title={t("dashboard.access.noAccessTitle")}
        description={
          appInstallUrl ? (
            <>
              {t("dashboard.access.noAccessApp")} <InstallLink href={appInstallUrl} />
            </>
          ) : (
            t("dashboard.access.noAccess")
          )
        }
        action={backLink}
      />
    );
  }
  if (result.kind === "forbidden") {
    return (
      <StateMessage
        as="h1"
        headingExtra={dashboardHelp}
        icon={ShieldX}
        tone="danger"
        title={t("dashboard.access.forbiddenTitle")}
        description={
          appInstallUrl ? t("dashboard.access.forbiddenApp") : t("dashboard.access.forbiddenOauth")
        }
        action={backLink}
      />
    );
  }
  if (result.kind === "empty") {
    return (
      <div className="flex flex-col gap-6">
        <DirectBanner direct={result.ops.direct} />
        <StateMessage
          as="h1"
          headingExtra={dashboardHelp}
          icon={FolderOpen}
          title={t("dashboard.access.emptyTitle")}
          description={t("dashboard.access.emptyDescription", { name: result.repo.fullName })}
          action={
            <>
              <SkeletonOffer
                owner={owner}
                repo={repo}
                init={result.ops.init.map((c) => ({ id: c.id, url: c.url }))}
                offer={result.skeleton.offer}
                decision={skeletonDecision(result.repo.permission, result.commitSha)}
                action={initSkeletonAction}
                variant="empty"
              />
              {backLink}
            </>
          }
        />
      </div>
    );
  }
  const views = toTraceViews(result.rows, result.permissions);
  const hasUnsplit = views.some((v) => v.splitReq) || result.unsplit.length > 0;
  const split = hasUnsplit ? can("requirement.split", result.permissions) : null;
  return (
    <div className="flex flex-col gap-6">
      <DirectBanner direct={result.ops.direct} />
      <RepoMeta
        fullName={result.repo.fullName}
        isPrivate={result.repo.private}
        defaultBranch={result.repo.defaultBranch}
        commitSha={result.commitSha}
        fetchedAt={result.fetchedAt}
      />
      <SkeletonOffer
        owner={owner}
        repo={repo}
        init={result.ops.init.map((c) => ({ id: c.id, url: c.url }))}
        offer={result.skeleton.offer}
        decision={skeletonDecision(result.repo.permission, result.commitSha)}
        action={initSkeletonAction}
        variant="alert"
      />
      <PipelineCards summary={result.summary} />
      {split ? <UnsplitReqs items={result.unsplit} repoPath={`${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`} split={split} /> : null}
      <DashboardSections
        views={views}
        repoPath={`${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`}
        attention={attention(result.summary, views, result.warnings.length, result.truncated)}
        workCount={result.work.length}
        memberCount={result.members ? result.members.length : null}
        myWork={
          result.myWork.length > 0 ? (
            <MyWork lists={result.myWork} repoPath={`${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`} />
          ) : undefined
        }
        charts={
          <ChartsSection
            charts={result.charts}
            owner={owner}
            repo={repo}
            branch={result.repo.defaultBranch}
          />
        }
        work={<WorkExplorer items={result.work} repoPath={`${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`} />}
        split={split}
      />
      <Separator />
      <WarningsPanel
        warnings={result.warnings}
        knownPaths={new Set(result.docPaths)}
        truncated={result.truncated}
        repoPath={`${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`}
      />
      <MembersPanel
        owner={owner}
        repo={repo}
        members={result.members}
        editDecision={result.membersEdit}
        pendingMembers={result.ops.members}
      />
    </div>
  );
}
