"use server";

import { msg } from "@/i18n/types";
import { redirect } from "next/navigation";
import { commentOnReview } from "@/lib/write/comment";
import { decide, type Verdict } from "@/lib/write/decide";
import { editDocument } from "@/lib/write/edit";
import { loadRepoState, type RepoState } from "@/lib/write/context";
import { REPO_NOT_FOUND_MESSAGE, invalid, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { withVcs } from "@/lib/with-vcs";
import type { VcsClient } from "@/lib/vcs";
import { getLocale } from "@/i18n/server";

const VERDICTS: ReadonlySet<string> = new Set(["accept", "reject", "approve", "request-changes", "close"]);

function reader(form: FormData) {
  return (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
}

const ID_PATTERN = /^\d+$/;

async function withState(
  form: FormData,
  fn: (vcs: VcsClient, state: RepoState) => Promise<WriteResult>,
): Promise<WriteResult> {
  const text = reader(form);
  const crId = text("changeRequestId");
  if (crId !== "" && !ID_PATTERN.test(crId)) return invalid(msg("write.invalidCrNumber"));
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, text("owner"), text("repo"), await getLocale());
    if (!state) return invalid(REPO_NOT_FOUND_MESSAGE);
    return fn(vcs, state);
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  return result;
}

export async function decideAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = reader(form);
  const verdict = text("verdict");
  if (!VERDICTS.has(verdict)) return invalid(msg("write.unknownVerdict"));
  return withState(form, (vcs, state) =>
    decide(vcs, state, {
      changeRequestId: text("changeRequestId"),
      expectedHeadSha: text("expectedHeadSha"),
      verdict: verdict as Verdict,
      comment: text("comment"),
    }),
  );
}

export async function commentAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = reader(form);
  return withState(form, (vcs, state) =>
    commentOnReview(vcs, state, { changeRequestId: text("changeRequestId"), body: text("body") }),
  );
}

export async function editAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = reader(form);
  const result = await withState(form, (vcs, state) =>
    editDocument(vcs, state, {
      path: text("path"),
      baseBlobSha: text("baseBlobSha"),
      title: text("title"),
      body: text("body"),
      changeRequestId: text("changeRequestId") || undefined,
    }),
  );
  if (result.ok && result.redirectTo) redirect(result.redirectTo);
  return result;
}
