import { createTranslator } from "@/i18n/translate";
import type { Msg } from "@/i18n/types";

export const ko = createTranslator("ko");
export const en = createTranslator("en");

const isMsg = (v: unknown): v is Msg =>
  typeof v === "object" && v !== null && typeof (v as Msg).key === "string" && Object.keys(v).every((k) => k === "key" || k === "params");

// Msg를 어디에 품고 있든 ko 문구로 바꾼다.
export function tr<T>(value: T, t = ko): unknown {
  if (typeof value === "string") return value;
  if (isMsg(value)) return t.msg(value);
  if (Array.isArray(value)) return value.map((v) => tr(v, t));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, tr(v, t)]));
  return value;
}
