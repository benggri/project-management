import { Suspense } from "react";
import { notFound } from "next/navigation";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { Button, Skeleton } from "@/components/shared/ui";
import { BreakdownForm } from "@/components/write/breakdown-form";
import { DisabledReason } from "@/components/write/disabled-reason";
import { loadBreakdown } from "@/lib/write/breakdown";
import { loadRepoState } from "@/lib/write/context";
import { withVcs } from "@/lib/with-vcs";
import { breakdownAction } from "./actions";
import { getLocale, getT } from "@/i18n/server";

async function BreakdownContent({ params }: Readonly<{
  params: Promise<{ owner: string; repo: string; id: string }>
}>) {
  const [{ owner, repo, id }, { t }] = await Promise.all([params, getT()]);
  const data = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    return state ? loadBreakdown(vcs, state, id) : null;
  });
  if (!data) notFound();
  const heading = t("forms.breakdown.heading", { id: data.start.id, title: data.start.title });

  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <h1 className="text-title font-semibold">{heading}</h1>
        <PageHelp section="screen-breakdown" page={t("forms.breakdown.page")} />
        <span className="ml-6 inline-flex">
          <HelpTip tip="form-breakdown" />
        </span>
      </div>
      {data.decision.allowed ? (
        <BreakdownForm owner={owner} repo={repo} data={data} action={breakdownAction} />
      ) : (
        <DisabledReason decision={data.decision}>
          <Button type="button">{t("forms.create")}</Button>
        </DisabledReason>
      )}
    </>
  );
}

export default function BreakdownPage({ params }: Readonly<
  PageProps<"/repos/[owner]/[repo]/requirements/[id]/breakdown">
>) {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <BreakdownContent params={params} />
    </Suspense>
  );
}
