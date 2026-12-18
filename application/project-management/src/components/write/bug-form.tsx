"use client";

import { useActionState, useState } from "react";
import { MarkdownEditor } from "@/components/editor/markdown-editor";
import { Button, Input } from "@/components/shared/ui";
import { WriteResultView } from "@/components/write/write-result";
import type { BugFormData } from "@/lib/write/bugs";
import type { WriteResult } from "@/lib/write/result";

const LAYER_OPTIONS = [
  { value: "frontend", label: "FE" },
  { value: "bff", label: "BFF" },
  { value: "backend", label: "BE" },
  { value: "db", label: "DB" },
  { value: "infra", label: "Infra" },
];
const selectClass = "h-9 rounded-md border border-input bg-transparent px-2 text-sm disabled:opacity-50";

export function BugForm({
  owner,
  repo,
  data,
  action,
}: {
  owner: string;
  repo: string;
  data: BugFormData;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}) {
  const [result, formAction, pending] = useActionState(action, null);
  // 액션 완료 후 React가 비제어 필드를 초기화하므로, 실패 시 입력이 남도록 제어 값으로 둔다.
  const [title, setTitle] = useState("");
  const [body, setBody] = useState(data.defaultBody);
  const [story, setStory] = useState(data.defaultStory ?? "");
  const [layer, setLayer] = useState("");
  const [assignee, setAssignee] = useState("");
  const candidates = data.candidates[layer] ?? data.candidates[""] ?? [];
  return (
    <form action={formAction} className="flex max-w-3xl flex-col gap-4">
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="repo" value={repo} />
      {data.test ? <input type="hidden" name="test" value={data.test.path} /> : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="bug-title" className="text-sm font-medium">
          제목
        </label>
        <Input id="bug-title" name="title" required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="bug-story" className="text-sm font-medium">
          Story
        </label>
        <select id="bug-story" name="story" required className={selectClass} value={story} onChange={(e) => setStory(e.target.value)}>
          <option value="">Story 선택</option>
          {data.stories.map((s) => (
            <option key={s.path} value={s.path}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="bug-layer" className="text-sm font-medium">
            레이어
          </label>
          <select
            id="bug-layer"
            name="layer"
            className={selectClass}
            value={layer}
            onChange={(e) => {
              setLayer(e.target.value);
              if (assignee && !(data.candidates[e.target.value] ?? data.candidates[""] ?? []).includes(assignee)) setAssignee("");
            }}
          >
            <option value="">레이어 없음</option>
            {LAYER_OPTIONS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="bug-assignee" className="text-sm font-medium">
            담당자
          </label>
          <select id="bug-assignee" name="assignee" className={selectClass} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">담당자 없음</option>
            {candidates.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>
      <MarkdownEditor name="body" value={body} onChange={setBody} initialValue={data.defaultBody} label="본문" />
      <WriteResultView result={result} />
      <div>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          만들기
        </Button>
      </div>
    </form>
  );
}
