import { msg } from "@/i18n/types";
import { can, type Decision, type PermissionContext } from "@/lib/pm/permissions";
import { STATUSES } from "@/lib/pm/okf";

export function isValidTagName(tag: string): boolean {
  if (tag.length === 0 || tag.length >= 256) return false;
  if (tag === "@" || tag.startsWith(".") || tag.endsWith(".") || tag.startsWith("/") || tag.endsWith("/")) return false;
  if (tag.endsWith(".lock") || tag.includes("..") || tag.includes("//") || tag.includes("@{")) return false;
  if (tag.split("/").some((c) => c.startsWith(".") || c.endsWith(".lock"))) return false;
  return !/[\x00-\x20\x7f~^:?*[\\]/.test(tag);
}

export function isValidDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s;
}

// graph.ts의 releaseTarget과 같은 owner/name 형식
export function isValidRepoName(s: string): boolean {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s);
}

export const releasePath = (date: string): string => `docs/release/RELEASE-${date}.md`;

export function releaseStatusDecision(
  ctx: PermissionContext,
  from: string | null,
  to: string,
  tag?: { name: string | null; repo: string; exists: boolean },
): Decision {
  const perm = can("release.write", ctx);
  if (!perm.allowed) return perm;
  if (!STATUSES.release.includes(to)) return { allowed: false, reason: msg("pm.transition.unknownStatus") };
  if (from === to) return { allowed: false, reason: msg("pm.transition.sameStatus") };
  if (to === "released") {
    if (!tag?.name) return { allowed: false, reason: msg("pm.release.noTag") };
    if (!tag.exists) {
      return { allowed: false, reason: msg("pm.release.tagMissing", { tag: tag.name, repo: tag.repo }) };
    }
  }
  return { allowed: true, via: "user" };
}
