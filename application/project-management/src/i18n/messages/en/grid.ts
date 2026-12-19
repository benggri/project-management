import type { Messages } from "../../types";

export const grid: Messages["grid"] = {
  columnRole: "movable column",
  instructions: "Press Space to pick up a column, move it with the left and right arrow keys, then press Space to drop it. Press Esc to cancel.",
  moveColumn: "Move column: {label}",
  resetOrder: "Reset column order",
  resetOrderFor: "Reset column order for {label}",
  announce: {
    pickUp: "Picked up the {name} column.",
    over: "The {name} column moved to the position of the {target} column.",
    outside: "The {name} column is outside the column area.",
    drop: "Dropped the {name} column at the position of the {target} column.",
    cancel: "Cancelled moving the {name} column.",
  },
};
