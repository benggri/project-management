export default function DocNotFound() {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-title font-semibold">문서를 찾을 수 없습니다</h1>
      <p className="text-sm text-muted-foreground">경로를 확인하거나 대시보드에서 문서를 선택하세요.</p>
    </div>
  );
}
