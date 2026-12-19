import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/shared/ui";
import { WorkBoard } from "@/components/board/work-board";
import { MAX_BOARD_CHANGES, TOO_MANY_CHANGES_MESSAGE, loadBoard } from "@/lib/write/board";
import { loadRepoState } from "@/lib/write/context";
import { withVcs } from "@/lib/with-vcs";
import { saveBoardAction } from "./actions";
import { getLocale } from "@/i18n/server";

async function BoardContent({ params }: Readonly<{ params: Promise<{ owner: string; repo: string }> }>) {
  const { owner, repo } = await params;
  const data = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    return state ? loadBoard(vcs, state) : null;
  });
  if (!data) notFound();

  return (
    <WorkBoard
      owner={owner}
      repo={repo}
      data={data}
      action={saveBoardAction}
      limit={{ max: MAX_BOARD_CHANGES, message: TOO_MANY_CHANGES_MESSAGE }}
    />
  );
}

export default function BoardPage({ params }: Readonly<PageProps<"/repos/[owner]/[repo]/board">>) {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <BoardContent params={params} />
    </Suspense>
  );
}
