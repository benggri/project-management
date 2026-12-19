import type { Metadata } from "next";
import { HELP_CONTENT, HelpPage } from "@/components/help/help-page";
import { getLocale } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: HELP_CONTENT[await getLocale()].title };
}

export default async function Help() {
  return <HelpPage locale={await getLocale()} />;
}
