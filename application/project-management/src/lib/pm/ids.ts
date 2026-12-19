import { docIdFromPath } from "@/lib/pm/okf";

export type IdKind = "REQ" | "FR" | "NFR" | "EPIC" | "STORY" | "TASK" | "OPS" | "BUG" | "TEST";
type RequirementKind = "REQ" | "FR" | "NFR";

const DIRS: Record<RequirementKind, string> = {
  REQ: "docs/requirements",
  FR: "docs/requirements/functional",
  NFR: "docs/requirements/non-functional",
};

export function nextDocId(kind: IdKind, paths: string[]): string {
  const re = new RegExp(String.raw`^${kind}-(\d+)$`);
  let max = 0;
  for (const p of paths) {
    const m = re.exec(docIdFromPath(p) ?? "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${kind}-${String(max + 1).padStart(3, "0")}`;
}

function trimDashes(text: string, start: boolean, end: boolean): string {
  let from = 0;
  let to = text.length;
  while (start && from < to && text[from] === "-") from++;
  while (end && to > from && text[to - 1] === "-") to--;
  return text.slice(from, to);
}

export function slugify(title: string): string {
  const dashed = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return trimDashes(trimDashes(dashed, true, true).slice(0, 40), false, true);
}

// "-slug" 또는 빈 문자열(제목에서 slug가 안 나오면).
export function slugSuffix(title: string): string {
  const slug = slugify(title);
  return slug ? `-${slug}` : "";
}

export function newDocPath(kind: RequirementKind, id: string, title: string): string {
  return `${DIRS[kind]}/${id}${slugSuffix(title)}.md`;
}

// "docs/a/b.md" → "/a/b.md" (OKF 번들 루트 기준 링크)
export function bundleLink(path: string): string {
  return `/${path.startsWith("docs/") ? path.slice("docs/".length) : path}`;
}
