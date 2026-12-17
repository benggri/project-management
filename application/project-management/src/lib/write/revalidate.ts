import { revalidatePath } from "next/cache";
import type { WriteResult } from "./result";

// 사이드바 "검토 중 (n)" 등 저장소 레이아웃이 쓰는 데이터를 쓰기 후 갱신한다.
// type을 쓰면 path는 동적 세그먼트를 포함한 라우트 파일 경로여야 한다.
// 검증·권한 거부가 아니면 쓰기가 일어났을 수 있다(부분 실패, 보호 브랜치 등).
export function wroteSomething(result: WriteResult): boolean {
  return result.ok || (result.code !== "invalid" && result.code !== "forbidden" && result.code !== "conflict");
}

export function revalidateRepoLayout() {
  revalidatePath("/repos/[owner]/[repo]", "layout");
}
