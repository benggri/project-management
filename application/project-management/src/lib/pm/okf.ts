import { parse } from "yaml";
import { msg, type Msg } from "@/i18n/types";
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
  warnings: Msg[];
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
  const file = parts.at(-1) ?? "";
  const source = file === "epic.md" || file === "story.md" ? (parts.at(-2) ?? "") : file;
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
  const line = body.split("\n").find((l) => l.startsWith("# ") && l.length > 2);
  return line ? line.slice(2).trim() : null;
}

export function parseDocument(raw: RawDoc): ParsedDoc | null {
  const split = splitFrontMatter(raw.content);
  if (split === null) return null;

  const base = { path: raw.path, id: docIdFromPath(raw.path), title: null, status: null, fields: {} };
  const malformed = (reason: Msg | string, body: string): ParsedDoc => ({
    ...base,
    type: "unknown",
    body,
    warnings: [msg("pm.warn.malformed", { reason })],
  });

  if (split === "unclosed") return malformed(msg("pm.warn.unclosed"), raw.content);

  let data: unknown;
  try {
    data = parse(split.yaml);
  } catch (e) {
    return malformed(e instanceof Error ? e.message.split("\n")[0] : String(e), split.body);
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return malformed(msg("pm.warn.notObject"), split.body);
  }

  const fields = data as Record<string, unknown>;
  if (fields.type === undefined || fields.type === null) return null;
  if (typeof fields.type !== "string") return malformed(msg("pm.warn.typeNotString"), split.body);

  const type = fields.type;
  const warnings: Msg[] = [];
  const rawStatus = fields["x-pm-status"];
  const status = typeof rawStatus === "string" ? rawStatus : null;
  if (rawStatus !== undefined && rawStatus !== null && status === null) {
    warnings.push(msg("pm.warn.statusNotString"));
  }
  const allowed = STATUSES[type];
  if (status !== null && allowed && !allowed.includes(status)) {
    warnings.push(msg("pm.warn.unknownStatus", { status, type }));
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
