"use server";

import { createBug } from "@/lib/write/bugs";
import { loadRepoState } from "@/lib/write/context";
import { invalid, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { withVcs } from "@/lib/with-vcs";
import { getLocale } from "@/i18n/server";

export async function createBugAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, text("owner"), text("repo"), await getLocale());
    if (!state) return invalid("저장소를 찾을 수 없습니다");
    return createBug(vcs, state, {
      title: text("title"),
      story: text("story"),
      layer: text("layer") || null,
      assignee: text("assignee") || null,
      body: text("body"),
      test: text("test") || null,
    });
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  return result;
}
