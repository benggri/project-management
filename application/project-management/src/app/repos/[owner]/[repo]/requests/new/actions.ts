"use server";

import { redirect } from "next/navigation";
import { can } from "@/lib/pm/permissions";
import { createRequest } from "@/lib/write/requests";
import { loadRepoState, permissionContext } from "@/lib/write/context";
import { REPO_NOT_FOUND_MESSAGE, forbidden, invalid, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { withVcs } from "@/lib/with-vcs";
import { getLocale } from "@/i18n/server";

export async function createRequestAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const owner = text("owner");
  const repo = text("repo");
  const proxy = form.get("proxy") !== null;
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    if (!state) return invalid(REPO_NOT_FOUND_MESSAGE);
    const decision = can("request.create", permissionContext(state));
    if (!decision.allowed) return forbidden(decision.reason);
    return createRequest(vcs, state, {
      title: text("title"),
      body: text("body"),
      requestedBy: proxy ? text("requestedBy") : undefined,
    });
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  if (result.ok && result.redirectTo) redirect(result.redirectTo);
  return result;
}
