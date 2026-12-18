"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { MarkdownEditor } from "@/components/editor/markdown-editor";
import { Button, Input } from "@/components/shared/ui";
import { WriteResultView } from "@/components/write/write-result";
import type { WriteResult } from "@/lib/write/result";

export function DocEditForm({
  owner,
  repo,
  path,
  baseBlobSha,
  changeRequestId,
  initialTitle,
  initialBody,
  openLabel = "수정",
  action,
}: {
  owner: string;
  repo: string;
  path: string;
  baseBlobSha: string;
  changeRequestId?: string;
  initialTitle: string;
  initialBody: string;
  openLabel?: string;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}) {
  const router = useRouter();
  const [result, formAction, pending] = useActionState(action, null);
  const [open, setOpen] = useState(false);
  // 액션 후 React가 비제어 필드를 초기화하므로, 충돌해도 입력이 남도록 제어 값으로 둔다.
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setOpen(true)}>
        {openLabel}
      </Button>
    );
  }
  return (
    <form action={formAction} className="flex flex-col gap-4 rounded-md border p-4">
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="repo" value={repo} />
      <input type="hidden" name="path" value={path} />
      <input type="hidden" name="baseBlobSha" value={baseBlobSha} />
      {changeRequestId ? <input type="hidden" name="changeRequestId" value={changeRequestId} /> : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="edit-title" className="text-sm font-medium">
          제목
        </label>
        <Input id="edit-title" name="title" required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <MarkdownEditor name="body" value={body} onChange={setBody} initialValue={initialBody} label="본문" />
      <WriteResultView result={result} onReload={() => router.refresh()} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          저장
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
          취소
        </Button>
      </div>
    </form>
  );
}
