import type { Locale, Messages, MessageKey, Msg, MsgParam, Plural } from "./types";

export interface Translator {
  locale: Locale;
  t(key: MessageKey, params?: Record<string, MsgParam>): string;
  msg(m: Msg | string): string;
}

function lookup(dict: Messages, key: string): string | Plural | undefined {
  let node: unknown = dict;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" || (typeof node === "object" && node !== null && "other" in node)
    ? (node as string | Plural)
    : undefined;
}

// 클라이언트 번들이 두 언어 사전을 모두 싣지 않도록, 사전은 호출하는 쪽이 넘긴다.
export function createTranslatorFor(locale: Locale, dict: Messages, fallback: Messages = dict): Translator {
  const rules = new Intl.PluralRules(locale);
  const numbers = new Intl.NumberFormat(locale);

  const t = (key: MessageKey, params?: Record<string, MsgParam>): string => {
    let value = lookup(dict, key) ?? lookup(fallback, key);
    if (value === undefined) {
      console.warn(`[i18n] missing key: ${key}`);
      return key;
    }
    if (typeof value !== "string") {
      const count = params?.count;
      value = (typeof count === "number" && rules.select(count) === "one" ? value.one : undefined) ?? value.other;
    }
    return value.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
      const param = params?.[name];
      if (param === undefined) {
        console.warn(`[i18n] missing param "${name}" for key: ${key}`);
        return placeholder;
      }
      if (typeof param === "object") return t(param.key, param.params);
      return typeof param === "number" ? numbers.format(param) : String(param);
    });
  };
  const translator: Translator = { locale, t, msg: (m) => (typeof m === "string" ? m : t(m.key, m.params)) };
  return translator;
}
