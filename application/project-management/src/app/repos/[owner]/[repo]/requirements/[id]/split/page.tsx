import { Suspense } from "react";
import { notFound } from "next/navigation";
import { MarkdownView } from "@/components/editor/markdown-view";
import { Button, Skeleton } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { SplitForm } from "@/components/write/split-form";
import { isRetired } from "@/lib/pm/lifecycle";
import { can } from "@/lib/pm/permissions";
import { loadRepoState, permissionContext } from "@/lib/write/context";
import { withVcs } from "@/lib/with-vcs";
import { splitAction } from "./actions";
import { getLocale } from "@/i18n/server";

async function SplitContent({ params }: { params: Promise<{ owner: string; repo: string; id: string }> }) {
  const { owner, repo, id } = await params;
  const state = await withVcs(async (vcs) => loadRepoState(vcs, owner, repo, await getLocale()));
  const req = state?.docs.find((d) => d.type === "requirement" && d.id === id);
  if (!state || !req) notFound();
  const decision = can("requirement.split", permissionContext(state));
  const accepted = req.status === "accepted" && !isRetired(req);

  return (
    <>
      <h1 className="mb-4 text-title font-semibold">
        {req.id} FR/NFR 분리
      </h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-label="원본 요구사항" className="flex flex-col gap-2">
          <h2 className="text-section font-semibold">{req.title}</h2>
          <MarkdownView source={req.body} />
        </section>
        <section aria-label="분리 항목" className="flex flex-col gap-3">
          {!accepted ? (
            <p className="text-sm text-muted-foreground">수락된 요구사항만 분리할 수 있습니다</p>
          ) : decision.allowed ? (
            <SplitForm owner={owner} repo={repo} reqId={id} action={splitAction} />
          ) : (
            <DisabledReason decision={decision}>
              <Button type="button">PR 만들기</Button>
            </DisabledReason>
          )}
        </section>
      </div>
    </>
  );
}

export default function SplitPage({ params }: PageProps<"/repos/[owner]/[repo]/requirements/[id]/split">) {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <SplitContent params={params} />
    </Suspense>
  );
}
