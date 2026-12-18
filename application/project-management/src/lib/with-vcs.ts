import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession, sessionMatchesMode } from "@/lib/session";
import { VcsAuthError, createVcsClient, type VcsClient } from "@/lib/vcs";

// 같은 요청 안에서 클라이언트 객체를 공유해야 React cache 기반 로더(loadRepoState)가 적중한다.
const getVcs = cache(async (): Promise<VcsClient> => {
  const session = await getSession();
  if (!session.tokens || !sessionMatchesMode(session)) redirect("/login");
  return createVcsClient(session.tokens);
});

export async function withVcs<T>(fn: (vcs: VcsClient) => Promise<T>): Promise<T> {
  const vcs = await getVcs();
  try {
    return await fn(vcs);
  } catch (e) {
    if (!(e instanceof VcsAuthError)) throw e;
    // Server Component에서는 쿠키를 지울 수 없으므로 route handler에 위임한다.
    const path = (await headers()).get("x-pm-path") ?? "/repos";
    redirect(`/api/auth/session-expired?next=${encodeURIComponent(path)}`);
  }
}
