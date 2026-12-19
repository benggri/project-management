import type { Messages } from "../../types";

export const charts: Messages["charts"] = {
  heading: "Status charts",
  requirementStatus: "Requirement approval status",
  requirementSummary: {
    one: "{approved} of {count} requirement approved",
    other: "{approved} of {count} requirements approved",
  },
  taskStatus: "Task status",
  taskSummary: { one: "{done} of {count} task done", other: "{done} of {count} tasks done" },
  testResult: "Test results",
  testSummary: {
    one: "{passed} of {count} test passed · {failed} failed",
    other: "{passed} of {count} tests passed · {failed} failed",
  },
  layerTitle: "Task progress by layer",
  layerCount: { one: "{count} layer", other: "{count} layers" },
  layerSummary: { one: "{layers} · {count} task", other: "{layers} · {count} tasks" },
  layerColumn: "Layer",
  statusColumn: "Status",
  countColumn: "Count",
  activityTitle: "Document changes over time",
  activitySummary: {
    one: "{count} docs/ commit in the last 30 days",
    other: "{count} docs/ commits in the last 30 days",
  },
  activityNote: "Only the latest 300 commits are counted, shown from {from}",
  dateColumn: "Date",
  commitColumn: "Commits",
  showTable: "View as table",
  tableLabel: "{title} table",
  emptyTitle: "No data to show",
  emptyDescription: "There are no matching documents yet.",
  errorTitle: "Couldn't load the change trend",
  errorDescription: "Please try again shortly. The rest of the dashboard is fine.",
};
