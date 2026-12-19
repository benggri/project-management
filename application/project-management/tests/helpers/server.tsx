import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { I18nProvider } from "@/tests/helpers/provider";
import type { Locale } from "@/i18n/types";

// Server Components here are async and nested, which renderToStaticMarkup rejects; prerender resolves them.
// A throw inside Suspense (notFound, redirect) would silently become the fallback, so it is captured and rethrown.
export async function renderServer(node: ReactNode, locale: Locale = "ko"): Promise<string> {
  let failure: unknown;
  const { prelude } = await prerender(<I18nProvider locale={locale}>{node}</I18nProvider>, {
    onError: (e) => {
      failure ??= e;
    },
  });
  const html = await new Response(prelude).text();
  if (failure) throw failure;
  return html;
}

export const routeParams = <T extends object>(p: T) => ({ params: Promise.resolve(p), searchParams: Promise.resolve({}) }) as never;
