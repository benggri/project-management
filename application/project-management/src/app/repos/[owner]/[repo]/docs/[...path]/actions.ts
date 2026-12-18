"use server";

import { statusLabel } from "@/components/dashboard/status-labels";
import { changeDocStatus, editWorkDocument, updateAssignment } from "@/lib/write/doc-edit";
import { commentOnConversation } from "@/lib/write/conversation";
import { loadRepoState, type RepoState } from "@/lib/write/context";
import { invalid, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import type { VcsClient } from "@/lib/vcs";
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

const field = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};
const orNull = (v: string) => (v === "" ? null : v);

async function run(form: FormData, write: (vcs: VcsClient, state: RepoState) => Promise<WriteResult>): Promise<WriteResult> {
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, field(form, "owner"), field(form, "repo"));
    if (!state) return invalid("저장소를 찾을 수 없습니다");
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
      { path: field(form, "path"), from: orNull(field(form, "from")), to: field(form, "to") },
      (s) => statusLabel(s)?.label ?? s ?? "상태 없음",
    ),
  );
}

export async function updateAssignmentAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  return run(form, (vcs, state) =>
    updateAssignment(vcs, state, {
      path: field(form, "path"),
      assignee: { from: orNull(field(form, "fromAssignee")), to: orNull(field(form, "toAssignee")) },
      layer: { from: orNull(field(form, "fromLayer")), to: orNull(field(form, "toLayer")) },
    }),
  );
}

export async function editWorkDocumentAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  return run(form, (vcs, state) =>
    editWorkDocument(vcs, state, {
      path: field(form, "path"),
      baseBlobSha: field(form, "baseBlobSha"),
      title: field(form, "title"),
      body: field(form, "body"),
    }),
  );
}
