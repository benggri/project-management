import { compareStrings } from "@/lib/strings";
import { githubFetch } from "@/lib/vcs/github/http";
import { paginate, toRepoSummary, type GhRepo } from "@/lib/vcs/github/shared";
import {
  VcsConflictError,
  type CreatableOwner,
  type CreateRepositoryInput,
  type RepoSummary,
} from "@/lib/vcs/types";

const MAX_ORG_PAGES = 10;

interface GhMembership {
  role: string;
  organization: { login: string };
}

export async function listCreatableOwners(token: string): Promise<CreatableOwner[]> {
  const { data } = await githubFetch<{ login: string }>(token, "/user");
  if (!data) throw new Error("GitHub returned no user");
  const memberships = await paginate<GhMembership>(
    token,
    "/user/memberships/orgs?state=active&per_page=100",
    MAX_ORG_PAGES,
  );
  const orgs: CreatableOwner[] = memberships
    .map((m) => ({ login: m.organization.login, kind: "org" as const, admin: m.role === "admin" }))
    .sort((a, b) => compareStrings(a.login, b.login));
  return [{ login: data.login, kind: "user", admin: true }, ...orgs];
}

export async function createRepository(token: string, input: CreateRepositoryInput): Promise<RepoSummary> {
  const path =
    input.owner.kind === "user" ? "/user/repos" : `/orgs/${encodeURIComponent(input.owner.login)}/repos`;
  const res = await githubFetch<GhRepo>(token, path, {
    method: "POST",
    body: { name: input.name, description: input.description, private: input.private, auto_init: true },
    allowStatus: [422],
  });
  if (res.status === 422) throw new VcsConflictError(`Repository cannot be created: ${input.name}`);
  if (!res.data) throw new Error("GitHub returned no repository");
  return toRepoSummary(res.data);
}
