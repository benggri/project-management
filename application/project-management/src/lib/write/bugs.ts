import { assigneeCandidates } from "@/lib/pm/assignees";
import { compareIds } from "@/lib/pm/compare";
import { docHref } from "@/lib/pm/detail";
import { buildGraph, resolvedLinks } from "@/lib/pm/graph";
import { bundleLink, nextDocId, slugify } from "@/lib/pm/ids";
import { LAYERS } from "@/lib/pm/members-write";
import { createDocument } from "@/lib/pm/okf-write";
import { can, type Decision } from "@/lib/pm/permissions";
import { lastRunMemo } from "@/lib/pm/test-run";
import type { VcsClient } from "@/lib/vcs";
import { loadCandidatePool } from "./breakdown";
import { permissionContext, validateTitleBody, type RepoState } from "./context";
import { commitOrPropose } from "./direct";
import { INVALID_REQUEST_MESSAGE, forbidden, invalid, type WriteResult } from "./result";

const MAX_ATTEMPTS = 3;
const DIRECT_MESSAGE = "저장소에 반영했습니다";
const NO_STORY = "Story를 선택하세요";

export interface BugFormData {
  test: { path: string; id: string } | null;
  stories: { path: string; label: string }[];
  defaultStory: string | null;
  defaultBody: string;
  candidates: Record<string, string[]>;
  decision: Decision;
}

const via = (result: { message: string }) => (result.message === DIRECT_MESSAGE ? "" : ` · ${result.message}`);

export async function loadBugForm(vcs: VcsClient, state: RepoState, testPath: string | null): Promise<BugFormData> {
  const g = buildGraph(state.docs);
  const named = (d: { id: string | null; title: string | null; path: string }) => {
    const id = d.id ?? d.path;
    return d.title && d.title !== id ? `${id} ${d.title}` : id;
  };
  const stories = g.docs
    .filter((d) => d.type === "story")
    .sort((a, b) => compareIds(a.id ?? a.path, b.id ?? b.path))
    .map((story) => {
      let epic = null;
      for (let p = g.parentOf(story.path); p && !epic; p = g.parentOf(p.path)) if (p.type === "epic") epic = p;
      return { path: story.path, label: [epic, story].filter((d) => d !== null).map(named).join(" ▸ ") };
    });

  const test = state.docs.find((d) => d.path === testPath && d.type === "test") ?? null;
  let defaultStory: string | null = null;
  let defaultBody = "";
  if (test) {
    const wanted = new Set(resolvedLinks(g, test, "x-pm-requirements"));
    const hit = new Set<string>();
    for (const task of g.docs) {
      if (task.type !== "task") continue;
      if (!resolvedLinks(g, task, "x-pm-requirements").some((p) => wanted.has(p))) continue;
      const story = g.parentOf(task.path);
      for (let p = story; p; p = g.parentOf(p.path)) {
        if (p.type === "story") {
          hit.add(p.path);
          break;
        }
      }
    }
    defaultStory = stories.find((s) => hit.has(s.path))?.path ?? null;
    const memo = lastRunMemo(test.body);
    defaultBody = `관련 TEST: ${test.id ?? test.path}${memo ? `\n\n마지막 실행 메모: ${memo}` : ""}`;
  }

  const { entries, collaborators } = await loadCandidatePool(vcs, state);
  const candidates: Record<string, string[]> = { "": assigneeCandidates(entries, collaborators, "bug", null) };
  for (const layer of LAYERS) candidates[layer] = assigneeCandidates(entries, collaborators, "bug", layer);
  return {
    test: test ? { path: test.path, id: test.id ?? test.path } : null,
    stories,
    defaultStory,
    defaultBody,
    candidates,
    decision: can("bug.create", permissionContext(state)),
  };
}

export async function createBug(
  vcs: VcsClient,
  state: RepoState,
  input: { title: string; story: string; layer: string | null; assignee: string | null; body: string; test: string | null },
): Promise<WriteResult> {
  const d = can("bug.create", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason);
  const title = input.title.trim();
  const body = input.body.trim();
  const problem = validateTitleBody(title, body);
  if (problem) return invalid(problem);
  const story = state.docs.find((doc) => doc.path === input.story);
  if (story?.type !== "story") return invalid(NO_STORY);
  if (input.test !== null && state.docs.find((doc) => doc.path === input.test)?.type !== "test") {
    return invalid(INVALID_REQUEST_MESSAGE);
  }
  if (input.layer !== null && !(LAYERS as readonly string[]).includes(input.layer)) return invalid("레이어를 확인하세요");
  if (input.assignee !== null) {
    const { entries, collaborators } = await loadCandidatePool(vcs, state);
    if (!assigneeCandidates(entries, collaborators, "bug", input.layer).includes(input.assignee)) {
      return invalid("담당자를 후보에서 고르세요");
    }
  }

  const content = createDocument(
    [
      ["type", "bug"],
      ["title", title],
      ["x-pm-status", "open"],
      ["x-pm-layer", input.layer ?? undefined],
      ["x-pm-assignee", input.assignee ?? undefined],
      ["x-pm-tests", input.test ? [bundleLink(input.test)] : undefined],
    ],
    `# ${title}${body ? `\n\n${body}` : ""}`,
  );

  const dir = story.path.slice(0, story.path.lastIndexOf("/"));
  // 앞 시도에서 계획한 경로는 extraUsed로 제외된다.
  const extraUsed: string[] = [];
  let result: WriteResult | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const id = nextDocId("BUG", [...state.allDocPaths, ...extraUsed]);
    const slug = slugify(title);
    const path = `${dir}/bug/${id}${slug ? `-${slug}` : ""}.md`;
    const message = `pm: ${id} 등록`;
    result = await commitOrPropose(vcs, state, { message, title: message, files: [{ path, content, baseBlobSha: null }] });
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
