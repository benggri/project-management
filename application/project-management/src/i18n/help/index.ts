import type { Locale } from "../types";
import { helpEn } from "./en";
import { helpKo, type HelpContent } from "./ko";

export type { HelpContent };
export const HELP_CONTENT: Record<Locale, HelpContent> = { ko: helpKo, en: helpEn };
