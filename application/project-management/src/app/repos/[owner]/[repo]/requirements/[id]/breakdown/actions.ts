"use server";

import { msg } from "@/i18n/types";
import type { BreakdownInput } from "@/lib/pm/breakdown";
import { createBreakdown, loadBreakdown } from "@/lib/write/breakdown";
import { loadRepoState } from "@/lib/write/context";
import { REPO_NOT_FOUND_MESSAGE, invalid, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { withVcs } from "@/lib/with-vcs";
import { getLocale } from "@/i18n/server";

const FORMAT_ERROR = msg("write.requestFormat");

export async function breakdownAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const all = (key: string) => form.getAll(key).map((v) => (typeof v === "string" ? v : ""));

  const types = all("itemType");
  const titles = all("itemTitle");
  const layers = all("itemLayer");
  const assignees = all("itemAssignee");
  const modes = [text("epicMode"), text("storyMode")];
  if (
    types.length !== titles.length ||
    types.length !== layers.length ||
    types.length !== assignees.length ||
    types.some((t) => t !== "task" && t !== "ops-task") ||
    modes.some((m) => m !== "existing" && m !== "new" && m !== "none")
  ) {
    return invalid(FORMAT_ERROR);
  }

  const target = (mode: string, path: string, title: string) => {
    if (mode === "new") return { title };
    return mode === "existing" && path ? { existing: path } : null;
  };
  const input: BreakdownInput = {
    requirements: all("requirements"),
    epic: target(text("epicMode"), text("epicPath"), text("epicTitle")),
    story: target(text("storyMode"), text("storyPath"), text("storyTitle")),
    items: types.map((t, i) => ({
      type: t as "task" | "ops-task",
      title: titles[i],
      layer: t === "task" && layers[i] ? layers[i] : null,
      assignee: assignees[i] || null,
    })),
  };

  return withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, text("owner"), text("repo"), await getLocale());
    if (!state) return invalid(REPO_NOT_FOUND_MESSAGE);
    const start = await loadBreakdown(vcs, state, text("startId"));
    if (!start) return invalid(msg("write.split.sourceNotFound"));
    const result = await createBreakdown(vcs, state, input, start.start.path);
    if (wroteSomething(result)) revalidateRepoLayout();
    return result;
  });
}
