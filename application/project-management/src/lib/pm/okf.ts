import { parse } from "yaml";
import type { RawDoc } from "@/lib/vcs/types";

export type DocType =
  | "requirement"
  | "functional-requirement"
  | "non-functional-requirement"
  | "epic"
  | "story"
  | "task"
  | "bug"
  | "ops-task"
  | "test"
  | "release"
  | "members"
  | "index";

export interface DocReview {
  changeRequestId: string;
  url: string;
  isNew: boolean;
  headSha: string;
}

export interface ParsedDoc {
  path: string;
  id: string | null;
  type: string;
  title: string | null;
  status: string | null;
  fields: Record<string, unknown>;
  body: string;
  warnings: string[];
  review?: DocReview;
}

export const STATUSES: Record<string, readonly string[]> = {
  requirement: ["draft", "accepted", "rejected"],
  "functional-requirement": ["draft", "in-review", "approved", "changes-requested"],
  "non-functional-requirement": ["draft", "in-review", "approved", "changes-requested"],
  task: ["todo", "in-progress", "review", "testing", "done"],
  "ops-task": ["todo", "in-progress", "done"],
  bug: ["open", "in-progress", "testing", "closed"],
  test: ["draft", "ready", "passed", "failed"],
  release: ["planned", "released"],
};

const ID_RE = /^(?:RELEASE-\d{4}-\d{2}-\d{2}|(?:REQ|FR|NFR|EPIC|STORY|TASK|BUG|OPS|TEST|RELEASE)-\d+)/;

export function docIdFromPath(path: string): string | null {
  const parts = path.split("/");
  const file = parts[parts.length - 1] ?? "";
  const source = file === "epic.md" || file === "story.md" ? (parts[parts.length - 2] ?? "") : file;
  return ID_RE.exec(source)?.[0] ?? null;
}

function splitFrontMatter(content: string): { yaml: string; body: string } | "unclosed" | null {
  const lines = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  if (lines[0].trimEnd() !== "---") return null;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trimEnd() === "---") {
      return { yaml: lines.slice(1, i).join("\n"), body: lines.slice(i + 1).join("\n") };
    }
  }
  return "unclosed";
}

function firstHeading(body: string): string | null {
  const m = /^# +(.+?)\s*$/m.exec(body);
  return m ? m[1] : null;
}

export function parseDocument(raw: RawDoc): ParsedDoc | null {
  const split = splitFrontMatter(raw.content);
  if (split === null) return null;

  const base = { path: raw.path, id: docIdFromPath(raw.path), title: null, status: null, fields: {} };
  const malformed = (reason: string, body: string): ParsedDoc => ({
    ...base,
    type: "unknown",
    body,
    warnings: [`front-matter 파싱 실패: ${reason}`],
  });

  if (split === "unclosed") return malformed("닫는 --- 없음", raw.content);

  let data: unknown;
  try {
    data = parse(split.yaml);
  } catch (e) {
    return malformed(e instanceof Error ? e.message.split("\n")[0] : String(e), split.body);
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return malformed("front-matter가 객체가 아님", split.body);
  }

  const fields = data as Record<string, unknown>;
  if (fields.type === undefined || fields.type === null) return null;
  if (typeof fields.type !== "string") return malformed("type이 문자열이 아님", split.body);

  const type = fields.type;
  const warnings: string[] = [];
  const rawStatus = fields["x-pm-status"];
  const status = typeof rawStatus === "string" ? rawStatus : null;
  if (rawStatus !== undefined && rawStatus !== null && status === null) {
    warnings.push("x-pm-status가 문자열이 아님");
  }
  const allowed = STATUSES[type];
  if (status !== null && allowed && !allowed.includes(status)) {
    warnings.push(`알 수 없는 status "${status}" (type: ${type})`);
  }

  const title = typeof fields.title === "string" && fields.title ? fields.title : firstHeading(split.body);

  return { path: raw.path, id: base.id, type, title, status, fields, body: split.body, warnings };
}

export function resolveLink(fromPath: string, link: string): string | null {
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(link) || link.startsWith("//")) return null;
  const target = link.split("#")[0].split("?")[0];
  if (!target) return null;

  const baseParts = target.startsWith("/") ? ["docs"] : fromPath.split("/").slice(0, -1);
  const out: string[] = [];
  for (const seg of [...baseParts, ...target.split("/")]) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(seg);
  }
  return out[0] === "docs" && out.length > 1 ? out.join("/") : null;
}
