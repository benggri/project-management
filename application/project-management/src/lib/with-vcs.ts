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
    // Server Component에서는 쿠키를 지울 수 없으므로 route handler에 위임한다.
    redirect("/api/auth/session-expired");
  }
}
