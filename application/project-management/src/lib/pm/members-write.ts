import { isMap, isScalar, isSeq, parseDocument as parseYaml, stringify, type Scalar, type YAMLMap, type YAMLSeq } from "yaml";
import { msg, type Msg } from "@/i18n/types";
import { parseMembers, ROLES, type Role } from "@/lib/pm/members";
import { parseDocument } from "@/lib/pm/okf";
import { FrontMatterError, splitFrontMatter } from "@/lib/pm/okf-write";

export const MEMBERS_UNPARSABLE_MESSAGE: Msg = msg("pm.members.unparsable");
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

type Range = [number, number, number];
type Pair = { key: unknown; value: unknown };

const rng = (n: unknown): Range => {
  const r = (n as { range?: Range | null } | null)?.range;
  if (!r) throw new FrontMatterError(msg("pm.frontMatter.positionNotFound"));
  return r;
};
const lineStart = (s: string, i: number) => s.lastIndexOf("\n", i - 1) + 1;
const lineEndAfter = (s: string, i: number) => {
  const n = s.indexOf("\n", i);
  return n < 0 ? s.length : n + 1;
};
const trimBack = (s: string, i: number) => {
  while (i > 0 && /\s/.test(s[i - 1])) i--;
  return i;
};
const splice = (s: string, a: number, b: number, t: string) => s.slice(0, a) + t + s.slice(b);
// flow 목록 안에서도 한 값으로 남도록, 구분자·따옴표·공백·개행이 있으면 JSON 방식 큰따옴표로 쓴다.
const fmt = (v: string) => (/[,[\]{}#:"'\s]/.test(v) ? JSON.stringify(v) : stringify(v).trimEnd());
const isStr = (n: unknown): n is Scalar<string> => isScalar(n) && typeof n.value === "string";

function insertLinesAfter(s: string, endOfLine: number, lines: string[], eol: string): string {
  if (endOfLine > 0 && s[endOfLine - 1] === "\n") return splice(s, endOfLine, endOfLine, lines.map((l) => l + eol).join(""));
  return s + eol + lines.join(eol);
}

function parseYamlDoc(yaml: string) {
  const doc = parseYaml(yaml);
  if (doc.errors.length) {
    throw new FrontMatterError(msg("pm.frontMatter.yamlUnparsable", { reason: doc.errors[0].message.split("\n")[0] }));
  }
  if (doc.contents !== null && !isMap(doc.contents)) throw new FrontMatterError(msg("pm.frontMatter.notObject"));
  return doc;
}

function findIndex(seq: YAMLSeq, login: string): number {
  return seq.items.findIndex((it) => {
    if (!isMap(it)) return false;
    const v = it.get("login");
    return typeof v === "string" && v !== "" && lower(v) === lower(login);
  });
}

const findPair = (map: YAMLMap, key: string) =>
  (map.items as Pair[]).findIndex((p) => isScalar(p.key) && p.key.value === key);

function dashBefore(s: string, nodeStart: number): number {
  let j = nodeStart - 1;
  while (j >= 0 && /\s/.test(s[j])) j--;
  return j;
}

function replaceFlowList(s: string, node: YAMLSeq, key: string, dropped: unknown[], toAdd: string[]): string {
  const [a, b] = rng(node);
  if (/(^|\s)#/.test(s.slice(a, b))) throw new FrontMatterError(msg("pm.frontMatter.listComment", { key }));
  const parts = node.items
    .filter((it) => !dropped.includes(it))
    .map((it) => s.slice(rng(it)[0], rng(it)[1]))
    .concat(toAdd.map(fmt));
  const pad = s.slice(a, b).startsWith("[ ") ? " " : "";
  return splice(s, a, b, parts.length ? `[${pad}${parts.join(", ")}${pad}]` : "[]");
}

function editBlockList(s: string, eol: string, node: YAMLSeq, dropped: unknown[], toAdd: string[]): string {
  let out = s;
  const last = node.items.at(-1);
  if (toAdd.length && last) {
    const dash = dashBefore(s, rng(last)[0]);
    const pre = s.slice(lineStart(s, dash), dash);
    out = insertLinesAfter(out, lineEndAfter(s, trimBack(s, rng(last)[1])), toAdd.map((v) => `${pre}- ${fmt(v)}`), eol);
  }
  for (const it of [...dropped].reverse()) {
    const dash = dashBefore(s, rng(it)[0]);
    out = splice(out, lineStart(s, dash), lineEndAfter(s, trimBack(s, rng(it)[1])), "");
  }
  return out;
}

function setExistingList(
  s: string,
  eol: string,
  node: YAMLSeq,
  key: string,
  desired: string[],
  isKnown: (v: string) => boolean,
): string {
  const knownItem = (it: unknown): it is Scalar<string> => isStr(it) && isKnown(it.value);
  const have = new Set(node.items.filter(knownItem).map((it) => it.value));
  const want = new Set(desired);
  if (want.size === have.size && [...want].every((v) => have.has(v))) return s;
  const toAdd = desired.filter((v) => !have.has(v));
  const dropped = node.items.filter((it) => knownItem(it) && !want.has(it.value));
  return node.flow ? replaceFlowList(s, node, key, dropped, toAdd) : editBlockList(s, eol, node, dropped, toAdd);
}

function setList(s: string, eol: string, map: YAMLMap, key: string, desired: string[], isKnown: (v: string) => boolean): string {
  const idx = findPair(map, key);
  const pair = idx >= 0 ? (map.items[idx] as Pair) : undefined;
  const node = pair?.value;
  const text = `[${desired.map(fmt).join(", ")}]`;

  if (isSeq(node)) return setExistingList(s, eol, node, key, desired, isKnown);
  if (pair && node && rng(node)[1] > rng(node)[0]) return splice(s, rng(node)[0], rng(node)[1], text);
  if (pair) {
    const colon = s.indexOf(":", rng(pair.key)[1]);
    return splice(s, colon + 1, colon + 1, ` ${text}`);
  }
  if (map.flow) throw new FrontMatterError(msg("pm.frontMatter.flowItemKey"));
  const first = rng((map.items[0] as Pair).key)[0];
  const col = first - lineStart(s, first);
  return insertLinesAfter(s, lineEndAfter(s, trimBack(s, rng(map)[1])), [`${" ".repeat(col)}${key}: ${text}`], eol);
}

function deleteKey(s: string, map: YAMLMap, key: string): string {
  const idx = findPair(map, key);
  if (idx < 0) return s;
  const pair = map.items[idx] as Pair;
  const kStart = rng(pair.key)[0];
  const valueEnd = pair.value && rng(pair.value)[1] > rng(pair.value)[0] ? rng(pair.value)[1] : s.indexOf(":", rng(pair.key)[1]) + 1;
  const ls = lineStart(s, kStart);
  if (/^\s*$/.test(s.slice(ls, kStart))) return splice(s, ls, lineEndAfter(s, trimBack(s, valueEnd)), "");
  const next = map.items[idx + 1] as Pair | undefined;
  if (!next) throw new FrontMatterError(msg("pm.frontMatter.itemKeyDelete"));
  return splice(s, kStart, rng(next.key)[0], "");
}

function layersHaveValue(map: YAMLMap): boolean {
  const idx = findPair(map, "layers");
  if (idx < 0) return false;
  const node = (map.items[idx] as Pair).value;
  if (isSeq(node)) return node.items.some(isStr);
  return node !== null && node !== undefined && rng(node)[1] > rng(node)[0];
}

function rootSeq(doc: ReturnType<typeof parseYamlDoc>): { map: YAMLMap | null; node: unknown; pairIdx: number } {
  const map = isMap(doc.contents) ? doc.contents : null;
  const pairIdx = map ? findPair(map, KEY) : -1;
  return { map, node: map && pairIdx >= 0 ? (map.items[pairIdx] as Pair).value : undefined, pairIdx };
}

function removeMember(s: string, seq: YAMLSeq | null, idx: number): string {
  if (!seq || idx < 0) return s;
  if (seq.flow) throw new FrontMatterError(msg("pm.frontMatter.flowMembers"));
  const item = seq.items[idx];
  const dash = dashBefore(s, rng(item)[0]);
  return splice(s, lineStart(s, dash), lineEndAfter(s, trimBack(s, rng(item)[1])), "");
}

function updateMember(
  s: string,
  eol: string,
  edit: Exclude<MemberEdit, { op: "remove" }>,
  seq: YAMLSeq | null,
  idx: number,
): string {
  if (!seq || idx < 0) return s;
  const roles = ROLES.filter((r) => edit.roles.includes(r)) as string[];
  let out = setList(s, eol, seq.items[idx] as YAMLMap, "roles", roles, isRole);
  const map2 = () => {
    const again = rootSeq(parseYamlDoc(out)).node as YAMLSeq;
    return again.items[idx] as YAMLMap;
  };
  const layers = [...new Set(edit.layers)];
  if (layers.length > 0) return setList(out, eol, map2(), "layers", layers, () => true);
  if (layersHaveValue(map2())) out = deleteKey(out, map2(), "layers");
  return out;
}

function addToSeq(s: string, eol: string, seq: YAMLSeq, lines: (pre: string) => string[]): string {
  if (seq.flow && seq.items.length) throw new FrontMatterError(msg("pm.frontMatter.flowMembers"));
  if (!seq.flow) {
    const last = seq.items.at(-1)!;
    const dash = dashBefore(s, rng(last)[0]);
    const pre = s.slice(lineStart(s, dash), dash);
    return insertLinesAfter(s, lineEndAfter(s, trimBack(s, rng(last)[1])), lines(pre), eol);
  }
  const [a, b] = rng(seq);
  let from = a;
  while (from > 0 && /[ \t]/.test(s[from - 1])) from--;
  const cleared = splice(s, from, b, "");
  return insertLinesAfter(cleared, lineEndAfter(cleared, from), lines("  "), eol);
}

function applyOne(s: string, edit: MemberEdit, eol: string): string {
  const doc = parseYamlDoc(s);
  const { map: root, node, pairIdx } = rootSeq(doc);
  const seq = isSeq(node) ? node : null;
  if (node && !seq && !(isScalar(node) && node.value === null)) {
    throw new FrontMatterError(msg("pm.frontMatter.membersNotArray"));
  }
  const idx = seq ? findIndex(seq, edit.login) : -1;

  if (edit.op === "remove") return removeMember(s, seq, idx);
  if (edit.op === "update") return updateMember(s, eol, edit, seq, idx);

  if (idx >= 0) return s;
  const roles = ROLES.filter((r) => edit.roles.includes(r));
  const layers = [...new Set(edit.layers)];
  const lines = (pre: string) => [
    `${pre}- login: ${fmt(edit.login)}`,
    `${pre}  roles: [${roles.join(", ")}]`,
    ...(layers.length ? [`${pre}  layers: [${layers.map(fmt).join(", ")}]`] : []),
  ];
  if (seq) return addToSeq(s, eol, seq, lines);
  if (root && pairIdx >= 0) {
    const pair = root.items[pairIdx] as Pair;
    const colon = s.indexOf(":", rng(pair.key)[1]);
    return insertLinesAfter(s, lineEndAfter(s, colon), lines("  "), eol);
  }
  const base = s === "" || s.endsWith("\n") ? s : s + eol;
  return base + [`${KEY}:`, ...lines("  ")].map((l) => l + eol).join("");
}

export function applyMemberEdits(content: string, edits: MemberEdit[]): string {
  const { head, yaml, tail } = splitFrontMatter(content);
  const eol = head.includes("\r\n") || yaml.includes("\r\n") ? "\r\n" : "\n";
  let out = yaml;
  for (const edit of edits) out = applyOne(out, edit, eol);
  return head + out + tail;
}

export function validateMemberEdits(before: string, after: string, edits: MemberEdit[]): Msg | null {
  const existing = new Set(readEditorRows(before).map((r) => lower(r.login)));
  for (const e of edits) {
    if (e.op === "remove") existing.delete(lower(e.login));
    else if (e.op === "add") {
      if (existing.has(lower(e.login))) return msg("pm.members.alreadyListed", { login: e.login });
      existing.add(lower(e.login));
    }
  }
  if (after === before) return msg("pm.members.noChange");
  if (edits.some((e) => e.op !== "remove" && !e.roles.some(isRole))) return msg("pm.members.needRole");
  const parsed = parseDocument({ path: "docs/members.md", content: after });
  if (!parsed) return MEMBERS_UNPARSABLE_MESSAGE;
  if (!parseMembers(parsed).entries.some((e) => e.roles.includes("owner"))) {
    return msg("pm.members.needOwner");
  }
  return null;
}
