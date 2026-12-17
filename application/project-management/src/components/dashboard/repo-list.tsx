import { RepoTable } from "@/components/dashboard/repo-table";
import { withVcs } from "@/lib/with-vcs";

export async function RepoList() {
  const repos = await withVcs((vcs) => vcs.listRepositories());
  return <RepoTable repos={repos} />;
}
