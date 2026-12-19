"use server";

import { msg } from "@/i18n/types";
import { statusLabel } from "@/components/dashboard/status-labels";
import { changeDocStatus, editWorkDocument, updateAssignment } from "@/lib/write/doc-edit";
import { changeLifecycle, type LifecycleMethod } from "@/lib/write/lifecycle";
import { commentOnConversation } from "@/lib/write/conversation";
import { loadRepoState, type RepoState } from "@/lib/write/context";
import { REPO_NOT_FOUND_MESSAGE, invalid, type WriteResult } from "@/lib/write/result";
import { redirect } from "next/navigation";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { recordTestRun } from "@/lib/write/tests";
import type { VcsClient } from "@/lib/vcs";
import { withVcs } from "@/lib/with-vcs";
import { getLocale } from "@/i18n/server";

const text = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

export async function commentConversationAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, text(form, "owner"), text(form, "repo"), await getLocale());
    if (!state) return invalid(REPO_NOT_FOUND_MESSAGE);
    return commentOnConversation(vcs, state, { path: text(form, "path"), body: text(form, "body") });
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  return result;
}

const orNull = (v: string) => (v === "" ? null : v);

async function run(form: FormData, write: (vcs: VcsClient, state: RepoState) => Promise<WriteResult>): Promise<WriteResult> {
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, text(form, "owner"), text(form, "repo"), await getLocale());
    if (!state) return invalid(REPO_NOT_FOUND_MESSAGE);
    return write(vcs, state);
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  return result;
}

export async function changeStatusAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  return run(form, (vcs, state) =>
    changeDocStatus(
      vcs,
      state,
      { path: text(form, "path"), from: orNull(text(form, "from")), to: text(form, "to") },
      (s) => statusLabel(s)?.label ?? s ?? msg("status.none"),
    ),
  );
}

export async function updateAssignmentAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  return run(form, (vcs, state) =>
    updateAssignment(vcs, state, {
      path: text(form, "path"),
      assignee: { from: orNull(text(form, "fromAssignee")), to: orNull(text(form, "toAssignee")) },
      layer: { from: orNull(text(form, "fromLayer")), to: orNull(text(form, "toLayer")) },
    }),
  );
}

export async function editWorkDocumentAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  return run(form, (vcs, state) =>
    editWorkDocument(vcs, state, {
      path: text(form, "path"),
      baseBlobSha: text(form, "baseBlobSha"),
      title: text(form, "title"),
      body: text(form, "body"),
    }),
  );
}

function passedOf(choice: string): boolean | null {
  if (choice === "pass") return true;
  return choice === "fail" ? false : null;
}

export async function recordTestRunAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const choice = text(form, "result");
  return run(form, (vcs, state) =>
    recordTestRun(vcs, state, {
      path: text(form, "path"),
      passed: passedOf(choice),
      memo: text(form, "memo"),
    }),
  );
}

const optional = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : undefined;
};

export async function changeLifecycleAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const result = await run(form, (vcs, state) =>
    changeLifecycle(vcs, state, {
      path: text(form, "path"),
      baseBlobSha: text(form, "baseBlobSha"),
      method: text(form, "method") as LifecycleMethod,
      title: optional(form, "title"),
      body: optional(form, "body"),
      target: optional(form, "target"),
      reason: optional(form, "reason"),
    }),
  );
  if (result.ok && result.redirectTo) redirect(result.redirectTo);
  return result;
}
