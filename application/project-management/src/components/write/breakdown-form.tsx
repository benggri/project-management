"use client";

import { useActionState, useRef, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { HelpTip } from "@/components/help/help-tip";
import { useT } from "@/i18n/client";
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
  const { t } = useT();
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

      <section aria-label={t("forms.linkedRequirements")} className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{t("forms.linkedRequirements")}</span>
        {requirements.map((p) => (
          <span key={p} className="flex items-center gap-1 rounded-md border px-2 py-1 text-sm">
            {reqLabel(p).id}
            {p !== data.start.path ? (
              <button
                type="button"
                aria-label={t("forms.breakdown.removeReq", { id: reqLabel(p).id })}
                disabled={pending}
                onClick={() => setRequirements((cur) => cur.filter((x) => x !== p))}
              >
                <X className="size-3" aria-hidden />
              </button>
            ) : null}
          </span>
        ))}
        <select
          aria-label={t("forms.breakdown.addReq")}
          className={nativeSelectClass}
          value=""
          disabled={pending || addable.length === 0}
          onChange={(e) => e.target.value && setRequirements((cur) => [...cur, e.target.value])}
        >
          <option value="">{t("forms.breakdown.addReqOption")}</option>
          {addable.map((r) => (
            <option key={r.path} value={r.path}>
              {r.id} {r.title}
            </option>
          ))}
        </select>
      </section>

      <fieldset className="flex flex-wrap items-center gap-3" disabled={pending}>
        <legend className="sr-only">{t("entity.epic")}</legend>
        <span className="w-12 text-sm font-medium" aria-hidden>
          {t("entity.epic")}
        </span>
        <input type="hidden" name="epicMode" value={existingStory ? "none" : epicMode} />
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="radio"
            name="epic-radio"
            aria-label={t("forms.breakdown.epicExisting")}
            checked={existingStory ? true : epicMode === "existing"}
            disabled={!!existingStory}
            onChange={() => setEpicMode("existing")}
          />
          {t("forms.existing")}
        </label>
        <select
          aria-label={t("forms.breakdown.epicPick")}
          name="epicPath"
          className={nativeSelectClass}
          disabled={!!existingStory || epicMode !== "existing"}
          value={existingStory ? (lockedEpic?.path ?? "") : epicPath}
          onChange={(e) => setEpicPath(e.target.value)}
        >
          <option value="">{t("forms.notChosen")}</option>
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
            aria-label={t("forms.breakdown.epicNew")}
            checked={!existingStory && epicMode === "new"}
            disabled={!!existingStory}
            onChange={() => setEpicMode("new")}
          />
          {t("forms.fresh")}
        </label>
        <Input
          aria-label={t("forms.breakdown.epicTitle")}
          name="epicTitle"
          maxLength={MAX_TITLE}
          className="w-56"
          disabled={!!existingStory || epicMode !== "new"}
          value={epicTitle}
          onChange={(e) => setEpicTitle(e.target.value)}
        />
        {existingStory ? <span className="text-sm text-muted-foreground">
            {t("forms.breakdown.storyEpic", { epic: lockedEpic ? `${lockedEpic.id} ${lockedEpic.title}` : t("forms.breakdown.noEpic") })}
          </span> : null}
      </fieldset>

      <fieldset className="flex flex-wrap items-center gap-3" disabled={pending}>
        <legend className="sr-only">{t("entity.story")}</legend>
        <span className="w-12 text-sm font-medium" aria-hidden>
          {t("entity.story")}
        </span>
        <input type="hidden" name="storyMode" value={storyMode} />
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="radio"
            name="story-radio"
            aria-label={t("forms.breakdown.storyExisting")}
            checked={storyMode === "existing"}
            onChange={() => setStoryMode("existing")}
          />
          {t("forms.existing")}
        </label>
        <select
          aria-label={t("forms.breakdown.storyPick")}
          name="storyPath"
          className={nativeSelectClass}
          disabled={storyMode !== "existing"}
          value={storyPath}
          onChange={(e) => setStoryPath(e.target.value)}
        >
          <option value="">{t("forms.notChosen")}</option>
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
            aria-label={t("forms.breakdown.storyNew")}
            checked={storyMode === "new"}
            onChange={() => setStoryMode("new")}
          />
          {t("forms.fresh")}
        </label>
        <Input
          aria-label={t("forms.breakdown.storyTitle")}
          name="storyTitle"
          maxLength={MAX_TITLE}
          className="w-56"
          disabled={storyMode !== "new"}
          value={storyTitle}
          onChange={(e) => setStoryTitle(e.target.value)}
        />
      </fieldset>

      <section aria-label={t("forms.breakdown.tasks")} className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">{t("forms.breakdown.tasks")}</h2>
        {rows.map((row, i) => {
          const n = i + 1;
          const candidates = candidatesFor(data, row.type, row.layer);
          return (
            <div key={row.key} className="flex flex-wrap items-center gap-2">
              <select
                aria-label={t("forms.breakdown.rowType", { n: String(n) })}
                name="itemType"
                className={nativeSelectClass}
                disabled={pending}
                value={row.type}
                onChange={(e) => update(row.key, { type: e.target.value === "ops-task" ? "ops-task" : "task" })}
              >
                <option value="task">{t("entity.task")}</option>
                <option value="ops-task">{t("entity.ops-task")}</option>
              </select>
              <Input
                aria-label={t("forms.breakdown.rowTitle", { n: String(n) })}
                name="itemTitle"
                maxLength={MAX_TITLE}
                className="w-56"
                disabled={pending}
                value={row.title}
                onChange={(e) => update(row.key, { title: e.target.value })}
              />
              {row.type === "task" ? (
                <select
                  aria-label={t("forms.breakdown.rowLayer", { n: String(n) })}
                  name="itemLayer"
                  className={nativeSelectClass}
                  disabled={pending}
                  value={row.layer}
                  onChange={(e) => update(row.key, { layer: e.target.value })}
                >
                  <option value="">{t("forms.notChosen")}</option>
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
                aria-label={t("forms.breakdown.rowAssignee", { n: String(n) })}
                name="itemAssignee"
                className={nativeSelectClass}
                disabled={pending}
                value={row.assignee}
                onChange={(e) => update(row.key, { assignee: e.target.value })}
              >
                <option value="">{t("forms.noAssignee")}</option>
                {candidates.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                aria-label={t("forms.breakdown.rowDelete", { n: String(n) })}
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
            <Plus aria-hidden /> {t("forms.breakdown.addTask")}
          </Button>
        </div>
      </section>

      <WriteResultView result={state} />
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {t("forms.create")}
        </Button>
        <HelpTip tip="form-breakdown" />
      </div>
    </form>
  );
}
