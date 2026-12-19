import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { MarkdownView } from "@/components/editor/markdown-view";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/shared/ui";
import { LocaleSwitcher } from "@/components/shell/locale-switcher";
import { HELP_CONTENT } from "@/i18n/help";
import { createTranslator } from "@/i18n/translate";
import type { Locale } from "@/i18n/types";
import { HELP_SECTIONS, type HelpSectionId } from "@/lib/help/sections";

const LINK =
  "rounded-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const FLOW = [
  ["entity.requirement"],
  ["entity.functional-requirement", "entity.non-functional-requirement"],
  ["entity.epic", "entity.story", "entity.task"],
  ["entity.test", "entity.bug"],
  ["entity.release"],
] as const;

// 목차는 track-request를 overview 바로 다음에 둔다(본문에서는 맨 위 카드).
const BODY_SECTIONS = HELP_SECTIONS.filter((s) => s.id !== "track-request");
const TOC = BODY_SECTIONS.flatMap((s) => (s.id === "overview" ? [s.id, "track-request" as const] : [s.id]));

function Flow({ locale }: Readonly<{ locale: Locale }>) {
  const tr = createTranslator(locale);
  const who = HELP_CONTENT[locale].flow;
  return (
    <ol
      aria-label={tr.t("dashboard.pipeline.label")}
      className="my-3 flex flex-col gap-2 text-sm sm:flex-row sm:flex-wrap"
    >
      {FLOW.map((keys, i) => (
        <li key={keys[0]} className="flex items-stretch gap-2">
          <span className="flex flex-col gap-1 rounded-md border bg-card px-3 py-2">
            <span className="font-medium">
              <span className="sr-only">{i + 1}. </span>
              {keys.map((k) => tr.t(k)).join(" / ")}
            </span>
            <span className="text-muted-foreground">{who[i]}</span>
          </span>
          {i < FLOW.length - 1 ? (
            <span aria-hidden="true" className="self-center text-muted-foreground">
              →
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function SectionBody({ id, locale, body }: Readonly<{ id: HelpSectionId; locale: Locale; body: string }>) {
  return (
    <>
      {id === "overview" ? <Flow locale={locale} /> : null}
      <MarkdownView source={body} />
    </>
  );
}

export function HelpPage({ locale }: Readonly<{ locale: Locale }>) {
  const c = HELP_CONTENT[locale];
  const tr = createTranslator(locale);
  const parentOf = new Map(HELP_SECTIONS.map((s) => [s.id, s.parent]));
  const backToTop = (
    <a href="#top" className={`${LINK} mt-4 inline-flex items-center gap-1 text-sm`}>
      <ArrowUp aria-hidden="true" className="size-4" />
      {tr.t("shell.help.backToTop")}
    </a>
  );
  const track = c.sections["track-request"];

  return (
    <main id="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6">
      <header id="top" className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold break-keep">{c.title}</h1>
        <div className="flex items-center gap-3 text-sm">
          <LocaleSwitcher />
          <Link href="/" className={LINK}>
            {tr.t("shell.help.openApp")}
          </Link>
        </div>
      </header>
      <p className="text-[15px]/[26px] text-muted-foreground">{c.intro}</p>

      <section id="track-request" aria-labelledby="track-request-title" className="scroll-mt-16">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              <h2 id="track-request-title">{track.title}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <MarkdownView source={track.body} />
          </CardContent>
        </Card>
      </section>

      <nav aria-label={tr.t("shell.help.toc")} className="rounded-lg border bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold">{tr.t("shell.help.toc")}</h2>
        <ol className="flex flex-col gap-1 text-sm">
          {TOC.map((id) => (
            <li key={id} className={parentOf.get(id) ? "pl-4" : "font-medium"}>
              <a href={`#${id}`} className={LINK}>
                {c.sections[id].title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {BODY_SECTIONS.map(({ id, parent }) => {
        const Heading = parent ? "h3" : "h2";
        return (
          <section key={id} id={id} aria-labelledby={`${id}-title`} className="scroll-mt-16">
            <Heading
              id={`${id}-title`}
              className={parent ? "mb-2 text-base font-semibold" : "mb-2 text-xl font-semibold"}
            >
              {c.sections[id].title}
            </Heading>
            <SectionBody id={id} locale={locale} body={c.sections[id].body} />
            {backToTop}
          </section>
        );
      })}
    </main>
  );
}
