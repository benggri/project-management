"use client";

import { useActionState, useState } from "react";
import { useT } from "@/i18n/client";
import { LocalTime } from "@/components/dashboard/local-time";
import { MarkdownView } from "@/components/editor/markdown-view";
import { Button, Textarea } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { WriteResultView } from "@/components/write/write-result";
import type { Decision } from "@/lib/pm/permissions";
import type { WriteResult } from "@/lib/write/result";

export interface ConversationEntry {
  author: string;
  body: string;
  at: string;
}

// 같은 댓글이 중복돼도 안정적인 키가 되도록 내용 + 같은 내용의 몇 번째인지로 만든다.
function entryKey(entries: ConversationEntry[], index: number): string {
  const base = (e: ConversationEntry) => `${e.at}|${e.author}|${e.body}`;
  const nth = entries.slice(0, index).filter((o) => base(o) === base(entries[index])).length;
  return `${base(entries[index])}#${nth}`;
}

export function ConversationThread({
  owner,
  repo,
  path,
  entries,
  loadFailed,
  decision,
  action,
}: Readonly<{
  owner: string;
  repo: string;
  path: string;
  entries: ConversationEntry[];
  loadFailed: boolean;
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
    <section aria-labelledby="conversation-heading" className="flex flex-col gap-3">
      <h2 id="conversation-heading" className="text-section font-semibold">
        {t("detail.conversation.heading")}
      </h2>
      {loadFailed ? <p className="text-sm text-destructive">{t("detail.conversation.loadFailed")}</p> : null}
      {entries.length === 0 && !loadFailed ? (
        <p className="text-sm text-muted-foreground">{t("detail.conversation.empty")}</p>
      ) : null}
      {entries.length > 0 ? (
        <ul aria-label={t("detail.conversation.list")} className="flex flex-col gap-2">
          {entries.map((e, i) => (
            <li key={entryKey(entries, i)} className="rounded-md border p-3 text-sm">
              <div className="mb-1 flex items-center gap-2 text-muted-foreground">
                <span className="font-medium text-foreground">{e.author}</span>
                <LocalTime iso={e.at} />
              </div>
              <MarkdownView source={e.body} demoteHeadings />
            </li>
          ))}
        </ul>
      ) : null}
      {decision.allowed ? (
        <form action={formAction} className="flex flex-col gap-2">
          <input type="hidden" name="owner" value={owner} />
          <input type="hidden" name="repo" value={repo} />
          <input type="hidden" name="path" value={path} />
          <label htmlFor="conversation-body" className="text-sm font-medium">
            {t("detail.conversation.comment")}
          </label>
          <Textarea id="conversation-body" name="body" value={body} onChange={(e) => setBody(e.target.value)} />
          <WriteResultView result={result} />
          <div>
            <Button type="submit" disabled={pending} aria-busy={pending}>
              {t("detail.conversation.submit")}
            </Button>
          </div>
        </form>
      ) : (
        <DisabledReason decision={decision}>
          <Button type="button">{t("detail.conversation.submit")}</Button>
        </DisabledReason>
      )}
    </section>
  );
}
