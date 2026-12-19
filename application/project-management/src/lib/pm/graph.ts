import { msg, type Msg } from "@/i18n/types";
import type { ParsedDoc } from "@/lib/pm/okf";
import { resolveLink } from "@/lib/pm/okf";
import { isRetired, lifecycleWarnings, resolveChain, supersessionTarget } from "@/lib/pm/lifecycle";
import { LINK_FIELDS, linkValues } from "@/lib/pm/links";
import { reviewBadge } from "@/lib/pm/review";

export { LINK_FIELDS, linkValues };

export interface DocGraph {
  docs: ParsedDoc[];
  byPath: Map<string, ParsedDoc>;
  byId: Map<string, ParsedDoc>;
  parentOf(path: string): ParsedDoc | null;
  warnings: { path: string; message: Msg }[];
  latestOf(path: string): ParsedDoc | null;
  isCurrent(path: string): boolean;
}

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

// release의 태그 조회 대상. x-pm-repo가 없거나 형식이 잘못되면 defaultRepo를 사용한다.
export function releaseTarget(
  doc: ParsedDoc,
  defaultRepo: string,
): { repo: string; tag: string | null; warning: Msg | null } {
  const rawTag = doc.fields["x-pm-tag"];
  const tag = typeof rawTag === "string" && rawTag ? rawTag : null;
  const rawRepo = doc.fields["x-pm-repo"];
  if (rawRepo === undefined || rawRepo === null) return { repo: defaultRepo, tag, warning: null };
  if (typeof rawRepo === "string" && REPO_RE.test(rawRepo)) return { repo: rawRepo, tag, warning: null };
  const value = typeof rawRepo === "string" ? rawRepo : JSON.stringify(rawRepo);
  return { repo: defaultRepo, tag, warning: msg("pm.warn.repoFormat", { value }) };
}

export const tagKey = (repo: string, tag: string) => `${repo.toLowerCase()}#${tag}`;

export interface TraceRow {
  requirement: ParsedDoc;
  req: ParsedDoc | null;
  approved: boolean;
  tasks: { total: number; done: number };
  tests: { total: number; passed: number; failed: number };
  releases: { id: string; tag: string | null; tagExists: boolean | null }[];
  retired: boolean;
  // 폐기된 행에만 채운다. 체인 끝에 현재 문서가 없으면 null이다.
  latest?: ParsedDoc | null;
  // 폐기된 행에만 채운다. superseded_by가 실제 문서를 가리키면 true(상세 배너와 같은 기준).
  superseded?: boolean;
}

export interface Summary {
  req: number;
  reqDraft: number;
  reqRejected: number;
  staleApproved: number;
  fr: number;
  nfr: number;
  approved: number;
  tasks: number;
  testsPassed: number;
  testsTotal: number;
  released: number;
}

const isRequirement = (d: ParsedDoc) =>
  d.type === "functional-requirement" || d.type === "non-functional-requirement";
export const isExternal = (link: string) => /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(link) || link.startsWith("//");

// 그래프에 존재하는 링크 대상 경로만 반환한다.
export function resolvedLinks(g: DocGraph, doc: ParsedDoc, field: string): string[] {
  return linkValues(doc, field).flatMap((link) => {
    const p = resolveLink(doc.path, link);
    return p !== null && g.byPath.has(p) ? [p] : [];
  });
}

// 링크 대상을 최신 문서 경로로 바꾼다. 최신이 없는 폐기 문서는 빠지고 중복은 제거된다.
export function currentLinks(g: DocGraph, doc: ParsedDoc, field: string): string[] {
  const out = new Set<string>();
  for (const p of resolvedLinks(g, doc, field)) {
    const latest = g.latestOf(p);
    if (latest) out.add(latest.path);
  }
  return [...out];
}

function brokenLinks(d: ParsedDoc, field: string, byPath: Map<string, ParsedDoc>): DocGraph["warnings"] {
  return linkValues(d, field)
    .filter((link) => !isExternal(link))
    .filter((link) => {
      const p = resolveLink(d.path, link);
      return p === null || !byPath.has(p);
    })
    .map((link) => ({ path: d.path, message: msg("pm.warn.brokenLink", { link }) }));
}

function docWarnings(d: ParsedDoc, byPath: Map<string, ParsedDoc>): DocGraph["warnings"] {
  const out: DocGraph["warnings"] = [];
  if (d.type === "release") {
    const { warning } = releaseTarget(d, "");
    if (warning) out.push({ path: d.path, message: warning });
  }
  for (const message of d.warnings) out.push({ path: d.path, message });
  for (const field of [...(LINK_FIELDS[d.type] ?? []), "superseded_by"]) out.push(...brokenLinks(d, field, byPath));
  return out;
}

