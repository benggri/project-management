import { notFound } from "next/navigation";
import { LifecycleForm } from "@/components/write/lifecycle-form";
import { LIFECYCLE_TYPES } from "@/lib/pm/lifecycle";
import { pathFromSegments } from "@/lib/pm/detail";
import { loadRepoState } from "@/lib/write/context";
import { loadLifecycleForm } from "@/lib/write/lifecycle";
import { withVcs } from "@/lib/with-vcs";
import { changeLifecycleAction } from "./actions";
import { getLocale } from "@/i18n/server";

// catch-all 경로는 맨 끝 세그먼트여야 하므로 `<문서 경로>/lifecycle`은 문서 상세 페이지가 이 화면으로 나눠 그린다.
export const LIFECYCLE_SEGMENT = "lifecycle";

export async function LifecycleContent({ owner, repo, segments }: Readonly<{
  owner: string;
  repo: string;
  segments: string[];
}>) {
  const path = pathFromSegments(segments);
  if (!path) notFound();
  const data = await withVcs(async (vcs) => {
    const state = await loadRepoState(vcs, owner, repo, await getLocale());
    return state ? loadLifecycleForm(vcs, state, path) : null;
  });
  if (!data || !LIFECYCLE_TYPES.includes(data.type)) notFound();
  return <LifecycleForm owner={owner} repo={repo} data={data} action={changeLifecycleAction} />;
}
