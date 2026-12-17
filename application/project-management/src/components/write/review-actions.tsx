"use client";

import { useActionState, useId, useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Textarea,
} from "@/components/shared/ui";
import { WriteResultView } from "@/components/write/write-result";
import type { Decision } from "@/lib/pm/permissions";
import type { WriteResult } from "@/lib/write/result";

type Action = (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;

export function ReviewActions({
  owner,
  repo,
  changeRequestId,
  expectedHeadSha,
  kind,
  isEdit,
  decision,
  action,
  done = false,
}: {
  owner: string;
  repo: string;
  changeRequestId: string;
  expectedHeadSha: string;
  kind: "REQ" | "FR" | "NFR";
  isEdit: boolean;
  decision: Decision;
  action: Action;
  // 결정 후 병합·닫힘 상태: 버튼 없이 결과 메시지만 남긴다
  done?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const reasonId = useId();
  const [result, formAction, pending] = useActionState(async (prev: WriteResult | null, form: FormData) => {
    const r = await action(prev, form);
    if (r.ok) {
      setOpen(false);
      setComment("");
    }
    return r;
  }, null);

  const positive = kind === "REQ" ? "accept" : "approve";
  const negative = kind === "REQ" ? "reject" : "request-changes";
  const positiveLabel = isEdit ? "변경 수락" : kind === "REQ" ? "수락" : "승인";
  const negativeLabel = isEdit ? "변경 반려…" : "반려…";
  const hidden = (
    <>
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="repo" value={repo} />
      <input type="hidden" name="changeRequestId" value={changeRequestId} />
      <input type="hidden" name="expectedHeadSha" value={expectedHeadSha} />
    </>
  );

  if (done) return <WriteResultView result={result} />;

  if (!decision.allowed) {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex gap-2">
          <Button type="button" disabled aria-describedby={reasonId}>
            {positiveLabel}
          </Button>
          <Button type="button" variant="outline" disabled aria-describedby={reasonId}>
            {negativeLabel}
          </Button>
        </div>
        <p id={reasonId} className="text-sm text-muted-foreground">
          {decision.reason}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <form action={formAction}>
          {hidden}
          <input type="hidden" name="verdict" value={positive} />
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {positiveLabel}
          </Button>
        </form>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button type="button" variant="outline" disabled={pending} />}>{negativeLabel}</DialogTrigger>
          <DialogContent>
            <form action={formAction} className="flex flex-col gap-4">
              {hidden}
              <input type="hidden" name="verdict" value={negative} />
              <DialogHeader>
                <DialogTitle>{isEdit ? "변경 반려" : "반려"}</DialogTitle>
                <DialogDescription>반려 사유를 의견으로 남겨야 합니다.</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${reasonId}-comment`} className="text-sm font-medium">
                  의견
                </label>
                <Textarea
                  id={`${reasonId}-comment`}
                  name="comment"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                />
              </div>
              <WriteResultView result={result} />
              <DialogFooter>
                <Button type="submit" disabled={pending || comment.trim() === ""} aria-busy={pending}>
                  반려
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {open ? null : <WriteResultView result={result} />}
    </div>
  );
}
