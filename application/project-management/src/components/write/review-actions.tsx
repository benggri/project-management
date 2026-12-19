"use client";

import { useActionState, useId, useState } from "react";
import { useT } from "@/i18n/client";
import type { MessageKey } from "@/i18n/types";
import { HelpTip } from "@/components/help/help-tip";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Textarea,
} from "@/components/shared/ui";
import { DisabledReason } from "@/components/write/disabled-reason";
import { WriteResultView } from "@/components/write/write-result";
import type { Decision } from "@/lib/pm/permissions";
import type { WriteResult } from "@/lib/write/result";

function positiveKey(
  lifecycle: "supersede" | "retire" | "restore" | undefined,
  isEdit: boolean,
  kind: string,
): MessageKey {
  if (lifecycle) return `review.actions.approveLifecycle.${lifecycle}`;
  if (isEdit) return "review.actions.acceptChange";
  return kind === "REQ" ? "review.actions.accept" : "review.actions.approve";
}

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
  lifecycle,
}: Readonly<{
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
  // 수명 변경 요청(대체·폐기·되살리기)이면 변경 요청 닫기를 함께 보인다
  lifecycle?: "supersede" | "retire" | "restore";
}>) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeComment, setCloseComment] = useState("");
  const [comment, setComment] = useState("");
  const reasonId = useId();
  const [result, formAction, pending] = useActionState(async (prev: WriteResult | null, form: FormData) => {
    const r = await action(prev, form);
    if (r.ok) {
      setOpen(false);
      setComment("");
      setCloseOpen(false);
      setCloseComment("");
    }
    return r;
  }, null);

  const positive = kind === "REQ" ? "accept" : "approve";
  const negative = kind === "REQ" ? "reject" : "request-changes";
  const positiveLabel = t.t(positiveKey(lifecycle, isEdit, kind));
  const negativeLabel = t.t(isEdit ? "review.actions.rejectChange" : "review.actions.reject");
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
      <DisabledReason decision={decision}>
        <Button type="button">{positiveLabel}</Button>
        <Button type="button" variant="outline">
          {negativeLabel}
        </Button>
        {lifecycle ? (
          <Button type="button" variant="outline">
            {t.t("review.actions.closeRequest")}
          </Button>
        ) : null}
      </DisabledReason>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-6">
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
                <DialogTitle>
                  {t.t(isEdit ? "review.actions.rejectChangeTitle" : "review.actions.rejectTitle")}
                </DialogTitle>
                <DialogDescription>{t.t("review.actions.rejectHint")}</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${reasonId}-comment`} className="text-sm font-medium">
                  {t.t("review.actions.comment")}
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
                <DialogClose render={<Button type="button" variant="outline" />}>{t.t("forms.cancel")}</DialogClose>
                <Button type="submit" variant="destructive" disabled={pending || comment.trim() === ""} aria-busy={pending}>
                  {t.t("review.actions.rejectTitle")}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
        <HelpTip tip="review-decision" />
        {lifecycle ? (
          <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
            <DialogTrigger render={<Button type="button" variant="outline" disabled={pending} />}>
              {t.t("review.actions.closeRequest")}
            </DialogTrigger>
            <DialogContent>
              <form action={formAction} className="flex flex-col gap-4">
                {hidden}
                <input type="hidden" name="verdict" value="close" />
                <DialogHeader>
                  <DialogTitle>{t.t("review.actions.closeRequest")}</DialogTitle>
                  <DialogDescription>{t.t("review.actions.closeHint")}</DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${reasonId}-close`} className="text-sm font-medium">
                    {t.t("review.actions.comment")}
                  </label>
                  <Textarea
                    id={`${reasonId}-close`}
                    name="comment"
                    value={closeComment}
                    onChange={(e) => setCloseComment(e.target.value)}
                  />
                </div>
                <WriteResultView result={result} />
                <DialogFooter>
                  <DialogClose render={<Button type="button" variant="outline" />}>{t.t("forms.cancel")}</DialogClose>
                  <Button
                    type="submit"
                    variant="destructive"
                    disabled={pending || closeComment.trim() === ""}
                    aria-busy={pending}
                  >
                    {t.t("review.actions.close")}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        ) : null}
      </div>
      {open || closeOpen ? null : <WriteResultView result={result} />}
    </div>
  );
}
