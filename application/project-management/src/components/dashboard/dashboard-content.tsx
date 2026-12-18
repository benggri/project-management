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
import { StateMessage } from "@/components/shared/state-message";
import { Button, Separator } from "@/components/shared/ui";
import { UnsplitReqs } from "@/components/dashboard/unsplit-reqs";
import { can } from "@/lib/pm/permissions";
import { skeletonDecision } from "@/lib/pm/skeleton";
import { initSkeletonAction } from "@/app/repos/[owner]/[repo]/actions";
import { loadDashboard } from "@/lib/pm/load-dashboard";
import { attention, toTraceViews } from "@/lib/pm/view";
import { InstallLink } from "@/components/shared/install-link";
import { installUrl } from "@/lib/vcs";
import { withVcs } from "@/lib/with-vcs";

const backToList = (
  <div className="flex gap-2">
    <RetryButton />
    <Button render={<Link href="/repos" />} nativeButton={false} variant="outline">
      저장소 목록으로
    </Button>
  </div>
);

export async function DashboardContent({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  const result = await withVcs((vcs) => loadDashboard(vcs, { owner, name: repo }));

  const appInstallUrl = installUrl();
  if (result.kind === "no-access") {
    return (
      <StateMessage
        as="h1"
        icon={Lock}
        tone="danger"
        title="접근 권한 없음"
        description={
          appInstallUrl ? (
            <>
              이 저장소에 접근할 권한이 없습니다. GitHub App이 이 저장소에 설치되지 않았을 수 있습니다.{" "}
              <InstallLink href={appInstallUrl} />
            </>
          ) : (
            "이 저장소에 접근할 권한이 없습니다."
          )
        }
        action={backToList}
      />
    );
  }
  if (result.kind === "forbidden") {
    return (
      <StateMessage
        as="h1"
        icon={ShieldX}
        tone="danger"
        title="접근이 거부되었습니다"
        description={
          appInstallUrl
            ? "조직의 SSO 승인이 필요하거나 GitHub App 권한이 부족할 수 있습니다. 조직 관리자에게 확인을 요청하거나 SSO 인증을 완료한 뒤 다시 시도하세요."
            : "조직의 OAuth App 접근 제한 또는 SSO 승인이 필요할 수 있습니다. 조직 관리자에게 OAuth App 승인을 요청하거나 SSO 인증을 완료한 뒤 다시 시도하세요."
        }
        action={backToList}
      />
    );
  }
  if (result.kind === "empty") {
    return (
      <div className="flex flex-col gap-6">
        <DirectBanner direct={result.ops.direct} />
        <StateMessage
          as="h1"
          icon={FolderOpen}
          title="docs/ 골격이 없습니다"
          description={`${result.repo.fullName}에 docs/ 폴더가 없거나 비어 있습니다. index.md, members.md, requirements/ 등 골격을 만든 뒤 다시 확인하세요.`}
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
              {backToList}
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
