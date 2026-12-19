import type { Messages } from "../../types";
import { common } from "./common";
import { content } from "./content";
import { entity } from "./entity";
import { charts } from "./charts";
import { dashboard } from "./dashboard";
import { grid } from "./grid";
import { pm } from "./pm";
import { shell } from "./shell";
import { badge, reviewBadge, status } from "./status";
import { write } from "./write";

export const en: Messages = { common, content, entity, pm, shell, dashboard, charts, grid, status, reviewBadge, badge, write };
