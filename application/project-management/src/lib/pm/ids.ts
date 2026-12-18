import { docIdFromPath } from "@/lib/pm/okf";

export type IdKind = "REQ" | "FR" | "NFR" | "EPIC" | "STORY" | "TASK" | "OPS" | "BUG" | "TEST";
type RequirementKind = "REQ" | "FR" | "NFR";

const DIRS: Record<RequirementKind, string> = {
  REQ: "docs/requirements",
  FR: "docs/requirements/functional",
  NFR: "docs/requirements/non-functional",
};

export function nextDocId(kind: IdKind, paths: string[]): string {
  const re = new RegExp(`^${kind}-(\\d+)$`);
  let max = 0;
  for (const p of paths) {
    const m = re.exec(docIdFromPath(p) ?? "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${kind}-${String(max + 1).padStart(3, "0")}`;
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

export function newDocPath(kind: RequirementKind, id: string, title: string): string {
  const slug = slugify(title);
  return `${DIRS[kind]}/${id}${slug ? `-${slug}` : ""}.md`;
}

// "docs/a/b.md" → "/a/b.md" (OKF 번들 루트 기준 링크)
export function bundleLink(path: string): string {
  return `/${path.replace(/^docs\//, "")}`;
}
