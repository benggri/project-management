import type { ko } from "./messages/ko";

export type Locale = "ko" | "en";
export type Plural = { one?: string; other: string };

type Widen<T> = T extends string ? string : T extends { other: string } ? Plural : { -readonly [K in keyof T]: Widen<T[K]> };
export type Messages = Widen<typeof ko>;

type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string | Plural ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Leaves<Messages>;

export type MsgParam = string | number | Msg;
export interface Msg {
  key: MessageKey;
  params?: Record<string, MsgParam>;
}
export const msg = (key: MessageKey, params?: Record<string, MsgParam>): Msg => (params ? { key, params } : { key });
