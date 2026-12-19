"use client";

import { useActionState, useState } from "react";
import { HelpTip } from "@/components/help/help-tip";
import { useT } from "@/i18n/client";
import { MarkdownEditor } from "@/components/editor/markdown-editor";
import { Button, Checkbox, Input } from "@/components/shared/ui";
import { WriteResultView } from "@/components/write/write-result";
import type { ReleaseFormData } from "@/lib/write/releases";
import type { WriteResult } from "@/lib/write/result";

export function ReleaseForm({
  owner,
  repo,
  data,
  action,
}: {
  owner: string;
  repo: string;
  data: ReleaseFormData;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(action, null);
  // 액션 완료 후 React가 비제어 필드를 초기화하므로, 실패 시 입력이 남도록 제어 값으로 둔다.
  const [date, setDate] = useState(data.today);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tag, setTag] = useState("");
  const [targetRepo, setTargetRepo] = useState("");
  const [requirements, setRequirements] = useState<string[]>([]);
  const [tasks, setTasks] = useState<string[]>([]);
  // 사용자가 직접 해제한 작업은 요구사항을 다시 골라도 자동으로 체크하지 않는다.
  const [dismissed, setDismissed] = useState<string[]>([]);

  const toggleRequirement = (path: string, on: boolean) => {
    setRequirements((cur) => (on ? [...cur, path] : cur.filter((p) => p !== path)));
    if (!on) return;
    const linked = data.tasks.filter((t) => t.requirements.includes(path) && !dismissed.includes(t.path)).map((t) => t.path);
    setTasks((cur) => [...cur, ...linked.filter((p) => !cur.includes(p))]);
  };
  const toggleTask = (path: string, on: boolean) => {
    setTasks((cur) => (on ? [...cur, path] : cur.filter((p) => p !== path)));
    setDismissed((cur) => (on ? cur.filter((p) => p !== path) : [...cur, path]));
  };

  return (
    <form action={formAction} className="flex max-w-3xl flex-col gap-4">
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="repo" value={repo} />
      {requirements.map((p) => (
        <input key={p} type="hidden" name="requirements" value={p} />
      ))}
      {tasks.map((p) => (
        <input key={p} type="hidden" name="tasks" value={p} />
      ))}
      <div className="flex flex-wrap gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="release-date" className="text-sm font-medium">
            {t("forms.release.date")}
          </label>
          <Input id="release-date" name="date" required placeholder="YYYY-MM-DD" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="release-tag" className="text-sm font-medium">
            {t("forms.release.tag")}
          </label>
          <Input id="release-tag" name="tag" required value={tag} onChange={(e) => setTag(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="release-repo" className="text-sm font-medium">
            {t("forms.release.repo")}
          </label>
          <Input
            id="release-repo"
            name="targetRepo"
            placeholder={t("forms.release.repoPlaceholder")}
            value={targetRepo}
            onChange={(e) => setTargetRepo(e.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="release-title" className="text-sm font-medium">
          {t("forms.title")}
        </label>
        <Input id="release-title" name="title" required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">{t("forms.includedRequirements")}</legend>
        {data.requirements.map((r) => (
          <label key={r.path} className="flex items-center gap-2 text-sm">
            <Checkbox checked={requirements.includes(r.path)} onCheckedChange={(v) => toggleRequirement(r.path, v === true)} />
            {r.id} {r.title}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">{t("forms.release.tasks")}</legend>
        {data.tasks.map((t) => (
          <label key={t.path} className="flex items-center gap-2 text-sm">
            <Checkbox checked={tasks.includes(t.path)} onCheckedChange={(v) => toggleTask(t.path, v === true)} />
            {t.id} {t.title}
          </label>
        ))}
      </fieldset>
      <MarkdownEditor name="body" value={body} onChange={setBody} label={t("forms.body")} />
      <WriteResultView result={result} />
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {t("forms.create")}
        </Button>
        <HelpTip tip="form-release" />
      </div>
    </form>
  );
}
