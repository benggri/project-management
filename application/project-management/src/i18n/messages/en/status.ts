import type { Messages } from "../../types";

export const status: Messages["status"] = {
  draft: "Draft",
  "in-review": "In review",
  approved: "Approved",
  "changes-requested": "Changes requested",
  accepted: "Accepted",
  rejected: "Rejected",
  todo: "To do",
  "in-progress": "In progress",
  review: "Review",
  testing: "Testing",
  done: "Done",
  open: "Open",
  closed: "Closed",
  ready: "Ready",
  passed: "Passed",
  failed: "Failed",
  planned: "Planned",
  released: "Released",
  none: "No status",
};

export const reviewBadge: Messages["reviewBadge"] = {
  "in-review": "In review",
  "changes-requested": "Changes requested",
  "approved-pending-merge": "Approved · awaiting merge",
  "change-in-review": "Change in review",
  "approval-stale": "Approved before the last change",
  "supersede-in-review": "Replacement in review",
  "retire-in-review": "Retirement in review",
  "restore-in-review": "Restore in review",
};

export const badge: Messages["badge"] = {
  approvalApproved: "Approved",
  approvalPending: "In review",
  failedCount: "Failed {count}",
  tagFound: "Tag found",
  tagMissing: "No tag",
  tagUnknown: "Cannot verify",
  memberActive: "Active",
  memberRoleRequired: "Role needed",
  memberNoAccess: "No access",
  layerUnassigned: "Unassigned",
};
