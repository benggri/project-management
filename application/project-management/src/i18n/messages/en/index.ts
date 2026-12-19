import type { Messages } from "../../types";
import { common } from "./common";
import { content } from "./content";
import { entity } from "./entity";
import { board } from "./board";
import { charts } from "./charts";
import { dashboard } from "./dashboard";
import { detail } from "./detail";
import { forms } from "./forms";
import { grid } from "./grid";
import { pm } from "./pm";
import { review } from "./review";
import { shell } from "./shell";
import { badge, reviewBadge, status } from "./status";
import { write } from "./write";

export const en: Messages = {
  common, content, entity, pm, shell, dashboard, charts, grid, status, reviewBadge, badge, write, board, detail, forms, review,
};
