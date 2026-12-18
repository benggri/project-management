"use server";

import { redirect } from "next/navigation";
import { createRepositoryWithSkeleton } from "@/lib/write/repos";
import { invalid, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { withVcs } from "@/lib/with-vcs";

export async function createRepositoryAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const result = await withVcs(async (vcs) => {
    const owner = (await vcs.listCreatableOwners()).find((o) => o.login === text("owner"));
    if (!owner) return invalid("소유자를 찾을 수 없습니다");
    return createRepositoryWithSkeleton(vcs, {
      owner,
      name: text("name"),
      description: text("description"),
      private: text("visibility") !== "public",
    });
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  if (result.ok && result.redirectTo) redirect(result.redirectTo);
  return result;
}
