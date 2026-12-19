import { msg } from "@/i18n/types";
import { FrontMatterError } from "@/lib/pm/okf-write";
import { can } from "@/lib/pm/permissions";
import { reconcileMembers, type MemberState } from "@/lib/pm/members";
import {
  applyMemberEdits,
  LAYERS,
  readEditorRows,
  validateMemberEdits,
  type EditorRow,
  type MemberEdit,
} from "@/lib/pm/members-write";
import {
  VcsAuthError,
  VcsChangeRequestPartialError,
  VcsForbiddenError,
  type Permission,
  type VcsClient,
} from "@/lib/vcs";
import { branchLink, branchName, contentT, discardBranch, permissionContext, type RepoState } from "./context";
import {
  CONFLICT_MESSAGE,
  INVALID_REQUEST_MESSAGE,
  MEMBERS_EDIT_REFUSED,
  MEMBERS_PARTIAL_MESSAGE,
  MEMBERS_PR_CREATED_MESSAGE,
  forbidden,
  invalid,
  toWriteError,
  type ResultLink,
  type WriteResult,
} from "./result";

export interface MembersEditorData {
  baseBlobSha: string;
  rows: (EditorRow & {
    state: MemberState | null;
    permission: Permission | null;
  })[];
  addable: string[];
  layerChoices: string[];
  continuing: { id: string; url: string; author: string } | null;
}

const lower = (s: string) => s.toLowerCase();

function summarize(state: RepoState, edits: MemberEdit[]): string {
  const t = contentT(state);
  return edits
    .map((e) => {
      if (e.op === "remove") return t.t("content.memberRemoved", { login: e.login });
      const layers = e.layers.length ? t.t("content.memberLayers", { layers: e.layers.join(", ") }) : "";
      const detail = t.t("content.memberRoles", { roles: e.roles.join(", ") }) + layers;
      return t.t("content.memberLine", { login: e.login, added: e.op === "add" ? t.t("content.memberAdded") : "", detail });
    })
    .join("\n");
}

export async function loadMembersEditor(vcs: VcsClient, state: RepoState): Promise<MembersEditorData | null> {
  if (!state.membersPath) return null;
  const open = state.ops.members[0];
  const branch = open ? open.headBranch : state.repo.defaultBranch;
  const file = await vcs.readFile(state.ref, branch, state.membersPath);
  if (!file) return null;
  const rows = readEditorRows(file.content);
  let collaborators: Awaited<ReturnType<VcsClient["listMembers"]>> | null = null;
  try {
    collaborators = await vcs.listMembers(state.ref);
  } catch (e) {
    if (!(e instanceof VcsForbiddenError)) throw e;
  }
  const reconciled = collaborators
    ? new Map(
        reconcileMembers(
          rows.map((r) => ({
            login: r.login,
            roles: r.roles,
            layers: r.layers,
          })),
          collaborators,
        ).map((m) => [lower(m.login), m]),
      )
    : null;
  const inList = new Set(rows.map((r) => lower(r.login)));
  const extraLayers = [...new Set(rows.flatMap((r) => r.layers))].filter(
    (l) => !(LAYERS as readonly string[]).includes(l),
  );
  return {
    baseBlobSha: file.blobSha,
    rows: rows.map((r) => {
      const m = reconciled?.get(lower(r.login));
      return {
        ...r,
        state: m?.state ?? null,
        permission: m?.permission ?? null,
      };
    }),
    addable: (collaborators ?? [])
      .map((c) => c.login)
      .filter((l) => !inList.has(lower(l)))
      .sort((a, b) => a.localeCompare(b)),
    layerChoices: [...LAYERS, ...extraLayers],
    continuing: open ? { id: open.id, url: open.url, author: open.author } : null,
  };
}

