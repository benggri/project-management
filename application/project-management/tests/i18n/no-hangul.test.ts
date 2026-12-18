import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
const HANGUL = /[\uac00-\ud7a3]/;
// locale-names.ts: 언어 이름은 번역하지 않고 각자 자기 이름으로 표시하므로 영구 허용.
const ALLOWED = [/^src\/i18n\/locale-names\.ts$/, /^src\/i18n\/messages\/ko\//, /^src\/i18n\/help\/ko\.ts$/, /^src\/lib\/pm\/markers\.ts$/];

// 아직 사전으로 옮기지 않은 파일. 옮기면 목록에서 뺀다.
const PENDING: string[] = [
  "src/app/login/page.tsx",
  "src/app/repos/[owner]/[repo]/actions.ts",
  "src/app/repos/[owner]/[repo]/board/actions.ts",
  "src/app/repos/[owner]/[repo]/bugs/new/actions.ts",
  "src/app/repos/[owner]/[repo]/bugs/new/page.tsx",
  "src/app/repos/[owner]/[repo]/docs/[...path]/actions.ts",
  "src/app/repos/[owner]/[repo]/docs/[...path]/not-found.tsx",
  "src/app/repos/[owner]/[repo]/docs/[...path]/page.tsx",
  "src/app/repos/[owner]/[repo]/layout.tsx",
  "src/app/repos/[owner]/[repo]/members/edit/actions.ts",
  "src/app/repos/[owner]/[repo]/members/edit/page.tsx",
  "src/app/repos/[owner]/[repo]/releases/new/actions.ts",
  "src/app/repos/[owner]/[repo]/releases/new/page.tsx",
  "src/app/repos/[owner]/[repo]/requests/new/actions.ts",
  "src/app/repos/[owner]/[repo]/requests/new/page.tsx",
  "src/app/repos/[owner]/[repo]/requirements/[id]/breakdown/actions.ts",
  "src/app/repos/[owner]/[repo]/requirements/[id]/breakdown/page.tsx",
  "src/app/repos/[owner]/[repo]/requirements/[id]/split/actions.ts",
  "src/app/repos/[owner]/[repo]/requirements/[id]/split/page.tsx",
  "src/app/repos/[owner]/[repo]/reviews/[id]/actions.ts",
  "src/app/repos/[owner]/[repo]/reviews/[id]/page.tsx",
  "src/app/repos/[owner]/[repo]/reviews/page.tsx",
  "src/app/repos/[owner]/[repo]/tests/new/actions.ts",
  "src/app/repos/[owner]/[repo]/tests/new/page.tsx",
  "src/app/repos/error.tsx",
  "src/app/repos/new/page.tsx",
  "src/app/repos/page.tsx",
  "src/components/board/board-card.tsx",
  "src/components/board/board-filters.tsx",
  "src/components/board/work-board.tsx",
  "src/components/dashboard/attention-cards.tsx",
  "src/components/dashboard/charts/activity-line.tsx",
  "src/components/dashboard/charts/chart-card.tsx",
  "src/components/dashboard/charts/charts-section.tsx",
  "src/components/dashboard/charts/layer-bar.tsx",
  "src/components/dashboard/charts/status-donut.tsx",
  "src/components/dashboard/dashboard-content.tsx",
  "src/components/dashboard/dashboard-skeleton.tsx",
  "src/components/dashboard/direct-banner.tsx",
  "src/components/dashboard/header-breadcrumb.tsx",
  "src/components/dashboard/members-panel.tsx",
  "src/components/dashboard/my-work.tsx",
  "src/components/dashboard/pipeline-cards.tsx",
  "src/components/dashboard/repo-list-skeleton.tsx",
  "src/components/dashboard/repo-list.tsx",
  "src/components/dashboard/repo-meta.tsx",
  "src/components/dashboard/repo-table.tsx",
  "src/components/dashboard/retired-badge.tsx",
  "src/components/dashboard/retry-button.tsx",
  "src/components/dashboard/section-nav.tsx",
  "src/components/dashboard/skeleton-offer.tsx",
  "src/components/dashboard/status-labels.ts",
  "src/components/dashboard/trace-explorer.tsx",
  "src/components/dashboard/unsplit-reqs.tsx",
  "src/components/dashboard/warnings-panel.tsx",
  "src/components/dashboard/work-explorer.tsx",
  "src/components/detail/conversation-thread.tsx",
  "src/components/detail/doc-detail.tsx",
  "src/components/detail/doc-edit-panel.tsx",
  "src/components/detail/lifecycle-banner.tsx",
  "src/components/detail/release-status.tsx",
  "src/components/detail/test-record-form.tsx",
  "src/components/editor/markdown-editor.tsx",
  "src/components/shared/data-grid/announcements.ts",
  "src/components/shared/data-grid/data-grid.tsx",
  "src/components/shared/install-link.tsx",
  "src/components/shared/progress-meter.tsx",
  "src/components/shell/repo-sidebar.tsx",
  "src/components/write/breakdown-form.tsx",
  "src/components/write/bug-form.tsx",
  "src/components/write/doc-edit-form.tsx",
  "src/components/write/lifecycle-form.tsx",
  "src/components/write/members-editor.tsx",
  "src/components/write/new-repo-form.tsx",
  "src/components/write/release-form.tsx",
  "src/components/write/request-form.tsx",
  "src/components/write/review-actions.tsx",
  "src/components/write/review-list.tsx",
  "src/components/write/review-thread.tsx",
  "src/components/write/split-form.tsx",
  "src/components/write/test-form.tsx",
  "src/components/write/write-result.tsx",
  "src/lib/pm/board.ts",
  "src/lib/pm/breakdown.ts",
  "src/lib/pm/graph.ts",
  "src/lib/pm/lifecycle.ts",
  "src/lib/pm/members-write.ts",
  "src/lib/pm/members.ts",
  "src/lib/pm/my-work.ts",
  "src/lib/pm/okf-write.ts",
  "src/lib/pm/okf.ts",
  "src/lib/pm/permissions.ts",
  "src/lib/pm/release.ts",
  "src/lib/pm/review.ts",
  "src/lib/pm/skeleton.ts",
  "src/lib/pm/status-text.ts",
  "src/lib/pm/test-run.ts",
  "src/lib/pm/transitions.ts",
  "src/lib/vcs/github/change-requests.ts",
  "src/lib/write/assignment.ts",
  "src/lib/write/board.ts",
  "src/lib/write/breakdown.ts",
  "src/lib/write/bugs.ts",
  "src/lib/write/comment.ts",
  "src/lib/write/context.ts",
  "src/lib/write/conversation.ts",
  "src/lib/write/decide.ts",
  "src/lib/write/direct.ts",
  "src/lib/write/doc-edit.ts",
  "src/lib/write/edit.ts",
  "src/lib/write/lifecycle.ts",
  "src/lib/write/members.ts",
  "src/lib/write/releases.ts",
  "src/lib/write/repos.ts",
  "src/lib/write/requests.ts",
  "src/lib/write/result.ts",
  "src/lib/write/skeleton.ts",
  "src/lib/write/split.ts",
  "src/lib/write/tests.ts",
];

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" ? [] : walk(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

function hasHangul(file: string): boolean {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  let found = false;
  const visit = (node: ts.Node) => {
    if (found) return;
    switch (node.kind) {
      case ts.SyntaxKind.StringLiteral:
      case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
      case ts.SyntaxKind.TemplateHead:
      case ts.SyntaxKind.TemplateMiddle:
      case ts.SyntaxKind.TemplateTail:
      case ts.SyntaxKind.JsxText:
      case ts.SyntaxKind.RegularExpressionLiteral:
        if (HANGUL.test(node.getText(sf))) found = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe("no hangul outside the dictionaries", () => {
  const files = walk(SRC).map((f) => relative(process.cwd(), f).split("\\").join("/"));
  const withHangul = files.filter((f) => !ALLOWED.some((re) => re.test(f)) && hasHangul(join(process.cwd(), f)));

  it("every file with hangul literals is listed in PENDING", () => {
    expect(withHangul.filter((f) => !PENDING.includes(f))).toEqual([]);
  });

  it("PENDING lists only files that still contain hangul", () => {
    expect(PENDING.filter((f) => !withHangul.includes(f))).toEqual([]);
  });
});
