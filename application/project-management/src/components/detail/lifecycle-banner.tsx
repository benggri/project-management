"use client";

import Link from "next/link";
import { HelpTip } from "@/components/help/help-tip";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/types";
import type { ReactNode } from "react";
import type { DocDetail } from "@/lib/pm/detail";
import { docHrefIn } from "@/lib/pm/detail";
import type { pendingLifecycle } from "@/lib/pm/lifecycle";

const LINK =
  "rounded underline outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 " +
  "focus-visible:ring-offset-background";
const ID = "font-mono text-[13px] font-medium tabular-nums";

export function LifecycleBanner({
  lifecycle,
  pending,
  repoPath,
  reviewHref,
}: {
  lifecycle: DocDetail["lifecycle"];
  pending: ReturnType<typeof pendingLifecycle>;
  repoPath: string;
  reviewHref: string | null;
}): ReactNode {
  const { t } = useT();
  const { retired, supersededBy, latest } = lifecycle;
  if (!retired && !pending) return null;
  const pendingText = pending
    ? t("detail.banner.pending", {
        verb: msg(`pm.lifecycle.verb.${pending.verb}`),
        state: msg(pending.direct ? "detail.banner.direct" : "detail.banner.inReview"),
        id: pending.changeRequestId,
      })
    : null;
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border bg-muted/40 p-4 text-sm">
      <div className="flex flex-col gap-1">
        {retired ? (
          supersededBy ? (
            <p>
              {t("detail.banner.supersededBy")}{" "}
              <Link href={docHrefIn(repoPath, supersededBy.path)} className={LINK}>
                <span className={ID}>{supersededBy.id ?? supersededBy.path}</span> {supersededBy.title}
              </Link>
            </p>
          ) : (
            <p>{t("detail.banner.retired")}</p>
          )
        ) : null}
        {retired && latest && latest.path !== supersededBy?.path ? (
          <p>
            {t("detail.banner.latest")}{" "}
            <Link href={docHrefIn(repoPath, latest.path)} className={`${LINK} ${ID}`}>
              {latest.id ?? latest.path}
            </Link>
          </p>
        ) : null}
        {pendingText ? (
          <p>
            {reviewHref ? (
              <Link href={reviewHref} className={LINK}>
                {pendingText}
              </Link>
            ) : (
              pendingText
            )}
          </p>
        ) : null}
      </div>
      <HelpTip tip="lifecycle-banner" />
    </div>
  );
}
