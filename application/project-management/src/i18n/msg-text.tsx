"use client";

import { useT } from "@/i18n/client";
import type { Msg } from "./types";

// 서버·클라이언트 어디서든 Msg를 현재 언어로 그리는 자리.
export function MsgText({ msg }: Readonly<{ msg: Msg | string }>) {
  return <>{useT().msg(msg)}</>;
}
