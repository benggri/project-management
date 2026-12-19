import type { Msg } from "@/i18n/types";
import { compareIds } from "@/lib/pm/compare";
import { LINK_FIELDS, isExternal, linkValues, resolvedLinks, type DocGraph } from "@/lib/pm/graph";
import { resolveLink, type ParsedDoc } from "@/lib/pm/okf";
import { isRetired, resolveChain, supersededByPath } from "@/lib/pm/lifecycle";
import { rolledUpStatus } from "@/lib/pm/work";

// repoPath는 이미 인코딩된 "owner/repo".
export function docHrefIn(repoPath: string, path: string): string {
  const rest = path.replace(/^docs\//, "").split("/").map(encodeURIComponent).join("/");
  return `/repos/${repoPath}/docs/${rest}`;
}

export const docHref = (owner: string, repo: string, path: string): string =>
  docHrefIn(`${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, path);

export function pathFromSegments(segments: string[]): string {
  const decoded: string[] = [];
  for (const s of segments) {
    let d: string;
    try {
      d = decodeURIComponent(s);
    } catch {
      return "";
    }
    if (d === "" || d === "." || d === ".." || d.includes("/")) return "";
    decoded.push(d);
  }
  return decoded.length === 0 ? "" : `docs/${decoded.join("/")}`;
}

export interface DocRef {
  path: string;
  id: string | null;
  title: string;
  type: string;
}

export interface DocDetail {
  doc: ParsedDoc;
  ancestors: DocRef[];
  computedStatus: string | null;
  outgoing: { field: string; links: { raw: string; target: DocRef | null }[] }[];
  incoming: { field: string; sources: DocRef[] }[];
  children: DocRef[];
  external: { label: string; url: string }[];
  warnings: Msg[];
  lifecycle: { retired: boolean; supersededBy: DocRef | null; latest: DocRef | null; replaces: DocRef[] };
}

const EXTERNAL_FIELDS = ["x-pm-issue", "x-pm-change-request"];

const refOf = (d: ParsedDoc): DocRef => ({ path: d.path, id: d.id, title: d.title ?? d.id ?? d.path, type: d.type });
const byId = (a: ParsedDoc, b: ParsedDoc) => compareIds(a.id ?? a.path, b.id ?? b.path);

function outgoingLinks(g: DocGraph, doc: ParsedDoc): DocDetail["outgoing"] {
  return (LINK_FIELDS[doc.type] ?? []).flatMap((field) => {
    const links = linkValues(doc, field)
      .filter((raw) => !isExternal(raw))
      .map((raw) => {
        const p = resolveLink(doc.path, raw);
        const target = p === null ? undefined : g.byPath.get(p);
        return { raw, target: target ? refOf(target) : null };
      });
    return links.length > 0 ? [{ field, links }] : [];
  });
}

function incomingLinks(g: DocGraph, doc: ParsedDoc): DocDetail["incoming"] {
  const incomingMap = new Map<string, ParsedDoc[]>();
  for (const d of g.docs) {
    if (d.path === doc.path) continue;
    for (const field of LINK_FIELDS[d.type] ?? []) {
      if (resolvedLinks(g, d, field).includes(doc.path)) incomingMap.set(field, [...(incomingMap.get(field) ?? []), d]);
    }
  }
  return [...incomingMap].map(([field, sources]) => ({ field, sources: [...sources].sort(byId).map(refOf) }));
}

export function buildDocDetail(g: DocGraph, path: string): DocDetail | null {
  const doc = g.byPath.get(path);
  if (!doc) return null;

  const ancestors: ParsedDoc[] = [];
  for (let p = g.parentOf(path); p; p = g.parentOf(p.path)) ancestors.unshift(p);

  const outgoing = outgoingLinks(g, doc);
  const incoming = incomingLinks(g, doc);

  const children = g.docs
    .filter((d) => g.parentOf(d.path)?.path === path)
    .sort(byId)
    .map(refOf);

  const external = EXTERNAL_FIELDS.flatMap((label) => {
    const v = doc.fields[label];
    return typeof v === "string" && /^https?:\/\//i.test(v) ? [{ label, url: v }] : [];
  });

  const retired = isRetired(doc);
  const nextPath = retired ? supersededByPath(doc) : null;
  const next = nextPath === null ? undefined : g.byPath.get(nextPath);
  const latest = retired ? resolveChain(g.byPath, doc).latest : null;
  const lifecycle = {
    retired,
    supersededBy: next ? refOf(next) : null,
    latest: latest ? refOf(latest) : null,
    replaces: g.docs
      .filter((d) => d.path !== path && isRetired(d) && supersededByPath(d) === path)
      .sort(byId)
      .map(refOf),
  };

  return {
    doc,
    ancestors: ancestors.map(refOf),
    computedStatus: doc.type === "epic" || doc.type === "story" ? rolledUpStatus(g, doc) : null,
    outgoing,
    incoming,
    children,
    external,
    warnings: g.warnings.filter((w) => w.path === path).map((w) => w.message),
    lifecycle,
  };
}
