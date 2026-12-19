import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
const HANGUL = /[\uac00-\ud7a3]/;
// locale-names.ts: 언어 이름은 번역하지 않고 각자 자기 이름으로 표시하므로 영구 허용.
const ALLOWED = [/^src\/i18n\/locale-names\.ts$/, /^src\/i18n\/messages\/ko\//, /^src\/i18n\/help\/(?:ko|tips-ko)\.ts$/, /^src\/lib\/pm\/markers\.ts$/];

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" ? [] : walk(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

function hasHangul(file: string): boolean {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  let found = false;
  const visit = (node: ts.Node) => {
    if (found) return;
    switch (node.kind) {
      case ts.SyntaxKind.StringLiteral:
      case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
      case ts.SyntaxKind.TemplateHead:
      case ts.SyntaxKind.TemplateMiddle:
      case ts.SyntaxKind.TemplateTail:
      case ts.SyntaxKind.JsxText:
      case ts.SyntaxKind.RegularExpressionLiteral:
        if (HANGUL.test(node.getText(sf))) found = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe("no hangul outside the dictionaries", () => {
  const files = walk(SRC).map((f) => relative(process.cwd(), f).split("\\").join("/"));
  const withHangul = files.filter((f) => !ALLOWED.some((re) => re.test(f)) && hasHangul(join(process.cwd(), f)));

  it("has no hangul literals outside the allowlist", () => {
    expect(withHangul).toEqual([]);
  });
});
