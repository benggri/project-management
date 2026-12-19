import { msg, type Msg, type MsgParam } from "@/i18n/types";
import { assigneeCandidates } from "@/lib/pm/assignees";
import { releaseTarget } from "@/lib/pm/graph";
import { LIFECYCLE_MESSAGES, isRetired } from "@/lib/pm/lifecycle";
import { LAYERS } from "@/lib/pm/members-write";
import { STATUSES, parseDocument, type ParsedDoc } from "@/lib/pm/okf";
import { replaceBody, setFields } from "@/lib/pm/okf-write";
import { can, workEditDecision, type Decision, type PermissionContext } from "@/lib/pm/permissions";
import { releaseStatusDecision } from "@/lib/pm/release";
import { testStatusDecision } from "@/lib/pm/test-run";
import { canTransition, type BoardType } from "@/lib/pm/transitions";
import { VcsAuthError, atLeast, type VcsClient } from "@/lib/vcs";
import { assigneeProblem, layerProblem, loadCandidatePool } from "./assignment";
import { contentT, permissionContext, validateTitleBody, type RepoState } from "./context";
import { commitOrPropose, lockReason, readForWrite, viaSuffix } from "./direct";
import { saveBoard } from "./board";
import { NOT_ON_DIRECT_BRANCH_MESSAGE, forbidden, invalid, toWriteError, type WriteResult } from "./result";

export const EDIT_TYPES = ["epic", "story", "task", "ops-task", "bug", "test", "release"];
const ASSIGN_TYPES: ReadonlySet<string> = new Set(["task", "bug", "ops-task"]);
const LAYER_TYPES: ReadonlySet<string> = new Set(["task", "bug"]);
export const CHANGED_FIRST_MESSAGE = msg("write.changedFirst");

