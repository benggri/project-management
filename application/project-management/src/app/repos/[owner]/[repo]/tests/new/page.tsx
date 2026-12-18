import { Suspense } from "react";
import { msg } from "@/i18n/types";
import { Button, Skeleton } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { TestForm } from "@/components/write/test-form";
import { loadRepoState } from "@/lib/write/context";
import { loadTestForm } from "@/lib/write/tests";
import { withVcs } from "@/lib/with-vcs";
import { createTestAction } from "./actions";
import { getLocale } from "@/i18n/server";

async function NewTestContent({
  params,
  searchParams,
}: {
  params: Promise<{ owner: string; repo: string }>;
  searchParams: Promise<{ requirement?: string | string[] }>;
}) {
  const [{ owner, repo }, { requirement }] = await Promise.all([params, searchParams]);
  const start = typeof requirement === "string" ? requirement : null;
  const data = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    return state ? loadTestForm(vcs, state, start) : null;
  });
  return (
    <>
      <h1 className="mb-4 text-title font-semibold">새 TEST</h1>
      {data?.decision.allowed ? (
        <TestForm owner={owner} repo={repo} data={data} action={createTestAction} />
      ) : (
        <DisabledReason decision={data?.decision ?? { allowed: false, reason: msg("pm.permission.noWrite") }}>
          <Button type="button">만들기</Button>
        </DisabledReason>
      )}
    </>
  );
}

export default function NewTestPage({ params, searchParams }: PageProps<"/repos/[owner]/[repo]/tests/new">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <NewTestContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
