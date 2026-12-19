import { ActivityLine } from "@/components/dashboard/charts/activity-line";
import { loadActivity } from "@/lib/pm/activity";
import { withVcs } from "@/lib/with-vcs";

export async function ActivitySection({ owner, repo, branch }: Readonly<{
  owner: string;
  repo: string;
  branch: string;
}>) {
  const result = await withVcs((vcs) => loadActivity(vcs, { owner, name: repo }, branch));
  return <ActivityLine result={result} />;
}
