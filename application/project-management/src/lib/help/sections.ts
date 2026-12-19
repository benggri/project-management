export type HelpSectionId =
  | "track-request"
  | "overview"
  | "roles"
  | "roles-owner"
  | "roles-manager"
  | "roles-developer"
  | "roles-qa"
  | "roles-client"
  | "screens"
  | "screen-login"
  | "screen-repos"
  | "screen-repo-new"
  | "screen-dashboard"
  | "screen-board"
  | "screen-reviews"
  | "screen-review-detail"
  | "screen-doc"
  | "screen-request-new"
  | "screen-split"
  | "screen-breakdown"
  | "screen-test-new"
  | "screen-bug-new"
  | "screen-release-new"
  | "screen-members"
  | "screen-lifecycle"
  | "glossary"
  | "glossary-types"
  | "glossary-statuses"
  | "glossary-badges"
  | "glossary-roles"
  | "glossary-proxy";

export const HELP_SECTIONS: readonly { id: HelpSectionId; parent: HelpSectionId | null }[] = [
  { id: "track-request", parent: null },
  { id: "overview", parent: null },
  { id: "roles", parent: null },
  { id: "roles-owner", parent: "roles" },
  { id: "roles-manager", parent: "roles" },
  { id: "roles-developer", parent: "roles" },
  { id: "roles-qa", parent: "roles" },
  { id: "roles-client", parent: "roles" },
  { id: "screens", parent: null },
  { id: "screen-login", parent: "screens" },
  { id: "screen-repos", parent: "screens" },
  { id: "screen-repo-new", parent: "screens" },
  { id: "screen-dashboard", parent: "screens" },
  { id: "screen-board", parent: "screens" },
  { id: "screen-reviews", parent: "screens" },
  { id: "screen-review-detail", parent: "screens" },
  { id: "screen-doc", parent: "screens" },
  { id: "screen-request-new", parent: "screens" },
  { id: "screen-split", parent: "screens" },
  { id: "screen-breakdown", parent: "screens" },
  { id: "screen-test-new", parent: "screens" },
  { id: "screen-bug-new", parent: "screens" },
  { id: "screen-release-new", parent: "screens" },
  { id: "screen-members", parent: "screens" },
  { id: "screen-lifecycle", parent: "screens" },
  { id: "glossary", parent: null },
  { id: "glossary-types", parent: "glossary" },
  { id: "glossary-statuses", parent: "glossary" },
  { id: "glossary-badges", parent: "glossary" },
  { id: "glossary-roles", parent: "glossary" },
  { id: "glossary-proxy", parent: "glossary" },
];

export type HelpTipId =
  | "pipeline"
  | "trace-rail"
  | "attention"
  | "unsplit"
  | "trace-table"
  | "work-table"
  | "chart-status"
  | "chart-layer"
  | "chart-activity"
  | "warnings"
  | "my-work"
  | "members"
  | "direct-banner"
  | "board"
  | "board-filters"
  | "review-list"
  | "review-decision"
  | "review-thread"
  | "doc-trace"
  | "doc-edit"
  | "test-record"
  | "release-status"
  | "lifecycle-banner"
  | "form-request"
  | "form-split"
  | "form-breakdown"
  | "form-test"
  | "form-bug"
  | "form-release"
  | "form-members"
  | "form-lifecycle"
  | "form-repo-new";

export const HELP_TIPS: Record<HelpTipId, HelpSectionId> = {
  pipeline: "screen-dashboard",
  "trace-rail": "screen-dashboard",
  attention: "screen-dashboard",
  unsplit: "screen-dashboard",
  "trace-table": "screen-dashboard",
  "work-table": "screen-dashboard",
  "chart-status": "screen-dashboard",
  "chart-layer": "screen-dashboard",
  "chart-activity": "screen-dashboard",
  warnings: "screen-dashboard",
  "my-work": "screen-dashboard",
  members: "screen-dashboard",
  "direct-banner": "screen-dashboard",
  board: "screen-board",
  "board-filters": "screen-board",
  "review-list": "screen-reviews",
  "review-decision": "screen-review-detail",
  "review-thread": "screen-review-detail",
  "doc-trace": "screen-doc",
  "doc-edit": "screen-doc",
  "test-record": "screen-doc",
  "release-status": "screen-doc",
  "lifecycle-banner": "screen-doc",
  "form-request": "screen-request-new",
  "form-split": "screen-split",
  "form-breakdown": "screen-breakdown",
  "form-test": "screen-test-new",
  "form-bug": "screen-bug-new",
  "form-release": "screen-release-new",
  "form-members": "screen-members",
  "form-lifecycle": "screen-lifecycle",
  "form-repo-new": "screen-repo-new",
};

export const helpHref = (section: HelpSectionId) => `/help#${section}`;
