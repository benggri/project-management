import { isMap, isSeq, parseDocument as parseYaml, YAMLMap, YAMLSeq } from "yaml";
import { parseMembers, ROLES, type Role } from "@/lib/pm/members";
import { parseDocument } from "@/lib/pm/okf";
import { splitFrontMatter } from "@/lib/pm/okf-write";

export const LAYERS = ["frontend", "bff", "backend", "db", "infra"] as const;

export interface EditorRow {
  login: string;
  roles: Role[];
  unknownRoles: string[];
  layers: string[];
}

export type MemberEdit =
  | { op: "update"; login: string; roles: Role[]; layers: string[] }
  | { op: "add"; login: string; roles: Role[]; layers: string[] }
  | { op: "remove"; login: string };

const KEY = "x-pm-members";
const isRole = (v: unknown): v is Role => typeof v === "string" && (ROLES as readonly string[]).includes(v);
const lower = (s: string) => s.toLowerCase();
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function readEditorRows(content: string): EditorRow[] {
  const { yaml } = splitFrontMatter(content);
  const raw = (parseYaml(yaml).toJS() as Record<string, unknown> | null)?.[KEY];
  if (!Array.isArray(raw)) return [];
  const rows: EditorRow[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) continue;
    const { login, roles, layers } = item as Record<string, unknown>;
    if (typeof login !== "string" || !login || seen.has(lower(login))) continue;
    seen.add(lower(login));
    const list = Array.isArray(roles) ? roles : [];
    rows.push({
      login,
      roles: list.filter(isRole),
      unknownRoles: list.filter((r) => !isRole(r)).map(String),
      layers: strings(layers),
    });
  }
  return rows;
}

function findIndex(seq: YAMLSeq, login: string): number {
  return seq.items.findIndex((it) => {
    if (!isMap(it)) return false;
    const v = it.get("login");
    return typeof v === "string" && v !== "" && lower(v) === lower(login);
  });
}

const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);

function setList(doc: ReturnType<typeof parseYaml>, map: YAMLMap, key: string, next: unknown[], dropWhenEmpty: boolean) {
  const node = map.get(key, true);
  const current = isSeq(node) ? (node.toJSON() as unknown[]) : [];
  if (isSeq(node) && same(current, next)) return;
  if (!isSeq(node) && next.length === 0 && (node === undefined || node === null)) return;
  if (dropWhenEmpty && next.length === 0) {
    map.delete(key);
    return;
  }
  const seq = doc.createNode(next) as YAMLSeq;
  seq.flow = isSeq(node) ? node.flow === true : true;
  map.set(key, seq);
}

export function applyMemberEdits(content: string, edits: MemberEdit[]): string {
  const { head, yaml, tail } = splitFrontMatter(content);
  const doc = parseYaml(yaml);
  let seq = doc.get(KEY, true);
  if (!isSeq(seq)) {
    if (seq !== undefined && seq !== null) throw new Error("x-pm-members가 배열이 아닙니다");
    seq = doc.createNode([]) as YAMLSeq;
    doc.set(KEY, seq);
  }
  const items = seq as YAMLSeq;

  for (const edit of edits) {
    const idx = findIndex(items, edit.login);
    if (edit.op === "remove") {
      if (idx >= 0) items.items.splice(idx, 1);
    } else if (edit.op === "add") {
      if (idx >= 0) continue;
      const entry = doc.createNode({ login: edit.login, roles: ROLES.filter((r) => edit.roles.includes(r)) }) as YAMLMap;
      (entry.get("roles", true) as unknown as YAMLSeq).flow = true;
      if (edit.layers.length) setList(doc, entry, "layers", edit.layers, true);
      items.items.push(entry);
    } else if (idx >= 0) {
      const map = items.items[idx] as YAMLMap;
      const orig = isSeq(map.get("roles", true)) ? (map.get("roles", true) as unknown as YAMLSeq).toJSON() as unknown[] : [];
      const next = [...ROLES.filter((r) => edit.roles.includes(r)), ...orig.filter((r) => !isRole(r))];
      setList(doc, map, "roles", next, false);
      setList(doc, map, "layers", edit.layers, true);
    }
  }

  let out = doc.toString({ lineWidth: 0, flowCollectionPadding: false });
  if (head.includes("\r\n")) out = out.replace(/\r?\n/g, "\r\n");
  return head + out + tail;
}

export function validateMemberEdits(before: string, after: string, edits: MemberEdit[]): string | null {
  if (after === before) return "변경 사항이 없습니다";
  if (edits.some((e) => e.op !== "remove" && !e.roles.some(isRole))) return "역할을 하나 이상 고르거나 행을 삭제하세요";
  const parsed = parseDocument({ path: "docs/members.md", content: after });
  if (!parseMembers(parsed ?? undefined).entries.some((e) => e.roles.includes("owner"))) {
    return "owner가 한 명 이상 있어야 합니다";
  }
  return null;
}
