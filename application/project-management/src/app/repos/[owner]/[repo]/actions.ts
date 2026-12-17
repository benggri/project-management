"use server";

import { redirect } from "next/navigation";
import { loadRepoState } from "@/lib/write/context";
import { invalid, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { initSkeleton } from "@/lib/write/skeleton";
import { withVcs } from "@/lib/with-vcs";

export async function initSkeletonAction(
  owner: string,
  repo: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _prev: WriteResult | null,
): Promise<WriteResult> {
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo);
    if (!state) return invalid("저장소를 찾을 수 없습니다");
    return initSkeleton(vcs, state);
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  if (result.ok && result.redirectTo) redirect(result.redirectTo);
  return result;
}
