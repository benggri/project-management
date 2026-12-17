import { Alert, AlertDescription, AlertTitle } from "@/components/shared/ui";
import { MembersPanel } from "@/components/dashboard/members-panel";
import { SummaryBar } from "@/components/dashboard/summary-bar";
import { TraceTable } from "@/components/dashboard/trace-table";
import { WarningsPanel } from "@/components/dashboard/warnings-panel";
import { loadDashboard } from "@/lib/pm/load-dashboard";
import { withVcs } from "@/lib/with-vcs";

export async function DashboardContent({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  const result = await withVcs((vcs) => loadDashboard(vcs, { owner, name: repo }));

  if (result.kind === "no-access") {
    return (
      <Alert variant="destructive">
        <AlertTitle>접근 권한 없음</AlertTitle>
        <AlertDescription>이 저장소에 접근할 권한이 없습니다.</AlertDescription>
      </Alert>
    );
  }
  if (result.kind === "forbidden") {
    return (
      <Alert variant="destructive">
        <AlertTitle>접근이 거부되었습니다</AlertTitle>
        <AlertDescription>
          조직의 OAuth App 접근 제한 또는 SSO 승인이 필요할 수 있습니다. 조직 관리자에게 OAuth App 승인을 요청하거나
          SSO 인증을 완료한 뒤 다시 시도하세요.
        </AlertDescription>
      </Alert>
    );
  }
  if (result.kind === "empty") {
    return (
      <Alert>
        <AlertTitle>docs/ 골격이 없습니다</AlertTitle>
        <AlertDescription>
          {result.repo.fullName}에 docs/ 폴더가 없거나 비어 있습니다. index.md, members.md, requirements/ 등
          골격을 만든 뒤 다시 확인하세요.
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold">{result.repo.fullName}</h1>
      <SummaryBar summary={result.summary} />
      <TraceTable rows={result.rows} />
      <WarningsPanel warnings={result.warnings} truncated={result.truncated} />
      {result.members ? <MembersPanel members={result.members} /> : null}
    </div>
  );
}
