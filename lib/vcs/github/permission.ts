import type { Permission } from "@/lib/vcs/types";

interface GithubPermissionFlags {
  admin?: boolean;
  maintain?: boolean;
  push?: boolean;
  triage?: boolean;
  pull?: boolean;
}

export const toPermission = (p: GithubPermissionFlags | undefined): Permission => {
  if (p?.admin) return "admin";
  if (p?.maintain || p?.push) return "write";
  if (p?.triage || p?.pull) return "read";
  return "none";
};
