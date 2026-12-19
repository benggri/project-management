import { PackageOpen } from "lucide-react";
import { RepoTable } from "@/components/dashboard/repo-table";
import { InstallLink } from "@/components/shared/install-link";
import { StateMessage } from "@/components/shared/state-message";
import { getT } from "@/i18n/server";
import { installUrl } from "@/lib/vcs";
import { withVcs } from "@/lib/with-vcs";

export async function RepoList() {
  const { t } = await getT();
  const { repos, installations } = await withVcs(async (vcs) => {
    const installations = await vcs.listInstallations();
    const repos = await vcs.listRepositories(installations);
    return { repos, installations };
  });
  const url = installations ? installUrl() : null;
  if (installations && installations.length === 0 && url) {
    return (
      <StateMessage
        icon={PackageOpen}
        title={t("shell.repos.noInstallTitle")}
        description={t("shell.repos.noInstallDescription")}
        action={<InstallLink href={url} button label={t("shell.install.install")} />}
      />
    );
  }
  return (
    <>
      {url ? (
        <div className="flex justify-end text-sm">
          <InstallLink href={url} label={t("shell.install.manage")} />
        </div>
      ) : null}
      <RepoTable repos={repos} />
    </>
  );
}
