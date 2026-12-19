import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { MarkdownView } from "@/components/editor/markdown-view";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { Button, Skeleton } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { SplitForm } from "@/components/write/split-form";
import { isRetired } from "@/lib/pm/lifecycle";
import { can } from "@/lib/pm/permissions";
import { loadRepoState, permissionContext } from "@/lib/write/context";
import { withVcs } from "@/lib/with-vcs";
import { splitAction } from "./actions";
import { getLocale, getT } from "@/i18n/server";

async function SplitContent({ params }: Readonly<{ params: Promise<{ owner: string; repo: string; id: string }> }>) {
  const [{ owner, repo, id }, { t }] = await Promise.all([params, getT()]);
  const state = await withVcs(async (vcs) => loadRepoState(vcs, owner, repo, await getLocale()));
  const req = state?.docs.find((d) => d.type === "requirement" && d.id === id);
  if (!state || !req) notFound();
  const decision = can("requirement.split", permissionContext(state));
  const accepted = req.status === "accepted" && !isRetired(req);
  let splitPanel: ReactNode;
  if (!accepted) splitPanel = <p className="text-sm text-muted-foreground">{t("write.split.notAccepted")}</p>;
  else if (decision.allowed) splitPanel = <SplitForm owner={owner} repo={repo} reqId={id} action={splitAction} />;
  else
    splitPanel = (
      <DisabledReason decision={decision}>
        <Button type="button">{t("forms.createPr")}</Button>
      </DisabledReason>
    );

  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <h1 className="text-title font-semibold">{t("forms.split.heading", { id: String(req.id) })}</h1>
        <PageHelp section="screen-split" page={t("forms.split.page")} />
        <span className="ml-6 inline-flex">
          <HelpTip tip="form-split" />
        </span>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-label={t("forms.split.source")} className="flex flex-col gap-2">
          <h2 className="text-section font-semibold">{req.title}</h2>
          <MarkdownView source={req.body} />
        </section>
        <section aria-label={t("forms.split.items")} className="flex flex-col gap-3">
          {splitPanel}
        </section>
      </div>
    </>
  );
}

export default function SplitPage({ params }: Readonly<PageProps<"/repos/[owner]/[repo]/requirements/[id]/split">>) {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <SplitContent params={params} />
    </Suspense>
  );
}
