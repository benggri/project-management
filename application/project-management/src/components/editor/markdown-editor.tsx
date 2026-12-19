"use client";

import { useEffect, useId } from "react";
import { useT } from "@/i18n/client";
import { MarkdownView } from "@/components/editor/markdown-view";
import { Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from "@/components/shared/ui";

export function MarkdownEditor({
  name,
  value,
  onChange,
  initialValue = "",
  label,
  maxLength,
}: Readonly<{
  name: string;
  value: string;
  onChange: (value: string) => void;
  initialValue?: string;
  label: string;
  maxLength?: number;
}>) {
  const { t } = useT();
  const id = useId();
  const dirty = value !== initialValue;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return (
    <Tabs defaultValue="write" className="gap-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <TabsList>
          <TabsTrigger value="write">{t("forms.editor.write")}</TabsTrigger>
          <TabsTrigger value="preview">{t("forms.editor.preview")}</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="write" keepMounted>
        <Textarea
          id={id}
          name={name}
          value={value}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-64 font-mono"
        />
      </TabsContent>
      <TabsContent value="preview">
        <div className="min-h-64 rounded-md border p-3">
          {value.trim() ? (
            <MarkdownView source={value} />
          ) : (
            <p className="text-sm text-muted-foreground">{t("forms.editor.empty")}</p>
          )}
        </div>
      </TabsContent>
    </Tabs>
  );
}
