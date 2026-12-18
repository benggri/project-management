import { isRequirement } from "@/lib/pm/breakdown";
import { compareIds } from "@/lib/pm/compare";
import { docHref } from "@/lib/pm/detail";
import { bundleLink, nextDocId, slugify } from "@/lib/pm/ids";
import { parseDocument } from "@/lib/pm/okf";
import { createDocument, replaceBody, setFields } from "@/lib/pm/okf-write";
import { can, type Decision } from "@/lib/pm/permissions";
import { appendRunRow, emptyRunTable, formatRunRow } from "@/lib/pm/test-run";
import type { VcsClient } from "@/lib/vcs";
import { permissionContext, validateTitleBody, type RepoState } from "./context";
import { commitOrPropose, lockReason, readForWrite } from "./direct";
import { CHANGED_FIRST_MESSAGE } from "./doc-edit";
import { INVALID_REQUEST_MESSAGE, forbidden, invalid, toWriteError, type WriteResult } from "./result";

const MAX_ATTEMPTS = 3;
const DIRECT_MESSAGE = "저장소에 반영했습니다";
const NO_REQUIREMENT = "연결 요구사항을 1개 이상 고르세요";
const NOT_READY = "준비(ready) 상태로 바꾼 뒤 기록하세요";

export interface TestFormData {
  start: { path: string; id: string; title: string } | null;
  requirements: { path: string; id: string; title: string; status: string | null }[];
  decision: Decision;
}

export const bugFromTestHref = (owner: string, repo: string, testPath: string): string =>
  `/repos/${owner}/${repo}/bugs/new?test=${encodeURIComponent(testPath)}`;

const via = (result: { message: string }) => (result.message === DIRECT_MESSAGE ? "" : ` · ${result.message}`);

export async function loadTestForm(_vcs: VcsClient, state: RepoState, startPath: string | null): Promise<TestFormData> {
  const requirements = state.docs
    .filter(isRequirement)
    .map((d) => ({ path: d.path, id: d.id ?? d.path, title: d.title ?? d.id ?? d.path, status: d.status }))
    .sort((a, b) => compareIds(a.id, b.id));
  const start = requirements.find((r) => r.path === startPath);
  return {
    start: start ? { path: start.path, id: start.id, title: start.title } : null,
    requirements,
    decision: can("test.write", permissionContext(state)),
  };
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
  if (requirements.some((p) => !state.docs.some((doc) => doc.path === p && isRequirement(doc)))) {
    return invalid(INVALID_REQUEST_MESSAGE);
  }

  const content = createDocument(
    [
      ["type", "test"],
      ["title", title],
      ["x-pm-status", "draft"],
      ["x-pm-requirements", requirements.map(bundleLink)],
    ],
    `# ${title}\n\n${body ? `${body}\n\n` : ""}${emptyRunTable()}`,
  );

  // 앞 시도에서 계획한 경로는 extraUsed로 제외된다.
  const extraUsed: string[] = [];
  let result: WriteResult | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const id = nextDocId("TEST", [...state.allDocPaths, ...extraUsed]);
    const slug = slugify(title);
    const path = `docs/test/${id}${slug ? `-${slug}` : ""}.md`;
    const message = `pm: ${id} 작성`;
    result = await commitOrPropose(vcs, state, {
      message,
      title: message,
      files: [{ path, content, baseBlobSha: null }],
    });
    if (result.ok) {
      return {
        ok: true,
        message: `${id}을(를) 만들었습니다${via(result)}`,
        links: [{ label: id, url: docHref(state.ref.owner, state.ref.name, path) }, ...result.links],
      };
    }
    if (result.code !== "conflict") return result;
    extraUsed.push(path);
  }
  return result!;
}

export async function recordTestRun(
  vcs: VcsClient,
  state: RepoState,
  input: { path: string; passed: boolean | null; memo: string; now?: Date },
): Promise<WriteResult> {
  const doc = state.docs.find((d) => d.path === input.path);
  if (!doc || doc.type !== "test") return invalid("문서를 찾을 수 없습니다");
  const d = can("test.write", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason);
  const locked = lockReason(state, input.path);
  if (locked) return invalid(locked);
  if (input.passed === null) return invalid("결과를 고르세요");

  const base = await readForWrite(vcs, state, input.path);
  if (!base) return invalid("문서를 찾을 수 없습니다");
  const parsed = parseDocument({ path: input.path, content: base.content });
  if (!parsed || !["ready", "passed", "failed"].includes(parsed.status ?? "")) return invalid(NOT_READY);
  const row = formatRunRow({ at: input.now ?? new Date(), login: state.viewer.login, passed: input.passed, memo: input.memo });
  if (typeof row !== "string") return invalid(row.error);
  const body = appendRunRow(parsed.body, row);
  if (typeof body !== "string") return invalid(body.error);

  const id = doc.id ?? doc.type;
  const label = input.passed ? "통과" : "실패";
  const message = `pm: ${id} 실행 결과 기록(${label})`;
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
    const links = input.passed ? [] : [{ label: "BUG 만들기", url: bugFromTestHref(state.ref.owner, state.ref.name, input.path) }];
    return { ok: true, message: `실행 결과를 기록했습니다(${label})${via(r)}`, links: [...links, ...r.links] };
  } catch (e) {
    return toWriteError(e);
  }
}
