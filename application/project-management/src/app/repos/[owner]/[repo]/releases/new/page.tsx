import { Suspense } from "react";
import { msg } from "@/i18n/types";
import { Button, Skeleton } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { ReleaseForm } from "@/components/write/release-form";
import { loadRepoState } from "@/lib/write/context";
import { loadReleaseForm } from "@/lib/write/releases";
import { withVcs } from "@/lib/with-vcs";
import { createReleaseAction } from "./actions";
import { getLocale } from "@/i18n/server";

async function NewReleaseContent({ params }: { params: Promise<{ owner: string; repo: string }> }) {
  const { owner, repo } = await params;
  const data = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    return state ? loadReleaseForm(vcs, state) : null;
  });
  return (
    <>
      <h1 className="mb-4 text-title font-semibold">새 RELEASE</h1>
      {data?.decision.allowed ? (
        <ReleaseForm owner={owner} repo={repo} data={data} action={createReleaseAction} />
      ) : (
        <DisabledReason decision={data?.decision ?? { allowed: false, reason: msg("pm.permission.noWrite") }}>
          <Button type="button">만들기</Button>
        </DisabledReason>
      )}
    </>
  );
}

export default function NewReleasePage({ params }: PageProps<"/repos/[owner]/[repo]/releases/new">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <NewReleaseContent params={params} />
    </Suspense>
  );
}
