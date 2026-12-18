"use server";

import { redirect } from "next/navigation";
import { getLocale } from "@/i18n/server";
import { creatableOwnersForMode, createRepositoryWithSkeleton } from "@/lib/write/repos";
import { invalid, REPO_OWNER_NOT_FOUND_MESSAGE, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { withVcs } from "@/lib/with-vcs";

export async function createRepositoryAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const locale = await getLocale();
  const result = await withVcs(async (vcs) => {
    const installations = await vcs.listInstallations();
    const { owners } = creatableOwnersForMode(await vcs.listCreatableOwners(), installations);
    const owner = owners.find((o) => o.login === text("owner"));
    if (!owner) return invalid(REPO_OWNER_NOT_FOUND_MESSAGE);
    return createRepositoryWithSkeleton(
      vcs,
      {
        owner,
        name: text("name"),
        description: text("description"),
        private: text("visibility") !== "public",
      },
      { installations, locale },
    );
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  if (result.ok && result.redirectTo) redirect(result.redirectTo);
  return result;
}
