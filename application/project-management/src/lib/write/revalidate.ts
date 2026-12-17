import { revalidatePath } from "next/cache";

// 사이드바 "검토 중 (n)" 등 저장소 레이아웃이 쓰는 데이터를 쓰기 후 갱신한다.
// type을 쓰면 path는 동적 세그먼트를 포함한 라우트 파일 경로여야 한다.
export function revalidateRepoLayout() {
  revalidatePath("/repos/[owner]/[repo]", "layout");
}
