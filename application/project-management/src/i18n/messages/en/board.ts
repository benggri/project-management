import type { Messages } from "../../types";

export const board: Messages["board"] = {
  title: "Work board",
  type: "Type",
  all: "All",
  me: "Me",
  cardName: "{id} {title}, {status}, assignee {assignee}",
  columnCount: { one: "{name}, {count} card", other: "{name}, {count} cards" },
  pending: { one: "{count} pending change", other: "{count} pending changes" },
  cancel: "Cancel",
  save: "Save",
  moved: "{id} → {status}. Not saved yet.",
  dragInstructions: "Use the left and right arrow keys to move the card to the next column.",
  menu: "{id} menu",
  changeStatus: "Change status",
  changeAssignee: "Change assignee",
  unsaved: "Not saved",
  reviewing: "Change in review #{id} ↗",
  details: "Details",
  detailsAria: "{id} details",
};
