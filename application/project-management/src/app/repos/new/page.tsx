import { Suspense } from "react";
import { createRepositoryAction } from "@/app/repos/new/actions";
import { NewRepoForm } from "@/components/write/new-repo-form";
import { Skeleton } from "@/components/shared/ui";
import { withVcs } from "@/lib/with-vcs";

async function NewRepoContent() {
  const owners = await withVcs((vcs) => vcs.listCreatableOwners());
  return <NewRepoForm owners={owners} action={createRepositoryAction} />;
}

export default function NewRepoPage() {
  return (
    <main id="main" className="flex flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold">새 저장소</h1>
      <Suspense fallback={<Skeleton className="h-64 w-full max-w-xl" />}>
        <NewRepoContent />
      </Suspense>
    </main>
  );
}
