import { connection } from "next/server";
import { env } from "@/lib/env";
import { getSession } from "@/lib/session";
import { VcsAuthError, createVcsClient } from "@/lib/vcs";

export async function GET() {
  await connection();
  const { appBaseUrl } = env();
  const redirect = (path: string) => Response.redirect(`${appBaseUrl}${path}`, 302);
  const session = await getSession();
  if (!session.tokens) return redirect("/login");
  // 이 GET은 외부에서 유발될 수 있으므로 토큰이 실제로 만료된 경우에만 세션을 지운다.
  try {
    await createVcsClient(session.tokens).getViewer();
    return redirect("/repos");
  } catch (e) {
    if (!(e instanceof VcsAuthError)) return redirect("/login?error=auth");
  }
  session.destroy();
  return redirect("/login?error=expired");
}
