"use client";

import { useActionState, useRef, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { nativeSelectClass } from "@/components/shared/field-styles";
import { Button, Input } from "@/components/shared/ui";
import { WriteResultView } from "@/components/write/write-result";
import { MAX_BREAKDOWN_ITEMS, MAX_TITLE } from "@/lib/pm/breakdown";
import type { BreakdownData } from "@/lib/write/breakdown";
import type { WriteResult } from "@/lib/write/result";

type Row = { key: number; type: "task" | "ops-task"; title: string; layer: string; assignee: string };
type Mode = "existing" | "new";

const LAYER_OPTIONS = [
  { value: "frontend", label: "FE" },
  { value: "bff", label: "BFF" },
  { value: "backend", label: "BE" },
  { value: "db", label: "DB" },
  { value: "infra", label: "Infra" },
];

function candidatesFor(data: BreakdownData, type: Row["type"], layer: string): string[] {
  return type === "ops-task" ? data.candidates.ops : (data.candidates.task[layer] ?? data.candidates.task[""] ?? []);
}

export function BreakdownForm({
  owner,
  repo,
  data,
  action,
}: {
  owner: string;
  repo: string;
  data: BreakdownData;
  action: (prev: WriteResult | null, form: FormData) => Promise<WriteResult>;
}) {
  const nextKey = useRef(0);
  const [requirements, setRequirements] = useState<string[]>([data.start.path]);
  const [epicMode, setEpicMode] = useState<Mode>("existing");
  const [epicPath, setEpicPath] = useState("");
  const [epicTitle, setEpicTitle] = useState("");
  const [storyMode, setStoryMode] = useState<Mode>("existing");
  const [storyPath, setStoryPath] = useState("");
  const [storyTitle, setStoryTitle] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [state, formAction, pending] = useActionState(action, null);

  const existingStory = storyMode === "existing" ? data.stories.find((s) => s.path === storyPath) : undefined;
  const lockedEpic = existingStory ? data.epics.find((e) => e.path === existingStory.epicPath) : undefined;
  const reqLabel = (p: string) => data.requirementChoices.find((r) => r.path === p) ?? { id: p, title: "", path: p };
  const addable = data.requirementChoices.filter((r) => !requirements.includes(r.path));

  const update = (key: number, patch: Partial<Row>) =>
    setRows((cur) =>
      cur.map((r) => {
        if (r.key !== key) return r;
        const next = { ...r, ...patch };
        if (next.type === "ops-task") next.layer = "";
        if (next.assignee && !candidatesFor(data, next.type, next.layer).includes(next.assignee)) next.assignee = "";
        return next;
      }),
    );
  const addRow = () =>
    setRows((cur) => [...cur, { key: nextKey.current++, type: "task", title: "", layer: "", assignee: "" }]);

  if (state?.ok) {
    return (
      <div className="flex flex-col gap-4">
        <WriteResultView result={state} />
      </div>
    );
  }

  return (
    <form action={formAction} aria-busy={pending} className="flex max-w-4xl flex-col gap-5">
      <input type="hidden" name="owner" value={owner} />
      <input type="hidden" name="repo" value={repo} />
      <input type="hidden" name="startId" value={data.start.id} />
      {requirements.map((p) => (
        <input key={p} type="hidden" name="requirements" value={p} />
      ))}

      <section aria-label="연결 요구사항" className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">연결 요구사항</span>
        {requirements.map((p) => (
          <span key={p} className="flex items-center gap-1 rounded-md border px-2 py-1 text-sm">
            {reqLabel(p).id}
            {p !== data.start.path ? (
              <button
                type="button"
                aria-label={`${reqLabel(p).id} 제거`}
                disabled={pending}
                onClick={() => setRequirements((cur) => cur.filter((x) => x !== p))}
              >
                <X className="size-3" aria-hidden />
              </button>
            ) : null}
          </span>
        ))}
        <select
          aria-label="요구사항 추가"
          className={nativeSelectClass}
          value=""
          disabled={pending || addable.length === 0}
          onChange={(e) => e.target.value && setRequirements((cur) => [...cur, e.target.value])}
        >
          <option value="">+ 요구사항 추가</option>
          {addable.map((r) => (
            <option key={r.path} value={r.path}>
              {r.id} {r.title}
            </option>
          ))}
        </select>
      </section>

      <fieldset className="flex flex-wrap items-center gap-3" disabled={pending}>
        <legend className="sr-only">Epic</legend>
        <span className="w-12 text-sm font-medium" aria-hidden>
          Epic
        </span>
        <input type="hidden" name="epicMode" value={existingStory ? "none" : epicMode} />
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="radio"
            name="epic-radio"
            aria-label="Epic 기존"
            checked={existingStory ? true : epicMode === "existing"}
            disabled={!!existingStory}
            onChange={() => setEpicMode("existing")}
          />
          기존
        </label>
        <select
          aria-label="Epic 선택"
          name="epicPath"
          className={nativeSelectClass}
          disabled={!!existingStory || epicMode !== "existing"}
          value={existingStory ? (lockedEpic?.path ?? "") : epicPath}
          onChange={(e) => setEpicPath(e.target.value)}
        >
          <option value="">선택 안 함</option>
          {data.epics.map((e) => (
            <option key={e.path} value={e.path}>
              {e.id} {e.title}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="radio"
            name="epic-radio"
            aria-label="Epic 새로"
            checked={!existingStory && epicMode === "new"}
            disabled={!!existingStory}
            onChange={() => setEpicMode("new")}
          />
          새로
        </label>
        <Input
          aria-label="Epic 제목"
          name="epicTitle"
          maxLength={MAX_TITLE}
          className="w-56"
          disabled={!!existingStory || epicMode !== "new"}
          value={epicTitle}
          onChange={(e) => setEpicTitle(e.target.value)}
        />
        {existingStory ? <span className="text-sm text-muted-foreground">Story의 Epic: {lockedEpic ? `${lockedEpic.id} ${lockedEpic.title}` : "없음"}</span> : null}
      </fieldset>

      <fieldset className="flex flex-wrap items-center gap-3" disabled={pending}>
        <legend className="sr-only">Story</legend>
        <span className="w-12 text-sm font-medium" aria-hidden>
          Story
        </span>
        <input type="hidden" name="storyMode" value={storyMode} />
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="radio"
            name="story-radio"
            aria-label="Story 기존"
            checked={storyMode === "existing"}
            onChange={() => setStoryMode("existing")}
          />
          기존
        </label>
        <select
          aria-label="Story 선택"
          name="storyPath"
          className={nativeSelectClass}
          disabled={storyMode !== "existing"}
          value={storyPath}
          onChange={(e) => setStoryPath(e.target.value)}
        >
          <option value="">선택 안 함</option>
          {data.stories.map((s) => (
            <option key={s.path} value={s.path}>
              {s.id} {s.title}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="radio"
            name="story-radio"
            aria-label="Story 새로"
            checked={storyMode === "new"}
            onChange={() => setStoryMode("new")}
          />
          새로
        </label>
        <Input
          aria-label="Story 제목"
          name="storyTitle"
          maxLength={MAX_TITLE}
          className="w-56"
          disabled={storyMode !== "new"}
          value={storyTitle}
          onChange={(e) => setStoryTitle(e.target.value)}
        />
      </fieldset>

      <section aria-label="작업" className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">작업</h2>
        {rows.map((row, i) => {
          const n = i + 1;
          const candidates = candidatesFor(data, row.type, row.layer);
          return (
            <div key={row.key} className="flex flex-wrap items-center gap-2">
              <select
                aria-label={`작업 ${n} 유형`}
                name="itemType"
                className={nativeSelectClass}
                disabled={pending}
                value={row.type}
                onChange={(e) => update(row.key, { type: e.target.value === "ops-task" ? "ops-task" : "task" })}
              >
                <option value="task">Task</option>
                <option value="ops-task">OPS</option>
              </select>
              <Input
                aria-label={`작업 ${n} 제목`}
                name="itemTitle"
                maxLength={MAX_TITLE}
                className="w-56"
                disabled={pending}
                value={row.title}
                onChange={(e) => update(row.key, { title: e.target.value })}
              />
              {row.type === "task" ? (
                <select
                  aria-label={`작업 ${n} 레이어`}
                  name="itemLayer"
                  className={nativeSelectClass}
                  disabled={pending}
                  value={row.layer}
                  onChange={(e) => update(row.key, { layer: e.target.value })}
                >
                  <option value="">선택 안 함</option>
                  {LAYER_OPTIONS.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              ) : (
                <>
                  <input type="hidden" name="itemLayer" value="" />
                  <span className="w-24 text-center text-sm text-muted-foreground" aria-hidden>
                    —
                  </span>
                </>
              )}
              <select
                aria-label={`작업 ${n} 담당자`}
                name="itemAssignee"
                className={nativeSelectClass}
                disabled={pending}
                value={row.assignee}
                onChange={(e) => update(row.key, { assignee: e.target.value })}
              >
                <option value="">담당자 없음</option>
                {candidates.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                aria-label={`작업 ${n} 삭제`}
                disabled={pending}
                onClick={() => setRows((cur) => cur.filter((r) => r.key !== row.key))}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          );
        })}
        <div>
          <Button type="button" variant="outline" disabled={rows.length >= MAX_BREAKDOWN_ITEMS || pending} onClick={addRow}>
            <Plus aria-hidden /> 작업 추가
          </Button>
        </div>
      </section>

      <WriteResultView result={state} />
      <div>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          만들기
        </Button>
      </div>
    </form>
  );
}
