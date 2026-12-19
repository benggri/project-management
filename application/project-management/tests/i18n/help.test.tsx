// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/help",
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/i18n/server", () => ({ getLocale: async () => "en" }));

import Help, { generateMetadata } from "@/app/help/page";
import { HelpLink } from "@/components/shell/help-link";
import { HelpPage } from "@/components/help/help-page";
import { I18nProvider } from "@/i18n/client";
import { HELP_CONTENT } from "@/i18n/help";
import { helpEn } from "@/i18n/help/en";
import { helpKo } from "@/i18n/help/ko";
import { en } from "@/i18n/messages/en";
import { ko } from "@/i18n/messages/ko";
import { HELP_SECTIONS, HELP_TIPS, helpHref, type HelpSectionId } from "@/lib/help/sections";
import { proxy, config } from "@/proxy";
import { NextRequest } from "next/server";

const CONTENT = HELP_CONTENT;
const DICT = { ko, en } as const;
const render = (locale: "ko" | "en") =>
  renderToStaticMarkup(
    <I18nProvider locale={locale}>
      <HelpPage locale={locale} />
    </I18nProvider>,
  );

describe("help content", () => {
  it("has every section and tip in both languages", () => {
    for (const locale of ["ko", "en"] as const) {
      const c = CONTENT[locale];
      expect(c.title.trim()).not.toBe("");
      expect(c.intro.trim()).not.toBe("");
      for (const s of HELP_SECTIONS) {
        expect(c.sections[s.id].title.trim(), `${locale} ${s.id} title`).not.toBe("");
        expect(c.sections[s.id].body.trim(), `${locale} ${s.id} body`).not.toBe("");
      }
      expect(Object.keys(c.sections)).toHaveLength(HELP_SECTIONS.length);
      for (const [id, section] of Object.entries(HELP_TIPS)) {
        expect(c.tips[id as keyof typeof HELP_TIPS].name.trim()).not.toBe("");
        expect(c.tips[id as keyof typeof HELP_TIPS].text.trim()).not.toBe("");
        expect(HELP_SECTIONS.some((s) => s.id === section)).toBe(true);
      }
      expect(Object.keys(c.tips)).toHaveLength(Object.keys(HELP_TIPS).length);
    }
  });

  it("every tip text is at most 75 characters", () => {
    for (const c of [helpKo, helpEn]) {
      for (const [id, tip] of Object.entries(c.tips)) {
        expect(tip.text.length, id).toBeLessThanOrEqual(75);
      }
    }
  });

  it("builds anchors and keeps parents before their children", () => {
    expect(helpHref("screen-board")).toBe("/help#screen-board");
    const seen = new Set<HelpSectionId>();
    for (const s of HELP_SECTIONS) {
      if (s.parent) expect(seen.has(s.parent), s.id).toBe(true);
      seen.add(s.id);
    }
  });

  it("track-request names screens that exist", () => {
    for (const locale of ["ko", "en"] as const) {
      const d = DICT[locale];
      const body = CONTENT[locale].sections["track-request"].body;
      const names = [
        d.pm.myWork.titleClient,
        d.dashboard.sections.trace,
        d.shell.nav.reviews,
        d.review.thread.heading,
        d.detail.issuePr,
        d.reviewBadge["in-review"],
        d.reviewBadge["changes-requested"],
        d.reviewBadge["approved-pending-merge"],
      ];
      for (const name of names) expect(body, `${locale}: ${name}`).toContain(name);
      expect(body).toContain("#glossary-statuses");
    }
  });

  it("names status values with the dictionary wording", () => {
    for (const locale of ["ko", "en"] as const) {
      const body = CONTENT[locale].sections["glossary-statuses"].body;
      for (const key of ["draft", "accepted", "approved", "testing", "done", "released"] as const) {
        expect(body).toContain(DICT[locale].status[key]);
      }
    }
  });
});

describe("help page", () => {
  it("renders sections with ids and a toc", () => {
    for (const locale of ["ko", "en"] as const) {
      const html = render(locale);
      const doc = new DOMParser().parseFromString(html, "text/html");
      expect(doc.querySelector("section#track-request")).not.toBeNull();
      for (const s of HELP_SECTIONS) {
        expect(doc.querySelector(`section#${s.id}`), s.id).not.toBeNull();
        expect(doc.getElementById(`${s.id}-title`)?.textContent).toBe(CONTENT[locale].sections[s.id].title);
      }
      const toc = doc.querySelector("nav ol");
      expect(toc?.querySelectorAll("a")).toHaveLength(HELP_SECTIONS.length);
      expect(doc.querySelector("h1")?.textContent).toBe(CONTENT[locale].title);
      expect(doc.querySelector("select")).not.toBeNull();
      expect(doc.querySelectorAll('a[href="#top"]').length).toBeGreaterThan(0);
      expect(doc.getElementById("top")).not.toBeNull();
      const steps = doc.querySelectorAll("section#overview ol[aria-label] > li");
      expect(steps).toHaveLength(CONTENT[locale].flow.length);
      expect(steps[3].textContent).toContain(`${DICT[locale].entity.test} / ${DICT[locale].entity.bug}`);
      expect(steps[3].textContent).toContain(CONTENT[locale].flow[3]);
    }
  });

  it("places the track-request card first and after overview in the toc", () => {
    const doc = new DOMParser().parseFromString(render("en"), "text/html");
    const firstSection = doc.querySelector("main section");
    expect(firstSection?.id).toBe("track-request");
    const hrefs = [...doc.querySelectorAll("nav ol a")].map((a) => a.getAttribute("href"));
    expect(hrefs.indexOf("#track-request")).toBe(hrefs.indexOf("#overview") + 1);
  });

  it("renders the help link in each language", () => {
    const link = (locale: "ko" | "en") =>
      renderToStaticMarkup(
        <I18nProvider locale={locale}>
          <HelpLink />
        </I18nProvider>,
      );
    expect(link("ko")).toContain(">도움말<");
    expect(link("en")).toContain(">Help<");
    expect(link("en")).toContain('href="/help"');
  });
});

describe("help is reachable without login", () => {
  it("proxy does not redirect an anonymous /help request", async () => {
    const res = await proxy(new NextRequest("https://pm.example.com/help"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("proxy skips /help entirely so an expired session cannot bounce it to login", () => {
    const re = new RegExp(`^${config.matcher[0]}$`);
    expect(re.test("/help")).toBe(false);
    expect(re.test("/helpful")).toBe(true);
    expect(re.test("/repos")).toBe(true);
  });
});

describe("help route", () => {
  it("renders the page and title in the resolved locale", async () => {
    expect(await generateMetadata()).toEqual({ title: helpEn.title });
    const html = renderToStaticMarkup(<I18nProvider locale="en">{await Help()}</I18nProvider>);
    expect(html).toContain(helpEn.sections["track-request"].title);
  });
});
