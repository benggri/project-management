import { msg } from "@/i18n/types";
import { isApprovedMerged } from "@/lib/pm/breakdown";
import { compareIds } from "@/lib/pm/compare";
import { docHref } from "@/lib/pm/detail";
import { buildGraph, currentLinks } from "@/lib/pm/graph";
import { isRetired } from "@/lib/pm/lifecycle";
import { bundleLink } from "@/lib/pm/ids";
import { kstIso, createDocument } from "@/lib/pm/okf-write";
import { can, type Decision } from "@/lib/pm/permissions";
import { isValidDate, isValidRepoName, isValidTagName, releasePath } from "@/lib/pm/release";
import type { VcsClient } from "@/lib/vcs";
import { contentT, permissionContext, validateTitleBody, type RepoState } from "./context";
import { commitOrPropose, viaSuffix } from "./direct";
import { forbidden, invalid, type WriteResult } from "./result";

const BAD_DATE = msg("write.release.badDate");
const BAD_TAG = msg("write.release.badTag");
const BAD_REPO = msg("write.release.badRepo");
const NO_REQUIREMENT = msg("write.release.noRequirement");
const SAME_DATE = msg("write.release.sameDate");
const BAD_TASK = msg("write.release.badTask");

export interface ReleaseFormData {
  today: string;
  requirements: { path: string; id: string; title: string }[];
  tasks: { path: string; id: string; title: string; requirements: string[] }[];
  decision: Decision;
}


export function loadReleaseForm(_vcs: VcsClient, state: RepoState): Promise<ReleaseFormData> {
  const g = buildGraph(state.docs);
  const requirements = state.docs
    .filter(isApprovedMerged)
    .map((d) => ({ path: d.path, id: d.id ?? d.path, title: d.title ?? d.id ?? d.path }))
    .sort((a, b) => compareIds(a.id, b.id));
  const tasks = g.docs
    .filter((d) => d.type === "task" && !isRetired(d))
    .map((d) => ({
      path: d.path,
      id: d.id ?? d.path,
      title: d.title ?? d.id ?? d.path,
      requirements: currentLinks(g, d, "x-pm-requirements"),
    }))
    .sort((a, b) => compareIds(a.id, b.id));
  return Promise.resolve({
    today: kstIso(new Date()).slice(0, 10),
    requirements,
    tasks,
    decision: can("release.write", permissionContext(state)),
  });
}

export async function createRelease(
  vcs: VcsClient,
  state: RepoState,
  input: { date: string; title: string; tag: string; repo: string; requirements: string[]; tasks: string[]; body: string },
): Promise<WriteResult> {
  const d = can("release.write", permissionContext(state));
  if (!d.allowed) return forbidden(d.reason);
  const date = input.date.trim();
  if (!isValidDate(date)) return invalid(BAD_DATE);
  const title = input.title.trim();
  const problem = validateTitleBody(title, "");
  if (problem) return invalid(problem);
  const tag = input.tag.trim();
  if (!isValidTagName(tag)) return invalid(BAD_TAG);
  const repo = input.repo.trim();
  if (repo !== "" && !isValidRepoName(repo)) return invalid(BAD_REPO);
  const requirements = [...new Set(input.requirements)];
  if (requirements.length === 0 || requirements.some((p) => !state.docs.some((doc) => doc.path === p && isApprovedMerged(doc)))) {
    return invalid(NO_REQUIREMENT);
  }
  const tasks = [...new Set(input.tasks)];
  if (tasks.some((p) => {
    const doc = state.docs.find((x) => x.path === p);
    return doc?.type !== "task" || isRetired(doc);
  })) {
    return invalid(BAD_TASK);
  }
  const body = input.body.trim();
  const bodyProblem = validateTitleBody(title, body);
  if (bodyProblem) return invalid(bodyProblem);
  const path = releasePath(date);
  if (state.allDocPaths.includes(path)) return invalid(SAME_DATE);

  const bodySuffix = body ? `\n\n${body}` : "";
  const content = createDocument(
    [
      ["type", "release"],
      ["title", title],
      ["x-pm-status", "planned"],
      ["x-pm-tag", tag],
      ["x-pm-repo", repo || undefined],
      ["x-pm-requirements", requirements.map(bundleLink)],
      ["x-pm-tasks", tasks.length > 0 ? tasks.map(bundleLink) : undefined],
    ],
    `# ${title}${bodySuffix}`,
  );
  const id = `RELEASE-${date}`;
  const message = contentT(state).t("content.createDoc", { id });
  const result = await commitOrPropose(vcs, state, { message, title: message, files: [{ path, content, baseBlobSha: null }] });
  if (result.ok) {
    return {
      ok: true,
      message: msg("write.createdVia", { id, via: viaSuffix(result) }),
      links: [{ label: id, url: docHref(state.ref.owner, state.ref.name, path) }, ...result.links],
    };
  }
  return result.code === "conflict" ? { ...result, message: SAME_DATE } : result;
}