export function buildGraph(docs: ParsedDoc[]): DocGraph {
  const byPath = new Map(docs.map((d) => [d.path, d]));
  const byId = new Map<string, ParsedDoc>();
  const warnings: DocGraph["warnings"] = [];
  for (const d of docs) {
    if (!d.id) continue;
    const first = byId.get(d.id);
    if (first) {
      warnings.push({
        path: d.path,
        message: msg("pm.warn.duplicateId", { id: d.id, first: first.path, path: d.path }),
      });
    } else byId.set(d.id, d);
  }

  for (const d of docs) warnings.push(...docWarnings(d, byPath));
  warnings.push(...lifecycleWarnings(docs, byPath));

  const latestCache = new Map<string, ParsedDoc | null>();
  const latestOf = (path: string): ParsedDoc | null => {
    const doc = byPath.get(path);
    if (!doc) return null;
    if (!isRetired(doc)) return doc;
    if (!latestCache.has(path)) latestCache.set(path, resolveChain(byPath, doc).latest);
    return latestCache.get(path)!;
  };
  const isCurrent = (path: string) => {
    const doc = byPath.get(path);
    return !!doc && !isRetired(doc);
  };

  const parentOf = (path: string): ParsedDoc | null => {
    const parts = path.split("/");
    const file = parts.pop();
    if (file === "epic.md" || file === "story.md") parts.pop();
    while (parts.length > 0) {
      const dir = parts.join("/");
      const hit = byPath.get(`${dir}/story.md`) ?? byPath.get(`${dir}/epic.md`);
      if (hit) return hit;
      parts.pop();
    }
    return null;
  };

  return { docs, byPath, byId, parentOf, warnings, latestOf, isCurrent };
}

export function buildTraceRows(
  g: DocGraph,
  tagExists: Record<string, boolean | null>,
  defaultRepo: string,
): TraceRow[] {
  const linkedTo = new Map<string, ParsedDoc[]>();
  for (const d of g.docs) {
    if (d.type !== "task" && d.type !== "test" && d.type !== "release") continue;
    if (isRetired(d)) continue;
    for (const p of currentLinks(g, d, "x-pm-requirements")) {
      linkedTo.set(p, [...(linkedTo.get(p) ?? []), d]);
    }
  }

  return g.docs.filter(isRequirement).map((requirement) => {
    const linked = linkedTo.get(requirement.path) ?? [];
    const tasks = linked.filter((d) => d.type === "task");
    const tests = linked.filter((d) => d.type === "test");
    const reqPath = currentLinks(g, requirement, "x-pm-requirement")[0];
    const retired = isRetired(requirement);
    return {
      requirement,
      req: reqPath ? (g.byPath.get(reqPath) ?? null) : null,
      approved: requirement.status === "approved",
      tasks: { total: tasks.length, done: tasks.filter((t) => t.status === "done").length },
      tests: {
        total: tests.length,
        passed: tests.filter((t) => t.status === "passed").length,
        failed: tests.filter((t) => t.status === "failed").length,
      },
      releases: linked
        .filter((d) => d.type === "release")
        .map((d) => {
          const { repo, tag } = releaseTarget(d, defaultRepo);
          return {
            id: d.id ?? d.path,
            tag,
            tagExists: tag === null ? null : (tagExists[tagKey(repo, tag)] ?? null),
          };
        }),
      retired,
      ...(retired
        ? { latest: g.latestOf(requirement.path), superseded: supersessionTarget(g.byPath, requirement) !== undefined }
        : {}),
    };
  });
}

// 수락됐지만 아직 FR/NFR로 분리되지 않은 REQ. 추적표는 FR/NFR 단위라 별도 목록으로 보여준다.
export function unsplitReqs(g: DocGraph): { id: string; title: string; path: string }[] {
  const split = new Set<string>();
  for (const d of g.docs) {
    if (!isRequirement(d) || isRetired(d)) continue;
    for (const p of currentLinks(g, d, "x-pm-requirement")) split.add(p);
  }
  return g.docs.flatMap((d) =>
    d.type === "requirement" && !isRetired(d) && d.status === "accepted" && d.id && !split.has(d.path)
      ? [{ id: d.id, title: d.title ?? d.id, path: d.path }]
      : [],
  );
}

export function summarize(g: DocGraph): Summary {
  const live = g.docs.filter((d) => !isRetired(d));
  const count = (pred: (d: ParsedDoc) => boolean) => live.filter(pred).length;
  const tests = live.filter((d) => d.type === "test");
  return {
    req: count((d) => d.type === "requirement" && d.status !== "rejected"),
    reqDraft: count((d) => d.type === "requirement" && d.status === "draft"),
    reqRejected: count((d) => d.type === "requirement" && d.status === "rejected"),
    staleApproved: count((d) => isRequirement(d) && reviewBadge(d) === "approval-stale"),
    fr: count((d) => d.type === "functional-requirement"),
    nfr: count((d) => d.type === "non-functional-requirement"),
    approved: count((d) => isRequirement(d) && d.status === "approved"),
    tasks: count((d) => d.type === "task"),
    testsPassed: tests.filter((d) => d.status === "passed").length,
    testsTotal: tests.length,
    released: count((d) => d.type === "release" && d.status === "released"),
  };
}
