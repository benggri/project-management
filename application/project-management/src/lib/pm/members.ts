import type { ParsedDoc } from "@/lib/pm/okf";
import type { Member, Permission } from "@/lib/vcs/types";

const ROLES = ["stakeholder", "client", "business-unit", "owner", "manager", "developer", "qa"] as const;
export type Role = (typeof ROLES)[number];

export interface MemberEntry {
  login: string;
  roles: Role[];
  layers: string[];
}
export type MemberState = "active" | "no-access" | "role-required";
export interface ReconciledMember {
  login: string;
  roles: Role[];
  layers: string[];
  permission: Permission;
  state: MemberState;
  avatarUrl: string | null;
}

const isRole = (v: string): v is Role => (ROLES as readonly string[]).includes(v);
const key = (login: string) => login.toLowerCase();

export function parseMembers(doc: ParsedDoc | undefined): { entries: MemberEntry[]; warnings: string[] } {
  if (!doc) return { entries: [], warnings: [] };
  const warnings: string[] = [];
  if (doc.type !== "members") {
    return { entries: [], warnings: [`members 파일의 type이 "${doc.type}"임 (members 필요)`] };
  }
  const raw = doc.fields["x-pm-members"];
  if (raw === undefined || raw === null) return { entries: [], warnings };
  if (!Array.isArray(raw)) {
    return { entries: [], warnings: ["x-pm-members가 배열이 아님"] };
  }

  const entries: MemberEntry[] = [];
  const seen = new Set<string>();
  raw.forEach((item: unknown, i) => {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      warnings.push(`x-pm-members[${i}]가 객체가 아님`);
      return;
    }
    const { login, roles, layers } = item as Record<string, unknown>;
    if (typeof login !== "string" || !login) {
      warnings.push(`x-pm-members[${i}]의 login이 없거나 문자열이 아님`);
      return;
    }
    if (seen.has(key(login))) {
      warnings.push(`중복된 login "${login}" (첫 항목만 사용)`);
      return;
    }
    seen.add(key(login));

    if (roles !== undefined && roles !== null && !Array.isArray(roles)) {
      warnings.push(`roles가 배열이 아님 (login: ${login})`);
    }
    if (
      layers !== undefined &&
      layers !== null &&
      (!Array.isArray(layers) || layers.some((l) => typeof l !== "string"))
    ) {
      warnings.push(`layers가 문자열 배열이 아님 (login: ${login})`);
    }
    const validRoles: Role[] = [];
    for (const r of Array.isArray(roles) ? roles : []) {
      if (typeof r === "string" && isRole(r)) validRoles.push(r);
      else warnings.push(`알 수 없는 role "${String(r)}" (login: ${login})`);
    }
    entries.push({
      login,
      roles: validRoles.length ? validRoles : ["stakeholder"],
      layers: Array.isArray(layers) ? layers.filter((l): l is string => typeof l === "string") : [],
    });
  });
  return { entries, warnings };
}

export function reconcileMembers(entries: MemberEntry[], collaborators: Member[]): ReconciledMember[] {
  const byLogin = new Map(entries.map((e) => [key(e.login), e]));
  const out: ReconciledMember[] = [];
  const matched = new Set<string>();

  for (const c of collaborators) {
    const e = byLogin.get(key(c.login));
    if (e) matched.add(key(c.login));
    out.push({
      login: c.login,
      roles: e ? e.roles : ["stakeholder"],
      layers: e ? e.layers : [],
      permission: c.permission,
      state: e ? "active" : "role-required",
      avatarUrl: c.avatarUrl,
    });
  }
  for (const e of entries) {
    if (matched.has(key(e.login))) continue;
    out.push({ login: e.login, roles: e.roles, layers: e.layers, permission: "none", state: "no-access", avatarUrl: null });
  }
  return out.sort((a, b) => key(a.login).localeCompare(key(b.login)));
}

export function rolesOf(login: string, entries: MemberEntry[]): Role[] {
  return entries.find((e) => key(e.login) === key(login))?.roles ?? ["stakeholder"];
}
