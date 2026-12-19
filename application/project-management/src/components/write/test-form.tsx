"use client";

import { useActionState, useState } from "react";
import { HelpTip } from "@/components/help/help-tip";
import { useT } from "@/i18n/client";
import { MarkdownEditor } from "@/components/editor/markdown-editor";
import { Button, Checkbox, Input } from "@/components/shared/ui";
import { WriteResultView } from "@/components/write/write-result";
import type { WriteResult } from "@/lib/write/result";
import type { TestFormData } from "@/lib/write/tests";

export function TestForm({
  owner,
  repo,
  data,
  action,
}: {
  owner: string;
  repo: string;
  data: TestFormData;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  // 액션 완료 후 React가 비제어 필드를 초기화하므로, 실패 시 입력이 남도록 제어 값으로 둔다.
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [selected, setSelected] = useState<string[]>(data.start ? [data.start.path] : []);
  return (
    <form action={formAction} className="flex max-w-3xl flex-col gap-4">
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="repo" value={repo} />
      {selected.map((p) => (
        <input key={p} type="hidden" name="requirements" value={p} />
      ))}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="test-title" className="text-sm font-medium">
          {t("forms.title")}
        </label>
        <Input id="test-title" name="title" required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">{t("forms.linkedRequirements")}</legend>
        {data.requirements.map((r) => (
          <label key={r.path} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={selected.includes(r.path)}
              onCheckedChange={(v) => setSelected((cur) => (v === true ? [...cur, r.path] : cur.filter((p) => p !== r.path)))}
            />
            {r.id} {r.title}
          </label>
        ))}
      </fieldset>
      <MarkdownEditor name="body" value={body} onChange={setBody} label={t("forms.body")} />
      <WriteResultView result={result} />
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {t("forms.create")}
        </Button>
        <HelpTip tip="form-test" />
      </div>
    </form>
  );
}
