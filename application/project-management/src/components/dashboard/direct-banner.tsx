"use client";

import { useT } from "@/i18n/client";
import { HelpTip } from "@/components/help/help-tip";
import { Alert, AlertDescription, AlertTitle } from "@/components/shared/ui";
import type { ChangeRequest } from "@/lib/vcs";

export function DirectBanner({ direct }: Readonly<{ direct: ChangeRequest[] }>) {
  const { t } = useT();
  if (direct.length === 0) return null;
  return (
    <Alert className="border-warning/50 bg-warning/10" role="status">
      <AlertTitle className="flex items-center gap-2">
        {t("dashboard.direct.title", { count: direct.length })}
        <HelpTip tip="direct-banner" />
      </AlertTitle>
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
