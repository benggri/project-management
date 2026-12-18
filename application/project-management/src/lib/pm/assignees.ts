import type { MemberEntry } from "@/lib/pm/members";
import type { BoardType } from "@/lib/pm/transitions";
import type { Member } from "@/lib/vcs/types";

export function assigneeCandidates(
  entries: MemberEntry[],
  collaborators: Member[] | null,
  type: BoardType,
  layer: string | null,
): string[] {
  const logins = collaborators && new Set(collaborators.map((c) => c.login.toLowerCase()));
  return entries
    .filter((e) => !logins || logins.has(e.login.toLowerCase()))
    .filter((e) =>
      type === "ops-task"
        ? e.roles.some((r) => r !== "stakeholder")
        : e.roles.includes("developer") && (layer === null || e.layers.length === 0 || e.layers.includes(layer)),
    )
    .map((e) => e.login)
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}
