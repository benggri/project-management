import { Suspense } from "react";
import { msg } from "@/i18n/types";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { Button, Skeleton } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { ReleaseForm } from "@/components/write/release-form";
import { loadRepoState } from "@/lib/write/context";
import { loadReleaseForm } from "@/lib/write/releases";
import { withVcs } from "@/lib/with-vcs";
import { createReleaseAction } from "./actions";
import { getLocale, getT } from "@/i18n/server";

async function NewReleaseContent({ params }: Readonly<{ params: Promise<{ owner: string; repo: string }> }>) {
  const [{ owner, repo }, { t }] = await Promise.all([params, getT()]);
  const data = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    return state ? loadReleaseForm(vcs, state) : null;
  });
  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <h1 className="text-title font-semibold">{t("forms.release.heading")}</h1>
        <PageHelp section="screen-release-new" page={t("forms.release.heading")} />
        <span className="ml-6 inline-flex">
          <HelpTip tip="form-release" />
        </span>
      </div>
      {data?.decision.allowed ? (
        <ReleaseForm owner={owner} repo={repo} data={data} action={createReleaseAction} />
      ) : (
        <DisabledReason decision={data?.decision ?? { allowed: false, reason: msg("pm.permission.noWrite") }}>
          <Button type="button">{t("forms.create")}</Button>
        </DisabledReason>
      )}
    </>
  );
}

export default function NewReleasePage({ params }: Readonly<PageProps<"/repos/[owner]/[repo]/releases/new">>) {
  return (
    <Suspense fallback={<Skeleton className="h-64 max-w-3xl" />}>
      <NewReleaseContent params={params} />
    </Suspense>
  );
}
