import type { HelpTipId } from "@/lib/help/sections";
import type { Locale } from "../types";
import { tipsEn } from "./tips-en";
import { tipsKo } from "./tips-ko";

export type HelpTips = Record<HelpTipId, { name: string; text: string }>;

// 클라이언트 번들에는 도움말 본문 없이 툴팁 문구만 싣는다.
export const HELP_TIPS_CONTENT: Record<Locale, HelpTips> = { ko: tipsKo, en: tipsEn };
