import { msg } from "@/i18n/types";
import { assigneeCandidates } from "@/lib/pm/assignees";
import { compareIds } from "@/lib/pm/compare";
import { docHref } from "@/lib/pm/detail";
import { epicOf, storyChain } from "@/lib/pm/board";
import { buildGraph, currentLinks } from "@/lib/pm/graph";
import { bundleLink, nextDocId, slugSuffix } from "@/lib/pm/ids";
import { isRetired } from "@/lib/pm/lifecycle";
import { LAYERS } from "@/lib/pm/members-write";
import { createDocument } from "@/lib/pm/okf-write";
import { can, type Decision } from "@/lib/pm/permissions";
import { lastRunMemo } from "@/lib/pm/test-run";
import type { VcsClient } from "@/lib/vcs";
import { assigneeProblem, layerProblem, loadCandidatePool } from "./assignment";
import { contentT, permissionContext, validateTitleBody, type RepoState } from "./context";
import { commitOrPropose, directTarget, viaSuffix, withNumberRetry } from "./direct";
import { INVALID_REQUEST_MESSAGE, STORY_NOT_ON_DIRECT_BRANCH_MESSAGE, forbidden, invalid, type WriteResult } from "./result";

const NO_STORY = msg("write.bug.noStory");

export interface BugFormData {
  test: { path: string; id: string } | null;
  stories: { path: string; label: string }[];
  defaultStory: string | null;
  defaultBody: string;
  candidates: Record<string, string[]>;
  decision: Decision;
}

function testDefaults(
  g: ReturnType<typeof buildGraph>,
  test: RepoState["docs"][number],
  stories: { path: string }[],
  state: RepoState,
): { defaultStory: string | null; defaultBody: string } {
  const wanted = new Set(currentLinks(g, test, "x-pm-requirements"));
  const hit = new Set<string>();
  for (const task of g.docs) {
    if (task.type !== "task" || isRetired(task)) continue;
    if (!currentLinks(g, task, "x-pm-requirements").some((p) => wanted.has(p))) continue;
    const storyPath = storyChain(g, task).storyPath;
    if (storyPath) hit.add(storyPath);
  }
  const memo = lastRunMemo(test.body);
  const t = contentT(state);
  const note = memo ? `\n\n${t.t("content.bugLastNote", { memo })}` : "";
  return {
    defaultStory: stories.find((s) => hit.has(s.path))?.path ?? null,
    defaultBody: t.t("content.bugRelatedTest", { id: test.id ?? test.path }) + note,
  };
}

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
      const epic = epicOf(g, story);
      return { path: story.path, label: [epic, story].filter((d) => d !== null).map(named).join(" ▸ ") };
    });

  const test = state.docs.find((d) => d.path === testPath && d.type === "test" && !isRetired(d)) ?? null;
  const { defaultStory, defaultBody } = test
    ? testDefaults(g, test, stories, state)
    : { defaultStory: null, defaultBody: "" };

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
  // Story 파일이 BUG를 쓸 브랜치에 있어야 한다(열린 PR에만 있는 Story는 거부). 새 파일만 쓰므로 잠금은 보지 않는다.
  if (!(await vcs.readFile(state.ref, directTarget(state).branch, story.path))) {
    return invalid(STORY_NOT_ON_DIRECT_BRANCH_MESSAGE);
  }
  const testDoc = input.test === null ? null : state.docs.find((doc) => doc.path === input.test);
  if (input.test !== null && (testDoc?.type !== "test" || isRetired(testDoc))) {
    return invalid(INVALID_REQUEST_MESSAGE);
  }
  const bad = layerProblem(input.layer) ?? (await assigneeProblem(vcs, state, "bug", input.layer, input.assignee));
  if (bad) return invalid(bad);

  const bodySuffix = body ? `\n\n${body}` : "";
  const content = createDocument(
    [
      ["type", "bug"],
      ["title", title],
      ["x-pm-status", "open"],
      ["x-pm-layer", input.layer ?? undefined],
      ["x-pm-assignee", input.assignee ?? undefined],
      ["x-pm-tests", input.test ? [bundleLink(input.test)] : undefined],
    ],
    `# ${title}${bodySuffix}`,
  );

  const dir = story.path.slice(0, story.path.lastIndexOf("/"));
  return withNumberRetry(async (extraUsed) => {
    const id = nextDocId("BUG", [...state.allDocPaths, ...extraUsed]);
    const path = `${dir}/bug/${id}${slugSuffix(title)}.md`;
    const message = contentT(state).t("content.bugRegister", { id });
    const result = await commitOrPropose(vcs, state, { message, title: message, files: [{ path, content, baseBlobSha: null }] });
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
