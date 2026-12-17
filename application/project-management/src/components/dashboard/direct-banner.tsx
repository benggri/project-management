import { Alert, AlertDescription, AlertTitle } from "@/components/shared/ui";
import type { ChangeRequest } from "@/lib/vcs";

export function DirectBanner({ direct }: { direct: ChangeRequest[] }) {
  if (direct.length === 0) return null;
  return (
    <Alert className="border-warning/50 bg-warning/10" role="status">
      <AlertTitle>브랜치 보호로 PR 경유 중 — 병합 대기 {direct.length}건</AlertTitle>
      <AlertDescription>
        <ul className="mt-1 flex flex-col gap-1">
          {direct.map((c) => (
            <li key={c.id}>
              <a href={c.url} target="_blank" rel="noreferrer" className="underline">
                #{c.id} {c.title} ↗
              </a>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
