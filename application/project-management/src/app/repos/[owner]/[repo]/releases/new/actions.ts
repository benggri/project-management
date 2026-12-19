"use server";

import { loadRepoState } from "@/lib/write/context";
import { createRelease } from "@/lib/write/releases";
import { REPO_NOT_FOUND_MESSAGE, invalid, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { withVcs } from "@/lib/with-vcs";
import { getLocale } from "@/i18n/server";

export async function createReleaseAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const list = (key: string) => form.getAll(key).filter((v): v is string => typeof v === "string");
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, text("owner"), text("repo"), await getLocale());
    if (!state) return invalid(REPO_NOT_FOUND_MESSAGE);
    return createRelease(vcs, state, {
      date: text("date"),
      title: text("title"),
      tag: text("tag"),
      repo: text("targetRepo"),
      requirements: list("requirements"),
      tasks: list("tasks"),
      body: text("body"),
    });
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  return result;
}
