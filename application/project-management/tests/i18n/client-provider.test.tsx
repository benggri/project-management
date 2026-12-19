import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider, useT as useProvidedT } from "../../src/i18n/client";
import { dictionaries } from "@/i18n/translate";

function Probe() {
  return <b>{useProvidedT().t("common.language")}</b>;
}

describe("I18nProvider", () => {
  it("translates from the messages the server passes, for that locale only", () => {
    for (const locale of ["ko", "en"] as const) {
      const html = renderToStaticMarkup(
        <I18nProvider locale={locale} messages={dictionaries[locale]}>
          <Probe />
        </I18nProvider>,
      );
      expect(html).toBe(`<b>${dictionaries[locale].common.language}</b>`);
    }
  });

  it("refuses to translate outside a provider", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => renderToStaticMarkup(<Probe />)).toThrow("useT must be used inside I18nProvider");
    error.mockRestore();
  });
});
