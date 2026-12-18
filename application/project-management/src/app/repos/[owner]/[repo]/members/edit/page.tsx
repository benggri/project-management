import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MsgText } from "@/i18n/msg-text";
import { Lock } from "lucide-react";
import { MembersEditor } from "@/components/write/members-editor";
import { StateMessage } from "@/components/shared/state-message";
import { Alert, AlertDescription, buttonVariants, Skeleton } from "@/components/shared/ui";
import { can } from "@/lib/pm/permissions";
import { loadRepoState, permissionContext } from "@/lib/write/context";
import { loadMembersEditor } from "@/lib/write/members";
import { withVcs } from "@/lib/with-vcs";
import { editMembersAction } from "./actions";
import { getLocale } from "@/i18n/server";

async function MembersEditContent({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  const loaded = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    if (!state) return null;
    const decision = can("members.edit", permissionContext(state));
    return { decision, data: decision.allowed ? await loadMembersEditor(vcs, state) : null };
  });
  if (!loaded) notFound();
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const back = (
    <Link href={base} className={buttonVariants({ variant: "outline" })}>
      대시보드로
    </Link>
  );
  const { decision, data } = loaded;
  if (!decision.allowed) {
    return <StateMessage as="h2" icon={Lock} title="역할을 편집할 수 없습니다" description={<MsgText msg={decision.reason} />} action={back} />;
  }
  if (!data) {
    return <StateMessage as="h2" icon={Lock} title="역할 파일이 필요합니다(골격 초기화)" description="대시보드에서 골격을 먼저 초기화하세요." action={back} />;
  }
  return (
    <>
      {data.continuing ? (
        <Alert>
          <AlertDescription>
            <a href={data.continuing.url} target="_blank" rel="noreferrer" className="underline">
              열린 PR #{data.continuing.id}(작성자 {data.continuing.author})에 이어서 커밋합니다 ↗
            </a>
          </AlertDescription>
        </Alert>
      ) : null}
      <MembersEditor owner={owner} repo={repo} data={data} action={editMembersAction} />
    </>
  );
}

export default function MembersEditPage({ params }: PageProps<"/repos/[owner]/[repo]/members/edit">) {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-title font-semibold">역할 편집</h1>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <MembersEditContent params={params} />
      </Suspense>
    </section>
  );
}
