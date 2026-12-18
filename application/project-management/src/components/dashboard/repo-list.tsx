import { PackageOpen } from "lucide-react";
import { RepoTable } from "@/components/dashboard/repo-table";
import { InstallLink } from "@/components/shared/install-link";
import { StateMessage } from "@/components/shared/state-message";
import { installUrl } from "@/lib/vcs";
import { withVcs } from "@/lib/with-vcs";

export async function RepoList() {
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
        title="GitHub App이 설치된 저장소가 없습니다"
        description="관리할 저장소에 App을 설치하면 여기에 나타납니다."
        action={<InstallLink href={url} button label="App 설치하기" />}
      />
    );
  }
  return (
    <>
      {url ? (
        <div className="flex justify-end text-sm">
          <InstallLink href={url} label="App 설치 관리" />
        </div>
      ) : null}
      <RepoTable repos={repos} />
    </>
  );
}
