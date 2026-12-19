import type { ParsedDoc } from "@/lib/pm/okf";

export function linkValues(doc: ParsedDoc, field: string): string[] {
  const v = doc.fields[field];
  const list = Array.isArray(v) ? v : [v].filter((x) => x !== undefined && x !== null);
  return list.filter((x): x is string => typeof x === "string");
}

export const LINK_FIELDS: Record<string, string[]> = {
  "functional-requirement": ["x-pm-requirement"],
  "non-functional-requirement": ["x-pm-requirement"],
  epic: ["x-pm-requirements"],
  story: ["x-pm-requirements"],
  "ops-task": ["x-pm-requirements"],
  task: ["x-pm-requirements", "x-pm-tests"],
  bug: ["x-pm-tests"],
  test: ["x-pm-requirements"],
  release: ["x-pm-requirements", "x-pm-tasks"],
};
