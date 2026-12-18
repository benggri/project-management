import Link from "next/link";
import { MsgText } from "@/i18n/msg-text";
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
  const { retired, supersededBy, latest } = lifecycle;
  if (!retired && !pending) return null;
  const pendingText = pending
    ? (
        <>
          <MsgText msg={msg(`pm.lifecycle.verb.${pending.verb}`)} /> {pending.direct ? "반영 대기" : "검토 중"} (PR #
          {pending.changeRequestId})
        </>
      )
    : null;
  return (
    <div className="flex flex-col gap-1 rounded-xl border bg-muted/40 p-4 text-sm">
      {retired ? (
        supersededBy ? (
          <p>
            대체됨 →{" "}
            <Link href={docHrefIn(repoPath, supersededBy.path)} className={LINK}>
              <span className={ID}>{supersededBy.id ?? supersededBy.path}</span> {supersededBy.title}
            </Link>
          </p>
        ) : (
          <p>폐기됨</p>
        )
      ) : null}
      {retired && latest && latest.path !== supersededBy?.path ? (
        <p>
          최신:{" "}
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
  );
}
