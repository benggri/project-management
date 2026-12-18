import { Suspense } from "react";
import { createRepositoryAction } from "@/app/repos/new/actions";
import { NewRepoForm } from "@/components/write/new-repo-form";
import { Skeleton } from "@/components/shared/ui";
import { creatableOwnersForMode } from "@/lib/write/repos";
import { installUrl } from "@/lib/vcs";
import { withVcs } from "@/lib/with-vcs";

async function NewRepoContent() {
  const { owners, hidden } = await withVcs(async (vcs) =>
    creatableOwnersForMode(await vcs.listCreatableOwners(), await vcs.listInstallations()),
  );
  return (
    <NewRepoForm
      owners={owners}
      action={createRepositoryAction}
      installUrl={hidden > 0 ? installUrl() : null}
    />
  );
}

export default function NewRepoPage() {
  return (
    <main id="main" className="flex flex-col gap-4 p-6">
      <h1 className="text-title font-semibold">새 저장소</h1>
      <Suspense fallback={<Skeleton className="h-64 w-full max-w-xl" />}>
        <NewRepoContent />
      </Suspense>
    </main>
  );
}
