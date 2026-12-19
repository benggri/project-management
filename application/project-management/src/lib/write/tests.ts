import { msg } from "@/i18n/types";
import { isRequirement } from "@/lib/pm/breakdown";
import { compareIds } from "@/lib/pm/compare";
import { docHref } from "@/lib/pm/detail";
import { LIFECYCLE_MESSAGES, isRetired } from "@/lib/pm/lifecycle";
import { bundleLink, nextDocId, slugSuffix } from "@/lib/pm/ids";
import { parseDocument } from "@/lib/pm/okf";
import { createDocument, replaceBody, setFields } from "@/lib/pm/okf-write";
import { can, type Decision } from "@/lib/pm/permissions";
import { RUN_HISTORY, runTableLocale } from "@/lib/pm/markers";
import { appendRunRow, emptyRunTable, formatRunRow } from "@/lib/pm/test-run";
import type { VcsClient } from "@/lib/vcs";
import { contentT, permissionContext, validateTitleBody, type RepoState } from "./context";
import { commitOrPropose, lockReason, readForWrite, viaSuffix, withNumberRetry } from "./direct";
import { CHANGED_FIRST_MESSAGE } from "./doc-edit";
import { INVALID_REQUEST_MESSAGE, NOT_ON_DIRECT_BRANCH_MESSAGE, forbidden, invalid, toWriteError, type WriteResult } from "./result";

const NO_REQUIREMENT = msg("write.test.noRequirement");
const NOT_READY = msg("write.test.notReady");

export interface TestFormData {
  start: { path: string; id: string; title: string } | null;
  requirements: { path: string; id: string; title: string; status: string | null }[];
  decision: Decision;
}

export const bugFromTestHref = (owner: string, repo: string, testPath: string): string =>
  `/repos/${owner}/${repo}/bugs/new?test=${encodeURIComponent(testPath)}`;

export function loadTestForm(_vcs: VcsClient, state: RepoState, startPath: string | null): Promise<TestFormData> {
  const requirements = state.docs
    .filter((d) => isRequirement(d) && !isRetired(d))
    .map((d) => ({ path: d.path, id: d.id ?? d.path, title: d.title ?? d.id ?? d.path, status: d.status }))
    .sort((a, b) => compareIds(a.id, b.id));
  const start = requirements.find((r) => r.path === startPath);
  return Promise.resolve({
    start: start ? { path: start.path, id: start.id, title: start.title } : null,
    requirements,
    decision: can("test.write", permissionContext(state)),
  });
}

export async function createTest(
  vcs: VcsClient,
  state: RepoState,
  input: { title: string; requirements: string[]; body: string },
): Promise<WriteResult> {
  const d = can("test.write", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason);
  const title = input.title.trim();
  const body = input.body.trim();
  const problem = validateTitleBody(title, body);
  if (problem) return invalid(problem);
  const requirements = [...new Set(input.requirements)];
  if (requirements.length === 0) return invalid(NO_REQUIREMENT);
  if (requirements.some((p) => !state.docs.some((doc) => doc.path === p && isRequirement(doc) && !isRetired(doc)))) {
    return invalid(INVALID_REQUEST_MESSAGE);
  }

  const bodyBlock = body ? `${body}\n\n` : "";
  const content = createDocument(
    [
      ["type", "test"],
      ["title", title],
      ["x-pm-status", "draft"],
      ["x-pm-requirements", requirements.map(bundleLink)],
    ],
    `# ${title}\n\n${bodyBlock}${emptyRunTable(state.locale)}`,
  );

  return withNumberRetry(async (extraUsed) => {
    const id = nextDocId("TEST", [...state.allDocPaths, ...extraUsed]);
    const path = `docs/test/${id}${slugSuffix(title)}.md`;
    const message = contentT(state).t("content.createDoc", { id });
    const result = await commitOrPropose(vcs, state, {
      message,
      title: message,
      files: [{ path, content, baseBlobSha: null }],
    });
    if (!result.ok) return { result, paths: [path] };
    return {
      paths: [path],
      result: {
        ok: true,
        message: msg("write.createdVia", { id, via: viaSuffix(result) }),
        links: [{ label: id, url: docHref(state.ref.owner, state.ref.name, path) }, ...result.links],
      },
    };
  });
}

type RunInput = { path: string; passed: boolean | null; memo: string; now?: Date };

async function prepareRun(
  vcs: VcsClient,
  state: RepoState,
  input: RunInput & { passed: boolean },
): Promise<{ base: { content: string; baseBlobSha: string }; body: string } | WriteResult> {
  const base = await readForWrite(vcs, state, input.path);
  if (!base) return invalid(msg("write.docNotFound"));
  if (base.baseBlobSha === null) return invalid(NOT_ON_DIRECT_BRANCH_MESSAGE);
  const parsed = parseDocument({ path: input.path, content: base.content });
  if (parsed && isRetired(parsed)) return invalid(LIFECYCLE_MESSAGES.alreadyRetired);
  if (!parsed || !["ready", "passed", "failed"].includes(parsed.status ?? "")) return invalid(NOT_READY);
  const tableLocale = runTableLocale(parsed.body) ?? state.locale;
  const row = formatRunRow({
    at: input.now ?? new Date(),
    login: state.viewer.login,
    passed: input.passed,
    memo: input.memo,
    locale: tableLocale,
  });
  if (typeof row !== "string") return invalid(row.error);
  const body = appendRunRow(parsed.body, row, tableLocale);
  if (typeof body !== "string") return invalid(body.error);
  return { base: { content: base.content, baseBlobSha: base.baseBlobSha }, body };
}

export async function recordTestRun(vcs: VcsClient, state: RepoState, input: RunInput): Promise<WriteResult> {
  const doc = state.docs.find((d) => d.path === input.path);
  if (doc?.type !== "test") return invalid(msg("write.docNotFound"));
  const d = can("test.write", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason);
  const locked = lockReason(state, input.path);
  if (locked) return invalid(locked);
  if (input.passed === null) return invalid(msg("write.test.pickResult"));

  const prepared = await prepareRun(vcs, state, { ...input, passed: input.passed });
  if ("ok" in prepared) return prepared;
  const { base, body } = prepared;

  const id = doc.id ?? doc.type;
  const result = input.passed ? RUN_HISTORY[state.locale].pass : RUN_HISTORY[state.locale].fail;
  const message = contentT(state).t("content.testRunCommit", { id, result });
  const label = msg(input.passed ? "write.test.pass" : "write.test.fail");
  try {
    const r = await commitOrPropose(vcs, state, {
      message,
      title: message,
      files: [
        {
          path: input.path,
          content: setFields(replaceBody(base.content, body), { "x-pm-status": input.passed ? "passed" : "failed" }),
          baseBlobSha: base.baseBlobSha,
        },
      ],
    });
    if (!r.ok) {
      return r.code === "conflict" ? { ok: false, code: "conflict", message: CHANGED_FIRST_MESSAGE, links: [] } : r;
    }
    const bugLink = {
      label: msg("write.test.createBug"),
      url: bugFromTestHref(state.ref.owner, state.ref.name, input.path),
    };
    const links = input.passed ? [] : [bugLink];
    return {
      ok: true,
      message: msg("write.test.recorded", { result: label, via: viaSuffix(r) }),
      links: [...links, ...r.links],
    };
  } catch (e) {
    return toWriteError(e);
  }
}
