import { Suspense } from "react";
import { createRepositoryAction } from "@/app/repos/new/actions";
import { HelpTip } from "@/components/help/help-tip";
import { PageHelp } from "@/components/help/page-help";
import { NewRepoForm } from "@/components/write/new-repo-form";
import { Skeleton } from "@/components/shared/ui";
import { getT } from "@/i18n/server";
import { creatableOwnersForMode } from "@/lib/write/repos";
import { installUrl } from "@/lib/vcs";
import { withVcs } from "@/lib/with-vcs";

async function NewRepoContent() {
  const { owners, hidden } = await withVcs(async (vcs) =>
    creatableOwnersForMode(await vcs.listCreatableOwners(), await vcs.listInstallations()),
  );
  return (
    <NewRepoForm
      owners={owners}
      action={createRepositoryAction}
      installUrl={hidden > 0 ? installUrl() : null}
    />
  );
}

export default async function NewRepoPage() {
  const { t } = await getT();
  return (
    <main id="main" className="flex flex-col gap-4 p-6">
      <div className="flex items-center gap-2">
        <h1 className="text-title font-semibold">{t("shell.repos.newRepo")}</h1>
        <PageHelp section="screen-repo-new" page={t("shell.repos.newRepo")} />
        <span className="ml-6 inline-flex">
          <HelpTip tip="form-repo-new" />
        </span>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full max-w-xl" />}>
        <NewRepoContent />
      </Suspense>
    </main>
  );
}
