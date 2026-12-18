import { describe, expect, it } from "vitest";
import { en, ko } from "../../helpers/i18n";
import { msg } from "@/i18n/types";
import { buildGraph } from "@/lib/pm/graph";
import { parseDocument, STATUSES } from "@/lib/pm/okf";
import { can } from "@/lib/pm/permissions";
import { statusKey } from "@/lib/pm/status-text";
import { canTransition } from "@/lib/pm/transitions";

describe("status text", () => {
  it("status keys cover every OKF status", () => {
    const all = new Set(Object.values(STATUSES).flat());
    for (const status of all) {
      const key = statusKey(status);
      expect(key, status).toBeDefined();
      expect(ko.msg(msg(key!)), status).not.toBe(key);
      expect(en.msg(msg(key!)), status).not.toBe(key);
    }
  });

  it("english reasons render in english", () => {
    const denied = canTransition({ type: "task", from: "testing", to: "done", assignee: "a", viewer: "a", roles: ["developer"] });
    expect(denied.allowed).toBe(false);
    if (!denied.allowed) {
      expect(ko.msg(denied.reason)).toBe("완료(done) 전환은 qa만 할 수 있습니다");
      expect(en.msg(denied.reason)).not.toMatch(/[가-힣]/);
    }
    const noRead = can("work.status", { roles: [], permission: "read", membersKnown: true });
    if (!noRead.allowed) expect(en.msg(noRead.reason)).not.toMatch(/[가-힣]/);
    const g = buildGraph([
      parseDocument({
        path: "docs/development/TASK-001-x.md",
        content: "---\ntype: task\nx-pm-requirements: [/requirements/functional/FR-9.md]\n---\n",
      })!,
    ]);
    expect(en.msg(g.warnings[0].message)).toBe("Broken link: /requirements/functional/FR-9.md");
  });
});
