"use client";

import Link from "next/link";
import { useT } from "@/i18n/client";
import { HelpTip } from "@/components/help/help-tip";
import { Button } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import type { Decision } from "@/lib/pm/permissions";

export function UnsplitReqs({
  items,
  repoPath,
  split,
}: Readonly<{
  items: { id: string; title: string }[];
  repoPath: string;
  split: Decision;
}>) {
  const { t } = useT();
  if (items.length === 0) return null;
  return (
    <section id="unsplit" aria-labelledby="unsplit-heading" className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h2 id="unsplit-heading" className="text-section font-semibold">
          {t("dashboard.unsplit.heading", { req: t("entity.requirement") })}
        </h2>
        <HelpTip tip="unsplit" />
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
            <span>
              <span className="font-mono text-[13px] font-medium tabular-nums">{r.id}</span> {r.title}
            </span>
            <DisabledReason decision={split}>
              {split.allowed ? (
                <Link href={`/repos/${repoPath}/requirements/${encodeURIComponent(r.id)}/split`} className="underline">
                  {t("dashboard.unsplit.split")}
                </Link>
              ) : (
                <Button type="button" variant="outline">
                  {t("dashboard.unsplit.split")}
                </Button>
              )}
            </DisabledReason>
          </li>
        ))}
      </ul>
    </section>
  );
}
