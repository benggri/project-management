import { Alert, AlertDescription, AlertTitle } from "@/components/shared/ui";

export function WarningsPanel({
  warnings,
  truncated,
}: {
  warnings: { path: string; message: string }[];
  truncated: boolean;
}) {
  if (warnings.length === 0 && !truncated) return null;
  return (
    <Alert>
      <AlertTitle>경고 {warnings.length + (truncated ? 1 : 0)}건</AlertTitle>
      <AlertDescription>
        <ul className="list-disc pl-5">
          {truncated ? <li>문서 목록이 너무 커서 일부만 읽었습니다. 결과가 불완전할 수 있습니다.</li> : null}
          {warnings.map((w, i) => (
            <li key={i}>
              <code>{w.path}</code>: {w.message}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