export interface DocEditData {
  path: string;
  type: string;
  id: string;
  status: { current: string | null; options: { value: string; decision: Decision }[] } | null;
  assignment: {
    assignee: string | null;
    layer: string | null;
    candidates: Record<string, string[]>;
    layers: boolean;
    decision: Decision;
  } | null;
  edit: { decision: Decision; baseBlobSha: string | null; title: string; body: string };
  lock: Msg | null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const idOf = (doc: ParsedDoc) => doc.id ?? doc.type;
const changedFirst = (): WriteResult => ({ ok: false, code: "conflict", message: CHANGED_FIRST_MESSAGE, links: [] });
// 저장소 쪽 충돌(VcsConflictError)도 같은 문구로 보여준다.
const unify = (r: WriteResult): WriteResult => (!r.ok && r.code === "conflict" ? changedFirst() : r);

interface TagInfo {
  name: string | null;
  repo: string;
  exists: boolean;
}

// 접근할 수 없거나 조회에 실패한 태그는 없는 것으로 본다.
async function tagInfo(vcs: VcsClient, state: RepoState, doc: ParsedDoc): Promise<TagInfo> {
  const { repo, tag } = releaseTarget(doc, `${state.ref.owner}/${state.ref.name}`);
  if (!tag) return { name: null, repo, exists: false };
  const [owner, name] = repo.split("/");
  try {
    return { name: tag, repo, exists: await vcs.tagExists({ owner, name }, tag) };
  } catch (e) {
    if (e instanceof VcsAuthError) throw e;
    return { name: tag, repo, exists: false };
  }
}

async function loadStatusData(
  vcs: VcsClient,
  state: RepoState,
  doc: ParsedDoc,
  ctx: PermissionContext,
): Promise<DocEditData["status"]> {
  const type = doc.type;
  if (!STATUSES[type]) return null;
  const from = doc.status;
  const tag = type === "release" ? await tagInfo(vcs, state, doc) : null;
  const decide = (to: string): Decision => {
    if (type === "test") return testStatusDecision(ctx, from, to);
    if (type === "release") return releaseStatusDecision(ctx, from, to, tag!);
    const perm = can("work.status", ctx);
    if (!perm.allowed) return perm;
    return canTransition({
      type: type as BoardType,
      from,
      to,
      assignee: str(doc.fields["x-pm-assignee"]),
      viewer: state.viewer.login,
      roles: state.roles,
    });
  };
  return { current: from, options: STATUSES[type].map((value) => ({ value, decision: decide(value) })) };
}

async function loadAssignmentData(
  vcs: VcsClient,
  state: RepoState,
  doc: ParsedDoc,
  ctx: PermissionContext,
): Promise<DocEditData["assignment"]> {
  const type = doc.type;
  if (!ASSIGN_TYPES.has(type)) return null;
  const { entries, collaborators } = await loadCandidatePool(vcs, state);
  const hasLayers = LAYER_TYPES.has(type);
  const candidates: Record<string, string[]> = {
    "": assigneeCandidates(entries, collaborators, type as BoardType, null)
  };
  if (hasLayers) {
    for (const layer of LAYERS) {
      candidates[layer] = assigneeCandidates(entries, collaborators, type as BoardType, layer);
    }
  }
  const legacy = str(doc.fields["x-pm-layer"]);
  if (legacy && !(legacy in candidates) && hasLayers) {
    candidates[legacy] = assigneeCandidates(entries, collaborators, type as BoardType, legacy);
  }
  return {
    assignee: str(doc.fields["x-pm-assignee"]),
    layer: str(doc.fields["x-pm-layer"]),
    candidates,
    layers: hasLayers,
    decision: can("work.assign", ctx),
  };
}

export async function loadDocEdit(vcs: VcsClient, state: RepoState, path: string): Promise<DocEditData | null> {
  const doc = state.docs.find((d) => d.path === path);
  if (!doc || !EDIT_TYPES.includes(doc.type)) return null;
  const base = await readForWrite(vcs, state, path);
  if (!base) return null;
  const parsed = parseDocument({ path, content: base.content });
  const ctx = permissionContext(state);
  const type = doc.type;

  let status = await loadStatusData(vcs, state, doc, ctx);
  let assignment = await loadAssignmentData(vcs, state, doc, ctx);

  // 직접 쓰는 브랜치에 파일이 없으면 상태·담당자 변경도 거부되므로 미리 막는다.
  if (base.baseBlobSha === null) {
    const off: Decision = { allowed: false, reason: NOT_ON_DIRECT_BRANCH_MESSAGE };
    // 이미 거부된 항목은 원래 사유(역할 등)를 유지한다.
    const only = (d: Decision) => (d.allowed ? off : d);
    if (status) status = { ...status, options: status.options.map((o) => ({ ...o, decision: only(o.decision) })) };
    if (assignment) assignment = { ...assignment, decision: only(assignment.decision) };
  }

  return {
    path,
    type,
    id: idOf(doc),
    status,
    assignment,
    edit: {
      decision: workEditDecision(ctx, type),
      baseBlobSha: base.baseBlobSha,
      title: str(parsed?.fields.title) ?? doc.title ?? "",
      body: parsed?.body ?? doc.body,
    },
    lock: lockReason(state, path),
  };
}

async function changeBoardDocStatus(
  vcs: VcsClient,
  state: RepoState,
  input: { path: string; from: string | null; to: string },
  label: (s: string | null) => MsgParam,
  id: string,
): Promise<WriteResult> {
  const seen = await readForWrite(vcs, state, input.path);
  const seenDoc = seen ? parseDocument({ path: input.path, content: seen.content }) : null;
  if (seenDoc && isRetired(seenDoc)) return invalid(LIFECYCLE_MESSAGES.alreadyRetired);
  const r = await saveBoard(
    vcs,
    state,
    [{ path: input.path, status: { from: input.from, to: input.to } }],
    label,
    seen ? new Map([[input.path, seen]]) : undefined,
  );
  if (r.stale.length > 0) return changedFirst();
  if (r.rejected.length > 0 || !r.result.ok) return unify(r.result);
  return { ...r.result, message: msg("write.doc.statusChanged", { id, via: viaSuffix(r.result) }) };
}

async function readEditable(
  vcs: VcsClient,
  state: RepoState,
  path: string,
): Promise<{ base: { content: string; baseBlobSha: string }; parsed: ReturnType<typeof parseDocument> } | WriteResult> {
  const base = await readForWrite(vcs, state, path);
  if (!base) return invalid(msg("write.docNotFound"));
  if (base.baseBlobSha === null) return invalid(NOT_ON_DIRECT_BRANCH_MESSAGE);
  const parsed = parseDocument({ path, content: base.content });
  if (parsed && isRetired(parsed)) return invalid(LIFECYCLE_MESSAGES.alreadyRetired);
  return { base: { content: base.content, baseBlobSha: base.baseBlobSha }, parsed };
}

function statusTitle(state: RepoState, type: string, id: string, input: { from: string | null; to: string }): string {
  if (type === "release") return `pm: ${id} ${input.to}`;
  const t = contentT(state);
  return t.t("content.statusChange", { id, from: input.from ?? t.t("content.none"), to: input.to });
}

export async function changeDocStatus(
  vcs: VcsClient,
  state: RepoState,
  input: { path: string; from: string | null; to: string },
  label: (s: string | null) => MsgParam,
): Promise<WriteResult> {
  const doc = state.docs.find((d) => d.path === input.path);
  if (!doc) return invalid(msg("write.docNotFound"));
  const id = idOf(doc);

  if (doc.type === "task" || doc.type === "bug" || doc.type === "ops-task") {
    return changeBoardDocStatus(vcs, state, input, label, id);
  }
  if (doc.type !== "test" && doc.type !== "release") return invalid(msg("write.doc.noStatusChange"));

  const ctx = permissionContext(state);
  const perm = workEditDecision(ctx, doc.type);
  if (!perm.allowed) return forbidden(perm.reason);
  const tag = doc.type === "release" && input.to === "released" ? await tagInfo(vcs, state, doc) : undefined;
  const d =
    doc.type === "test"
      ? testStatusDecision(ctx, input.from, input.to)
      : releaseStatusDecision(ctx, input.from, input.to, tag);
  // 권한(역할) 거부는 forbidden, 상태 전이 규칙 위반은 invalid로 구분한다.
  if (!d.allowed) return invalid(d.reason);
  const locked = lockReason(state, input.path);
  if (locked) return invalid(locked);

  const read = await readEditable(vcs, state, input.path);
  if ("ok" in read) return read;
  const { base, parsed } = read;
  if ((parsed?.status ?? null) !== input.from) return changedFirst();
  try {
    const title = statusTitle(state, doc.type, id, input);
    const r = await commitOrPropose(vcs, state, {
      title,
      message: title,
      files: [{ path: input.path, content: setFields(base.content, { "x-pm-status": input.to }), baseBlobSha: base.baseBlobSha }],
    });
    return r.ok ? { ...r, message: msg("write.doc.statusChanged", { id, via: viaSuffix(r) }) } : unify(r);
  } catch (e) {
    return toWriteError(e);
  }
}

type AssignInput = {
  path: string;
  assignee: { from: string | null; to: string | null };
  layer: { from: string | null; to: string | null };
};

async function assignmentGate(
  vcs: VcsClient,
  state: RepoState,
  input: AssignInput,
): Promise<WriteResult | { doc: RepoState["docs"][number]; layer: AssignInput["layer"] }> {
  const doc = state.docs.find((d) => d.path === input.path);
  if (!doc) return invalid(msg("write.docNotFound"));
  const perm = can("work.assign", permissionContext(state));
  if (!perm.allowed) return forbidden(perm.reason);
  if (!ASSIGN_TYPES.has(doc.type)) return invalid(msg("write.doc.noAssign"));
  const { assignee } = input;
  // 레이어가 없는 유형(ops-task)은 기존 값을 그대로 둔다.
  const layer = LAYER_TYPES.has(doc.type) ? input.layer : { from: input.layer.from, to: input.layer.from };
  const layerChanged = layer.to !== layer.from;
  const badLayer = layerChanged ? layerProblem(layer.to) : null;
  if (badLayer) return invalid(badLayer);
  if (assignee.to === assignee.from && !layerChanged) return invalid(msg("write.doc.nothingChanged"));
  const badAssignee = await assigneeProblem(vcs, state, doc.type as BoardType, layer.to, assignee.to);
  if (badAssignee) return invalid(badAssignee);
  const locked = lockReason(state, input.path);
  if (locked) return invalid(locked);
  return { doc, layer };
}

export async function updateAssignment(vcs: VcsClient, state: RepoState, input: AssignInput): Promise<WriteResult> {
  const gate = await assignmentGate(vcs, state, input);
  if ("ok" in gate) return gate;
  const { doc, layer } = gate;
  const { assignee } = input;
  const assigneeChanged = assignee.to !== assignee.from;
  const layerChanged = layer.to !== layer.from;

  const read = await readEditable(vcs, state, input.path);
  if ("ok" in read) return read;
  const { base, parsed } = read;
  const fields = parsed?.fields ?? {};
  const layerStale = LAYER_TYPES.has(doc.type) && str(fields["x-pm-layer"]) !== layer.from;
  if (layerStale || str(fields["x-pm-assignee"]) !== assignee.from) return changedFirst();
  const id = idOf(doc);
  try {
    const patch: Record<string, unknown> = {};
    if (assigneeChanged) patch["x-pm-assignee"] = assignee.to ?? undefined;
    if (layerChanged) patch["x-pm-layer"] = layer.to ?? undefined;
    const title = contentT(state).t("content.assignLayerChange", { id });
    const r = await commitOrPropose(vcs, state, {
      title,
      message: title,
      files: [{ path: input.path, content: setFields(base.content, patch), baseBlobSha: base.baseBlobSha }],
    });
    return r.ok ? { ...r, message: msg("write.doc.assignmentChanged", { id, via: viaSuffix(r) }) } : unify(r);
  } catch (e) {
    return toWriteError(e);
  }
}

export async function editWorkDocument(
  vcs: VcsClient,
  state: RepoState,
  input: { path: string; baseBlobSha: string; title: string; body: string },
): Promise<WriteResult> {
  const doc = state.docs.find((d) => d.path === input.path);
  if (!doc) return invalid(msg("write.docNotFound"));
  const perm = workEditDecision(permissionContext(state), doc.type);
  if (!perm.allowed) return forbidden(perm.reason);
  const locked = lockReason(state, input.path);
  if (locked) return invalid(locked);
  const title = input.title.trim();
  const problem = validateTitleBody(title, input.body);
  if (problem) return invalid(problem);

  const base = await readForWrite(vcs, state, input.path);
  if (!base) return invalid(msg("write.docNotFound"));
  if (base.baseBlobSha === null) return invalid(NOT_ON_DIRECT_BRANCH_MESSAGE);
  if (base.baseBlobSha !== input.baseBlobSha) return changedFirst();
  const parsed = parseDocument({ path: input.path, content: base.content });
  if (parsed && isRetired(parsed)) return invalid(LIFECYCLE_MESSAGES.alreadyRetired);
  const id = idOf(doc);
  try {
    const message = contentT(state).t("content.docSave", { id });
    const r = await commitOrPropose(vcs, state, {
      title: message,
      message,
      files: [{ path: input.path, content: setFields(replaceBody(base.content, input.body), { title }), baseBlobSha: base.baseBlobSha }],
    });
    return r.ok ? { ...r, message: msg("write.doc.saved", { id, via: viaSuffix(r) }) } : unify(r);
  } catch (e) {
    return toWriteError(e);
  }
}

// 읽기 실패가 상세 화면 전체를 막지 않게 한다. 인증 만료만 그대로 올린다.
export async function tryLoadDocEdit(vcs: VcsClient, state: RepoState, path: string): Promise<DocEditData | null> {
  if (!atLeast(state.repo.permission, "write") || state.roles.length === 0) return null;
  try {
    return await loadDocEdit(vcs, state, path);
  } catch (e) {
    if (e instanceof VcsAuthError) throw e;
    return null;
  }
}

// 쓰기 권한이나 역할이 없는 사람에게는 읽기 없이 거부 사유 한 줄만 보여준다.
export function editRefusal(state: RepoState, type: string): Msg | null {
  if (!EDIT_TYPES.includes(type)) return null;
  const d = workEditDecision(permissionContext(state), type);
  return d.allowed ? null : d.reason;
}
