"use server";

import { msg } from "@/i18n/types";
import { splitRequirement, type SplitItem } from "@/lib/write/split";
import { loadRepoState, permissionContext } from "@/lib/write/context";
import { forbidden, invalid, type WriteResult, REPO_NOT_FOUND_MESSAGE } from "@/lib/write/result";
import { can } from "@/lib/pm/permissions";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { withVcs } from "@/lib/with-vcs";
import { getLocale } from "@/i18n/server";

export type SplitActionState = { results: { title: string; result: WriteResult }[] } | { error: WriteResult };

export async function splitAction(_prev: SplitActionState | null, form: FormData): Promise<SplitActionState> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const all = (key: string) => form.getAll(key).map((v) => (typeof v === "string" ? v : ""));
  const kinds = all("kind");
  const titles = all("title");
  const bodies = all("body");
  if (kinds.length !== titles.length || kinds.length !== bodies.length || kinds.some((k) => k !== "FR" && k !== "NFR")) {
    return { error: invalid(msg("write.requestFormat")) };
  }
  const items: SplitItem[] = kinds.map((k, i) => ({ kind: k as "FR" | "NFR", title: titles[i], body: bodies[i] }));

  return withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, text("owner"), text("repo"), await getLocale());
    if (!state) return { error: invalid(REPO_NOT_FOUND_MESSAGE) };
    const decision = can("requirement.split", permissionContext(state));
    if (!decision.allowed) return { error: forbidden(decision.reason) };
    const req = state.docs.find((d) => d.type === "requirement" && d.id === text("reqId"));
    if (!req) return { error: invalid(msg("write.split.sourceNotFound")) };
    const out = await splitRequirement(vcs, state, { reqPath: req.path, items });
    if (out.error) return { error: out.error };
    if (out.results.some((r) => wroteSomething(r.result))) revalidateRepoLayout();
    return { results: out.results.map((r) => ({ title: r.item.title, result: r.result })) };
  });
}
