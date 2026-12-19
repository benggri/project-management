"use server";

import { redirect } from "next/navigation";
import { loadRepoState } from "@/lib/write/context";
import { invalid, type WriteResult, REPO_NOT_FOUND_MESSAGE } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { initSkeleton } from "@/lib/write/skeleton";
import { withVcs } from "@/lib/with-vcs";
import { getLocale } from "@/i18n/server";

export async function initSkeletonAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const owner = text("owner");
  const repo = text("repo");
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    if (!state) return invalid(REPO_NOT_FOUND_MESSAGE);
    return initSkeleton(vcs, state);
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  if (result.ok && result.redirectTo) redirect(result.redirectTo);
  return result;
}
