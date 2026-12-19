"use client";

import { useActionState, useState } from "react";
import { useT } from "@/i18n/client";
import type { MessageKey } from "@/i18n/types";
import { LocalTime } from "@/components/dashboard/local-time";
import { HelpTip } from "@/components/help/help-tip";
import { Button, Textarea } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { WriteResultView } from "@/components/write/write-result";
import type { Decision } from "@/lib/pm/permissions";
import type { WriteResult } from "@/lib/write/result";

export interface ThreadEntry {
  author: string;
  body: string;
  at: string;
  verdict: "approve" | "request-changes" | "comment";
}

const VERDICT_LABEL: Record<ThreadEntry["verdict"], MessageKey | null> = {
  approve: "review.thread.approve",
  "request-changes": "review.thread.requestChanges",
  comment: null,
};

// 같은 의견이 중복돼도 안정적인 키가 되도록 내용 + 같은 내용의 몇 번째인지로 만든다.
function entryKey(entries: ThreadEntry[], index: number): string {
  const e = entries[index];
  const base = `${e.at}|${e.author}|${e.verdict}|${e.body}`;
  const nth = entries.slice(0, index).filter((o) => `${o.at}|${o.author}|${o.verdict}|${o.body}` === base).length;
  return `${base}#${nth}`;
}

export function ReviewThread({
  owner,
  repo,
  changeRequestId,
  entries,
  decision,
  action,
}: Readonly<{
  owner: string;
  repo: string;
  changeRequestId: string | null;
  entries: ThreadEntry[];
  decision: Decision;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}>) {
  const { t } = useT();
  const [body, setBody] = useState("");
  const [result, formAction, pending] = useActionState(async (prev: WriteResult | null, form: FormData) => {
    const r = await action(prev, form);
    if (r.ok) setBody("");
    return r;
  }, null);
  return (
    <section aria-labelledby="thread-heading" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 id="thread-heading" className="text-section font-semibold">
          {t("review.thread.heading")}
        </h2>
        <HelpTip tip="review-thread" />
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("review.thread.empty")}</p>
      ) : (
        <ul aria-label={t("review.thread.list")} className="flex flex-col gap-2">
          {entries.map((e, i) => (
            <li key={entryKey(entries, i)} className="rounded-md border p-3 text-sm">
              <div className="mb-1 flex items-center gap-2 text-muted-foreground">
                <span className="font-medium text-foreground">{e.author}</span>
                {VERDICT_LABEL[e.verdict] ? <span>{t(VERDICT_LABEL[e.verdict] as MessageKey)}</span> : null}
                <LocalTime iso={e.at} />
              </div>
              <p className="whitespace-pre-wrap">{e.body}</p>
            </li>
          ))}
        </ul>
      )}
      {changeRequestId && decision.allowed ? (
          <form action={formAction} className="flex flex-col gap-2">
            <input type="hidden" name="owner" value={owner} />
            <input type="hidden" name="repo" value={repo} />
            <input type="hidden" name="changeRequestId" value={changeRequestId} />
            <label htmlFor="thread-body" className="text-sm font-medium">
              {t("review.thread.heading")}
            </label>
            <Textarea id="thread-body" name="body" value={body} onChange={(e) => setBody(e.target.value)} />
            <WriteResultView result={result} />
            <div>
              <Button type="submit" disabled={pending || body.trim() === ""} aria-busy={pending}>
                {t("review.thread.submit")}
              </Button>
            </div>
          </form>
        ) : null}
      {changeRequestId && !decision.allowed ? (
        <DisabledReason decision={decision}>
          <Button type="button">{t("review.thread.submit")}</Button>
        </DisabledReason>
      ) : null}
    </section>
  );
}
