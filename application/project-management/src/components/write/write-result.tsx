import { Alert, AlertDescription, Button } from "@/components/shared/ui";
import type { WriteResult } from "@/lib/write/result";

export function WriteResultView({ result, onReload }: { result: WriteResult | null; onReload?: () => void }) {
  if (!result) return null;
  return (
    <Alert variant={result.ok ? "default" : "destructive"} role={result.ok ? "status" : "alert"}>
      <AlertDescription className="flex flex-col gap-2">
        <span>{result.message}</span>
        {!result.ok && result.code === "conflict" && onReload ? (
          <span>
            <Button type="button" variant="outline" size="sm" onClick={onReload}>
              다시 불러오기
            </Button>
          </span>
        ) : null}
        {result.links.length > 0 ? (
          <ul className="flex gap-3">
            {result.links.map((l) => (
              <li key={l.url}>
                <a href={l.url} target="_blank" rel="noreferrer" className="underline">
                  {l.label} ↗
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
