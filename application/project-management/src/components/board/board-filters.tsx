"use client";

import { LAYER_OPTIONS } from "@/components/board/layer-options";
import { HelpTip } from "@/components/help/help-tip";
import { nativeSelectClass } from "@/components/shared/field-styles";
import { useT } from "@/i18n/client";
import type { MessageKey } from "@/i18n/types";
import type { BoardType } from "@/lib/pm/transitions";

export interface BoardFilterValues {
  type: BoardType;
  story: string;
  layer: string;
  assignee: string;
}

const TYPE_OPTIONS: { value: BoardType; label: MessageKey }[] = [
  { value: "task", label: "entity.task" },
  { value: "bug", label: "entity.bug" },
  { value: "ops-task", label: "entity.ops-task" },
];

export function BoardFilters({
  values,
  stories,
  assignees,
  onChange,
}: Readonly<{
  values: BoardFilterValues;
  stories: { path: string; label: string }[];
  assignees: string[];
  onChange: (key: keyof BoardFilterValues, value: string) => void;
}>) {
  const { t } = useT();
  const field = "flex flex-col gap-1 text-sm";
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className={field}>
        {t("board.type")}
        <select className={nativeSelectClass} value={values.type} onChange={(e) => onChange("type", e.target.value)}>
          {TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {t(o.label)}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        {t("entity.story")}
        <select className={nativeSelectClass} value={values.story} onChange={(e) => onChange("story", e.target.value)}>
          <option value="">{t("board.all")}</option>
          {stories.map((s) => (
            <option key={s.path} value={s.path}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        {t("forms.layer")}
        <select
          className={nativeSelectClass}
          value={values.layer}
          disabled={values.type === "ops-task"}
          onChange={(e) => onChange("layer", e.target.value)}
        >
          <option value="">{t("board.all")}</option>
          {LAYER_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        {t("forms.assignee")}
        <select className={nativeSelectClass} value={values.assignee} onChange={(e) => onChange("assignee", e.target.value)}>
          <option value="all">{t("board.all")}</option>
          <option value="me">{t("board.me")}</option>
          <option value="none">{t("forms.noAssignee")}</option>
          {assignees.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </label>
      <HelpTip tip="board-filters" />
    </div>
  );
}
