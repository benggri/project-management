import { LocalTime } from "@/components/dashboard/local-time";
import { getT } from "@/i18n/server";

export async function RepoMeta({
  fullName,
  isPrivate,
  defaultBranch,
  commitSha,
  fetchedAt,
}: {
  fullName: string;
  isPrivate: boolean;
  defaultBranch: string;
  commitSha: string | null;
  fetchedAt: string;
}) {
  const { t } = await getT();
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-title font-semibold">{fullName}</h1>
      <p className="text-sm text-muted-foreground">
        {isPrivate ? t("shell.repos.private") : t("shell.repos.public")} · {defaultBranch}
        {commitSha ? <> · {t("dashboard.meta.commit")} <code>{commitSha.slice(0, 7)}</code></> : null} · <LocalTime iso={fetchedAt} template={t("dashboard.meta.fetched", { time: "{time}" })} />
      </p>
    </div>
  );
}
