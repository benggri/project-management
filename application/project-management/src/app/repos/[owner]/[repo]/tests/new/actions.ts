"use server";

import { loadRepoState } from "@/lib/write/context";
import { REPO_NOT_FOUND_MESSAGE, invalid, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { createTest } from "@/lib/write/tests";
import { withVcs } from "@/lib/with-vcs";
import { getLocale } from "@/i18n/server";

export async function createTestAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, text("owner"), text("repo"), await getLocale());
    if (!state) return invalid(REPO_NOT_FOUND_MESSAGE);
    return createTest(vcs, state, {
      title: text("title"),
      body: text("body"),
      requirements: form.getAll("requirements").flatMap((v) => (typeof v === "string" ? [v] : [])),
    });
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  return result;
}
