"use client";

import { useActionState, useState } from "react";
import { LocalTime } from "@/components/dashboard/local-time";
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

const VERDICT_LABEL: Record<ThreadEntry["verdict"], string | null> = {
  approve: "승인",
  "request-changes": "수정 요청",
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
}: {
  owner: string;
  repo: string;
  changeRequestId: string | null;
  entries: ThreadEntry[];
  decision: Decision;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}) {
  const [body, setBody] = useState("");
  const [result, formAction, pending] = useActionState(async (prev: WriteResult | null, form: FormData) => {
    const r = await action(prev, form);
    if (r.ok) setBody("");
    return r;
  }, null);
  return (
    <section aria-labelledby="thread-heading" className="flex flex-col gap-3">
      <h2 id="thread-heading" className="text-section font-semibold">
        의견
      </h2>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">아직 의견이 없습니다</p>
      ) : (
        <ul aria-label="의견 목록" className="flex flex-col gap-2">
          {entries.map((e, i) => (
            <li key={entryKey(entries, i)} className="rounded-md border p-3 text-sm">
              <div className="mb-1 flex items-center gap-2 text-muted-foreground">
                <span className="font-medium text-foreground">{e.author}</span>
                {VERDICT_LABEL[e.verdict] ? <span>{VERDICT_LABEL[e.verdict]}</span> : null}
                <LocalTime iso={e.at} />
              </div>
              <p className="whitespace-pre-wrap">{e.body}</p>
            </li>
          ))}
        </ul>
      )}
      {changeRequestId ? (
        decision.allowed ? (
          <form action={formAction} className="flex flex-col gap-2">
            <input type="hidden" name="owner" value={owner} />
            <input type="hidden" name="repo" value={repo} />
            <input type="hidden" name="changeRequestId" value={changeRequestId} />
            <label htmlFor="thread-body" className="text-sm font-medium">
              의견
            </label>
            <Textarea id="thread-body" name="body" value={body} onChange={(e) => setBody(e.target.value)} />
            <WriteResultView result={result} />
            <div>
              <Button type="submit" disabled={pending || body.trim() === ""} aria-busy={pending}>
                의견 남기기
              </Button>
            </div>
          </form>
        ) : (
          <DisabledReason decision={decision}>
            <Button type="button">의견 남기기</Button>
          </DisabledReason>
        )
      ) : null}
    </section>
  );
}
