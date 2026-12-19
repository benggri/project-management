import type { Locale } from "../types";
import { helpEn } from "./en";
import { helpKo, type HelpContent } from "./ko";
import { HELP_TIPS_CONTENT } from "./tips";

export type { HelpContent };
export const HELP_CONTENT: Record<Locale, HelpContent> = {
  ko: { ...helpKo, tips: HELP_TIPS_CONTENT.ko },
  en: { ...helpEn, tips: HELP_TIPS_CONTENT.en },
};
