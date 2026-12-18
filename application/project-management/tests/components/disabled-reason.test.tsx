import { msg } from "@/i18n/types";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DisabledReason } from "@/components/write/disabled-reason";

describe("DisabledReason", () => {
  it("disables every child and points each at the shared reason", () => {
    const html = renderToStaticMarkup(
      <DisabledReason decision={{ allowed: false, reason: msg("pm.passthrough", { text: "owner 역할이 필요합니다" }) }}>
        <button type="button">수락</button>
        <button type="button">반려</button>
      </DisabledReason>,
    );
    expect(html.match(/disabled=""/g)).toHaveLength(2);
    const id = /aria-describedby="([^"]+)"/.exec(html)![1];
    expect(html.match(new RegExp(`aria-describedby="${id}"`, "g"))).toHaveLength(2);
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain("owner 역할이 필요합니다");
  });

  it("inline mode keeps the child focusable with an aria-disabled link role and a described reason", () => {
    const html = renderToStaticMarkup(
      <DisabledReason inline decision={{ allowed: false, reason: msg("pm.passthrough", { text: "manager 역할이 필요합니다" }) }}>
        <span>분해</span>
      </DisabledReason>,
    );
    expect(html).toContain('role="link"');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('tabindex="0"');
    expect(html).not.toContain("title=");
    expect(html).not.toContain("disabled=\"\"");
    const id = /aria-describedby="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`<span id="${id}" class="sr-only">manager 역할이 필요합니다</span>`);
  });

  it("renders children untouched when allowed", () => {
    const html = renderToStaticMarkup(
      <DisabledReason decision={{ allowed: true, via: "user" }}>
        <button type="button">수락</button>
      </DisabledReason>,
    );
    expect(html).not.toContain("disabled");
  });
});