export async function editMembers(
  vcs: VcsClient,
  state: RepoState,
  input: { baseBlobSha: string; edits: MemberEdit[] },
): Promise<WriteResult> {
  const { ref, repo } = state;
  const decision = can("members.edit", permissionContext(state));
  if (!decision.allowed) return forbidden(decision.reason);
  if (!state.membersPath) return invalid(msg("write.members.needFile"));
  const path = state.membersPath;
  const open = state.ops.members[0];
  const target = open ? open.headBranch : repo.defaultBranch;

  const created: ResultLink[] = [];
  let branch = "";
  try {
    const file = await vcs.readFile(ref, target, path);
    if (!file || file.blobSha !== input.baseBlobSha) {
      return {
        ok: false,
        code: "conflict",
        message: CONFLICT_MESSAGE,
        links: [],
      };
    }
    let rows: EditorRow[];
    try {
      rows = readEditorRows(file.content);
    } catch (e) {
      if (e instanceof FrontMatterError) return invalid(MEMBERS_EDIT_REFUSED(e.detail));
      throw e;
    }
    const roster = new Set(rows.map((r) => lower(r.login)));
    const adds = input.edits.filter((e) => e.op === "add");
    if (adds.length) {
      let collaborators: string[] = [];
      try {
        collaborators = (await vcs.listMembers(ref)).map((c) => lower(c.login));
      } catch (e) {
        if (!(e instanceof VcsForbiddenError)) throw e;
      }
      for (const e of input.edits) {
        const login = lower(e.login);
        if (e.op === "remove") roster.delete(login);
        else if (e.op === "add") {
          if (!collaborators.includes(login) || roster.has(login)) return invalid(INVALID_REQUEST_MESSAGE);
          roster.add(login);
        }
      }
    }
    const knownLayers = new Set<string>([...LAYERS, ...rows.flatMap((r) => r.layers)]);
    if (input.edits.some((e) => e.op !== "remove" && e.layers.some((l) => !knownLayers.has(l)))) {
      return invalid(INVALID_REQUEST_MESSAGE);
    }
    let after: string;
    try {
      after = applyMemberEdits(file.content, input.edits);
    } catch (e) {
      if (e instanceof FrontMatterError) return invalid(MEMBERS_EDIT_REFUSED(e.detail));
      throw e;
    }
    const violation = validateMemberEdits(file.content, after, input.edits);
    if (violation) return invalid(violation);
    const files = [{ path, content: after, baseBlobSha: file.blobSha }];
    const t = contentT(state);

    if (open) {
      await vcs.commitFiles(ref, target, {
        message: t.t("content.rolesCommit"),
        files,
        expectedHeadSha: open.headSha,
      });
      return {
        ok: true,
        message: msg("write.members.committedToPr", { id: open.id }),
        links: [{ label: "PR", url: open.url }],
      };
    }

    const head = await vcs.getBranchHead(ref, repo.defaultBranch);
    if (!head) return invalid(msg("write.noDefaultBranch"));
    await vcs.ensureLabels(ref, ["pm:members"]);
    branch = branchName("members");
    await vcs.createBranch(ref, branch, head);
    created.push(branchLink(ref, branch));
    await vcs.commitFiles(ref, branch, { message: t.t("content.rolesCommit"), files });
    try {
      const pr = await vcs.createChangeRequest(ref, {
        head: branch,
        base: repo.defaultBranch,
        title: t.t("content.rolesTitle"),
        body: summarize(state, input.edits),
        labels: ["pm:members"],
      });
      return {
        ok: true,
        message: MEMBERS_PR_CREATED_MESSAGE,
        links: [{ label: "PR", url: pr.url }],
      };
    } catch (e) {
      if (e instanceof VcsAuthError) throw e;
      console.error("editMembers partial failure", e);
      if (e instanceof VcsChangeRequestPartialError) created.push({ label: "PR", url: e.changeRequest.url });
      return {
        ok: false,
        code: "partial",
        message: MEMBERS_PARTIAL_MESSAGE,
        links: created,
      };
    }
  } catch (e) {
    // 세션 만료(VcsAuthError)도 여기로 온다: 만든 브랜치를 먼저 치우고, toWriteError가 그 오류를 다시 던진다.
    if (created.length > 0) await discardBranch(vcs, ref, branch, repo.defaultBranch);
    return toWriteError(e);
  }
}
