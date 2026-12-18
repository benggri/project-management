import { LocalTime } from "@/components/dashboard/local-time";

export function RepoMeta({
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
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-title font-semibold">{fullName}</h1>
      <p className="text-sm text-muted-foreground">
        {isPrivate ? "비공개" : "공개"} · {defaultBranch}
        {commitSha ? <> · 커밋 <code>{commitSha.slice(0, 7)}</code></> : null} · <LocalTime iso={fetchedAt} /> 조회
      </p>
    </div>
  );
}
