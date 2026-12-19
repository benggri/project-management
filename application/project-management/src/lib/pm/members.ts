import { msg, type Msg } from "@/i18n/types";
import type { ParsedDoc } from "@/lib/pm/okf";
import type { Member, Permission } from "@/lib/vcs/types";

export const ROLES = ["stakeholder", "client", "business-unit", "owner", "manager", "developer", "qa"] as const;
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

export function parseMembers(doc: ParsedDoc | undefined): { entries: MemberEntry[]; warnings: Msg[] } {
  if (!doc) return { entries: [], warnings: [] };
  const warnings: Msg[] = [];
  if (doc.type !== "members") {
    return { entries: [], warnings: [msg("pm.warn.membersType", { type: doc.type })] };
  }
  const raw = doc.fields["x-pm-members"];
  if (raw === undefined || raw === null) return { entries: [], warnings };
  if (!Array.isArray(raw)) {
    return { entries: [], warnings: [msg("pm.warn.membersNotArray")] };
  }

  const entries: MemberEntry[] = [];
  const seen = new Set<string>();
  raw.forEach((item: unknown, i) => {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      warnings.push(msg("pm.warn.memberNotObject", { index: String(i) }));
      return;
    }
    const { login, roles, layers } = item as Record<string, unknown>;
    if (typeof login !== "string" || !login) {
      warnings.push(msg("pm.warn.loginMissing", { index: String(i) }));
      return;
    }
    if (seen.has(key(login))) {
      warnings.push(msg("pm.warn.loginDuplicate", { login }));
      return;
    }
    seen.add(key(login));

    if (roles !== undefined && roles !== null && !Array.isArray(roles)) {
      warnings.push(msg("pm.warn.rolesNotArray", { login }));
    }
    if (
      layers !== undefined &&
      layers !== null &&
      (!Array.isArray(layers) || layers.some((l) => typeof l !== "string"))
    ) {
      warnings.push(msg("pm.warn.layersNotArray", { login }));
    }
    const validRoles: Role[] = [];
    for (const r of Array.isArray(roles) ? roles : []) {
      if (typeof r === "string" && isRole(r)) validRoles.push(r);
      else warnings.push(msg("pm.warn.unknownRole", { role: String(r), login }));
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
  return entries.find((e) => key(e.login) === key(login))?.roles ?? [];
}
