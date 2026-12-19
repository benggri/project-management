import { Suspense } from "react";
import { msg } from "@/i18n/types";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { Button, Skeleton } from "@/components/shared/ui";
import { BugForm } from "@/components/write/bug-form";
import { DisabledReason } from "@/components/write/disabled-reason";
import { loadBugForm } from "@/lib/write/bugs";
import { loadRepoState } from "@/lib/write/context";
import { withVcs } from "@/lib/with-vcs";
import { createBugAction } from "./actions";
import { getLocale, getT } from "@/i18n/server";

async function NewBugContent({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ owner: string; repo: string }>;
  searchParams: Promise<{ test?: string | string[] }>;
}>) {
  const [{ owner, repo }, { test }, { t }] = await Promise.all([params, searchParams, getT()]);
  const testPath = typeof test === "string" ? test : null;
  const data = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    return state ? loadBugForm(vcs, state, testPath) : null;
  });
  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <h1 className="text-title font-semibold">{t("forms.bug.heading")}</h1>
        <PageHelp section="screen-bug-new" page={t("forms.bug.heading")} />
        <span className="ml-6 inline-flex">
          <HelpTip tip="form-bug" />
        </span>
      </div>
      {data?.decision.allowed ? (
        <BugForm owner={owner} repo={repo} data={data} action={createBugAction} />
      ) : (
        <DisabledReason decision={data?.decision ?? { allowed: false, reason: msg("pm.permission.noWrite") }}>
          <Button type="button">{t("forms.create")}</Button>
        </DisabledReason>
      )}
    </>
  );
}

export default function NewBugPage({ params, searchParams }: Readonly<PageProps<"/repos/[owner]/[repo]/bugs/new">>) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <NewBugContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
