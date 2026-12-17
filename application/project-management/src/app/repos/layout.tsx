import { Suspense } from "react";
import { AppHeader } from "@/components/dashboard/app-header";

export default function ReposLayout({ children }: LayoutProps<"/repos">) {
  return (
    <>
      <Suspense>
        <AppHeader />
      </Suspense>
      {children}
    </>
  );
}
