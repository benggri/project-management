import Link from "next/link";
import { Button } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import type { Decision } from "@/lib/pm/permissions";

export function UnsplitReqs({
  items,
  repoPath,
  split,
}: {
  items: { id: string; title: string }[];
  repoPath: string;
  split: Decision;
}) {
  if (items.length === 0) return null;
  return (
    <section id="unsplit" aria-labelledby="unsplit-heading" className="flex flex-col gap-2">
      <h2 id="unsplit-heading" className="text-section font-semibold">
        분리 대기 REQ
      </h2>
      <ul className="flex flex-col gap-2">
        {items.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
            <span>
              <span className="font-mono text-[13px] font-medium tabular-nums">{r.id}</span> {r.title}
            </span>
            <DisabledReason decision={split}>
              {split.allowed ? (
                <Link href={`/repos/${repoPath}/requirements/${encodeURIComponent(r.id)}/split`} className="underline">
                  FR/NFR 분리
                </Link>
              ) : (
                <Button type="button" variant="outline">
                  FR/NFR 분리
                </Button>
              )}
            </DisabledReason>
          </li>
        ))}
      </ul>
    </section>
  );
}
