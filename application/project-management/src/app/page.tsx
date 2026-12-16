import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

async function RootRedirect(): Promise<never> {
  const session = await getSession();
  redirect(session.tokens ? "/repos" : "/login");
}

export default function Home() {
  return (
    <Suspense>
      <RootRedirect />
    </Suspense>
  );
}
