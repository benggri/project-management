import Link from "next/link";
import { MsgText } from "@/i18n/msg-text";
import { getT } from "@/i18n/server";
import type { Msg } from "@/i18n/types";
import { TriangleAlert, CircleCheck, ChevronDown } from "lucide-react";
import { HelpTip } from "@/components/help/help-tip";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/shared/ui";
import { docHrefIn } from "@/lib/pm/detail";
import { warningsDefaultOpen } from "@/lib/pm/view";

export async function WarningsPanel({
  warnings,
  truncated,
  repoPath,
  knownPaths,
}: Readonly<{
  warnings: { path: string; message: Msg }[];
  truncated: boolean;
  repoPath: string;
  knownPaths: ReadonlySet<string>;
}>) {
  const { t } = await getT();
  const count = warnings.length;
  return (
    <section id="warnings" aria-labelledby="warnings-heading" className="flex scroll-mt-36 md:scroll-mt-24 flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 id="warnings-heading" className="text-section font-semibold">
          {t("dashboard.sections.warnings")}
        </h2>
        <HelpTip tip="warnings" />
      </div>
      {truncated ? (
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertDescription>{t("dashboard.warnings.truncated")}</AlertDescription>
        </Alert>
      ) : null}
      {count === 0 && !truncated ? (
        <p>
          <StatusBadge tone="success" icon={CircleCheck}>
            {t("dashboard.warnings.none")}
          </StatusBadge>
        </p>
      ) : null}
      {count > 0 ? (
        <Collapsible defaultOpen={warningsDefaultOpen(count)}>
          <CollapsibleTrigger className="flex items-center gap-1 rounded text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
            {t("dashboard.warnings.count", { count })}
            <ChevronDown className="size-4" aria-hidden />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="mt-2 flex flex-col gap-2 text-sm">
              {warnings.map((w, i) => (
                <li
                  key={`${i}:${w.path}:${JSON.stringify(w.message)}`}
                  className="flex flex-col gap-0.5 rounded-md border p-2"
                >
                  {knownPaths.has(w.path) ? (
                    <Link href={docHrefIn(repoPath, w.path)} className="break-all font-mono text-xs underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                      <code className="break-all">{w.path}</code>
                    </Link>
                  ) : (
                    <code className="break-all text-xs">{w.path}</code>
                  )}
                  <span className="break-words text-xs text-muted-foreground">
                    <MsgText msg={w.message} />
                  </span>
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </section>
  );
}
