"use client";

import { useActionState, useState } from "react";
import { HelpTip } from "@/components/help/help-tip";
import { useT } from "@/i18n/client";
import { MarkdownEditor } from "@/components/editor/markdown-editor";
import { Button, Checkbox, Input } from "@/components/shared/ui";
import { WriteResultView } from "@/components/write/write-result";
import type { WriteResult } from "@/lib/write/result";

export function RequestForm({
  owner,
  repo,
  canProxy,
  action,
}: {
  owner: string;
  repo: string;
  canProxy: boolean;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  const [proxy, setProxy] = useState(false);
  // 액션 완료 후 React가 비제어 필드를 초기화하므로, 실패 시 입력이 남도록 제어 값으로 둔다.
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [requestedBy, setRequestedBy] = useState("");
  return (
    <form action={formAction} className="flex max-w-3xl flex-col gap-4">
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="repo" value={repo} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="request-title" className="text-sm font-medium">
          {t("forms.title")}
        </label>
        <Input id="request-title" name="title" required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <MarkdownEditor name="body" value={body} onChange={setBody} label={t("forms.body")} />
      {canProxy ? (
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={proxy} onCheckedChange={(v) => setProxy(v === true)} name="proxy" />
            {t("forms.request.proxy")}
          </label>
          {proxy ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="request-requester" className="text-sm font-medium">
                {t("forms.request.requester")}
              </label>
              <Input id="request-requester" name="requestedBy" required value={requestedBy} onChange={(e) => setRequestedBy(e.target.value)} />
            </div>
          ) : null}
        </div>
      ) : null}
      <WriteResultView result={result} />
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {t("forms.request.submit")}
        </Button>
        <HelpTip tip="form-request" />
      </div>
    </form>
  );
}
