import { stripTrailing } from "@/lib/strings";
import { createHash } from "node:crypto";
import { Document, parseDocument } from "yaml";
import { msg, type Msg } from "@/i18n/types";

const FM_RE = /^(\uFEFF?---[ \t]*\r?\n)([\s\S]*?)(^---[ \t]*(?:\r?\n|$))/m;

export class FrontMatterError extends Error {
  constructor(readonly detail: Msg) {
    super(detail.key);
  }
}

export function splitFrontMatter(content: string): { head: string; yaml: string; tail: string } {
  const m = FM_RE.exec(content);
  if (m?.index !== 0) throw new FrontMatterError(msg("pm.frontMatter.missing"));
  return { head: m[1], yaml: m[2], tail: content.slice(m[0].length - m[3].length) };
}

export function setFields(content: string, patch: Record<string, unknown>): string {
  const { head, yaml, tail } = splitFrontMatter(content);
  const doc = parseDocument(yaml);
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) doc.delete(key);
    else doc.set(key, value);
  }
  let out = doc.toString({ lineWidth: 0 });
  if (head.includes("\r\n")) out = out.replace(/\r?\n/g, "\r\n");
  return head + out + tail;
}

export function replaceBody(content: string, body: string): string {
  const { head, yaml, tail } = splitFrontMatter(content);
  const closing = /^---[ \t]*(?:\r?\n|$)/.exec(tail)?.[0] ?? "---\n";
  return head + yaml + closing + body;
}

export function createDocument(fields: [string, unknown][], body: string): string {
  const doc = new Document();
  for (const [key, value] of fields) if (value !== undefined) doc.set(key, value);
  return `---\n${fields.length ? doc.toString({ lineWidth: 0 }) : ""}---\n\n${stripTrailing(body, "\n")}\n`;
}

export function bodyHash(body: string): string {
  const normalized = body.replace(/\r\n/g, "\n").trim();
  return "sha256:" + createHash("sha256").update(normalized).digest("hex");
}

export function kstIso(date: Date): string {
  return new Date(date.getTime() + 9 * 3_600_000).toISOString().slice(0, 19) + "+09:00";
}
