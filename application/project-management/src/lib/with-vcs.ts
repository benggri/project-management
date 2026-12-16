import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { VcsAuthError, createVcsClient, type VcsClient } from "@/lib/vcs";

export async function withVcs<T>(fn: (vcs: VcsClient) => Promise<T>): Promise<T> {
  const session = await getSession();
  if (!session.tokens) redirect("/login");
  try {
    return await fn(createVcsClient(session.tokens));
  } catch (e) {
    if (!(e instanceof VcsAuthError)) throw e;
    try {
      session.destroy();
    } catch {
      // 렌더 중에는 쿠키를 수정할 수 없다. 만료된 토큰은 다음 로그인에서 덮어쓴다.
    }
    redirect("/login");
  }
}
