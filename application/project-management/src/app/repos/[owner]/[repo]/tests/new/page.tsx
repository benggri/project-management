import { Suspense } from "react";
import { msg } from "@/i18n/types";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { Button, Skeleton } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { TestForm } from "@/components/write/test-form";
import { loadRepoState } from "@/lib/write/context";
import { loadTestForm } from "@/lib/write/tests";
import { withVcs } from "@/lib/with-vcs";
import { createTestAction } from "./actions";
import { getLocale, getT } from "@/i18n/server";

async function NewTestContent({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ owner: string; repo: string }>;
  searchParams: Promise<{ requirement?: string | string[] }>;
}>) {
  const [{ owner, repo }, { requirement }, { t }] = await Promise.all([params, searchParams, getT()]);
  const start = typeof requirement === "string" ? requirement : null;
  const data = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    return state ? loadTestForm(vcs, state, start) : null;
  });
  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <h1 className="text-title font-semibold">{t("forms.test.heading")}</h1>
        <PageHelp section="screen-test-new" page={t("forms.test.heading")} />
        <span className="ml-6 inline-flex">
          <HelpTip tip="form-test" />
        </span>
      </div>
      {data?.decision.allowed ? (
        <TestForm owner={owner} repo={repo} data={data} action={createTestAction} />
      ) : (
        <DisabledReason decision={data?.decision ?? { allowed: false, reason: msg("pm.permission.noWrite") }}>
          <Button type="button">{t("forms.create")}</Button>
        </DisabledReason>
      )}
    </>
  );
}

export default function NewTestPage({ params, searchParams }: Readonly<PageProps<"/repos/[owner]/[repo]/tests/new">>) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <NewTestContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
