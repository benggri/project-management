"use server";

import { commentOnConversation } from "@/lib/write/conversation";
import { loadRepoState } from "@/lib/write/context";
import { invalid, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { withVcs } from "@/lib/with-vcs";

export async function commentConversationAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, text("owner"), text("repo"));
    if (!state) return invalid("저장소를 찾을 수 없습니다");
    return commentOnConversation(vcs, state, { path: text("path"), body: text("body") });
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  return result;
}
