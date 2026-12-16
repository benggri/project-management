import { env } from "@/lib/env";
import { getSession } from "@/lib/session";

export async function POST() {
  const session = await getSession();
  session.destroy();
  return Response.redirect(`${env().appBaseUrl}/login`, 302);
}
