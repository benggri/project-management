"use server";

import { msg, type Msg } from "@/i18n/types";
import { statusLabel } from "@/components/dashboard/status-labels";
import type { BoardChange } from "@/lib/pm/board";
import { saveBoard, type BoardSaveResult } from "@/lib/write/board";
import { loadRepoState } from "@/lib/write/context";
import { INVALID_REQUEST_MESSAGE, REPO_NOT_FOUND_MESSAGE, invalid } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { withVcs } from "@/lib/with-vcs";
import { getLocale } from "@/i18n/server";

const rejectedAs = (message: Msg): BoardSaveResult => ({ result: invalid(message), stale: [], rejected: [] });

export async function saveBoardAction(_prev: BoardSaveResult | null, form: FormData): Promise<BoardSaveResult> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  let changes: unknown;
  try {
    changes = JSON.parse(text("changes"));
  } catch {
    return rejectedAs(INVALID_REQUEST_MESSAGE);
  }
  if (!Array.isArray(changes)) return rejectedAs(INVALID_REQUEST_MESSAGE);

  return withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, text("owner"), text("repo"), await getLocale());
    if (!state) return rejectedAs(REPO_NOT_FOUND_MESSAGE);
    const out = await saveBoard(
      vcs,
      state,
      changes as BoardChange[],
      (s) => statusLabel(s)?.label ?? s ?? msg("status.none"),
    );
    if (wroteSomething(out.result)) revalidateRepoLayout();
    return out;
  });
}
