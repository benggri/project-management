"use server";

import { ROLES, type Role } from "@/lib/pm/members";
import type { MemberEdit } from "@/lib/pm/members-write";
import { loadRepoState } from "@/lib/write/context";
import { editMembers } from "@/lib/write/members";
import { INVALID_REQUEST_MESSAGE, REPO_NOT_FOUND_MESSAGE, invalid, type WriteResult } from "@/lib/write/result";
import { revalidateRepoLayout, wroteSomething } from "@/lib/write/revalidate";
import { withVcs } from "@/lib/with-vcs";
import { getLocale } from "@/i18n/server";

const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

function parseEdit(item: unknown): MemberEdit | null {
  if (item === null || typeof item !== "object" || Array.isArray(item)) return null;
  const { op, login, roles, layers } = item as Record<string, unknown>;
  if (typeof login !== "string" || !login) return null;
  if (op === "remove") return { op, login };
  if (op !== "add" && op !== "update") return null;
  if (!isStringList(roles) || !roles.every((r) => (ROLES as readonly string[]).includes(r))) return null;
  if (!isStringList(layers)) return null;
  return { op, login, roles: roles as Role[], layers };
}

function parseEdits(raw: string): MemberEdit[] | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(json)) return null;
  const edits: MemberEdit[] = [];
  for (const item of json) {
    const edit = parseEdit(item);
    if (!edit) return null;
    edits.push(edit);
  }
  return edits;
}

export async function editMembersAction(_prev: WriteResult | null, form: FormData): Promise<WriteResult> {
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const owner = text("owner");
  const repo = text("repo");
  const edits = parseEdits(text("edits"));
  if (!edits) return invalid(INVALID_REQUEST_MESSAGE);
  const result = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    if (!state) return invalid(REPO_NOT_FOUND_MESSAGE);
    return editMembers(vcs, state, { baseBlobSha: text("baseBlobSha"), edits });
  });
  if (wroteSomething(result)) revalidateRepoLayout();
  return result;
}
