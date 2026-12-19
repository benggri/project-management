import { common } from "./common";
import { content } from "./content";
import { entity } from "./entity";
import { pm } from "./pm";
import { badge, reviewBadge, status } from "./status";
import { write } from "./write";

export const ko = { common, content, entity, pm, status, reviewBadge, badge, write } as const;
