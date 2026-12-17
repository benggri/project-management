"use client";

import { useActionState } from "react";
import { Alert, AlertDescription, AlertTitle, Button } from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { WriteResultView } from "@/components/write/write-result";
import type { Decision } from "@/lib/pm/permissions";
import type { WriteResult } from "@/lib/write/result";

export interface PendingLink {
  id: string;
  url: string;
}

export function SkeletonOffer({
  owner,
  repo,
  init,
  offer,
  decision,
  action,
  variant,
}: {
  owner: string;
  repo: string;
  init: PendingLink[];
  offer: boolean;
  decision: Decision;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
  variant: "empty" | "alert";
}) {
  const [result, formAction, pending] = useActionState(action, null);
  let body: React.ReactNode = null;
  if (init.length > 0) {
    body = (
      <ul className="flex flex-col gap-1">
        {init.map((c) => (
          <li key={c.id}>
            <a href={c.url} target="_blank" rel="noreferrer" className="underline">
              골격 초기화 PR #{c.id} 대기 중 ↗
            </a>
          </li>
        ))}
      </ul>
    );
  } else if (offer) {
    body = (
      <form action={formAction} className="flex flex-col items-center gap-2">
        <input type="hidden" name="owner" value={owner} />
        <input type="hidden" name="repo" value={repo} />
        <DisabledReason decision={decision}>
          <Button type="submit" disabled={pending} aria-busy={pending}>
            골격 초기화 PR 만들기
          </Button>
        </DisabledReason>
        <WriteResultView result={result} />
      </form>
    );
  }
  if (!body) return null;
  if (variant === "empty") return body;
  return (
    <Alert className="border-warning/50 bg-warning/10" role="region" aria-label="골격 초기화">
      <AlertTitle>docs/ 골격이 일부 없습니다</AlertTitle>
      <AlertDescription className="mt-2">{body}</AlertDescription>
    </Alert>
  );
}
