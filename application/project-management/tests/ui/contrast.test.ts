import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Rgb = [number, number, number];

const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

// 반환값은 선형 sRGB(0..1)
function parseColor(value: string): { rgb: Rgb; alpha: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => toLinear(v / 255)) as Rgb, alpha: 1 };
  }
  const m = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/.exec(value);
  if (!m) throw new Error(`unsupported color: ${value}`);
  const [L, C, h] = [Number(m[1]), Number(m[2]), (Number(m[3]) * Math.PI) / 180];
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb: Rgb = [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ].map((v) => Math.min(1, Math.max(0, v))) as Rgb;
  const alpha = m[4] === undefined ? 1 : m[5] ? Number(m[4]) / 100 : Number(m[4]);
  return { rgb, alpha };
}

const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function over(top: string, alpha: number, bottom: string): Rgb {
  const t = parseColor(top).rgb;
  const bt = parseColor(bottom).rgb;
  return t.map((v, i) => fromLinear(v) * alpha + fromLinear(bt[i]) * (1 - alpha)).map(toLinear) as Rgb;
}

function contrastRatio(a: string | Rgb, b: string | Rgb): number {
  const la = luminance(typeof a === "string" ? parseColor(a).rgb : a);
  const lb = luminance(typeof b === "string" ? parseColor(b).rgb : b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// 라이트는 bg-transparent, 다크는 입력 배경 dark:bg-input/20과 hover dark:bg-input/30 중 더 밝은 쪽(30%)을 검사한다. 배경·카드 위 모두.
const FILL_ALPHA = { light: 0, dark: 0.3 };

describe("input border contrast (WCAG 1.4.11)", () => {
  for (const [mode, selector] of [["light", ":root"], ["dark", ".dark"]] as const) {
    for (const surface of ["background", "card"]) {
      it(`${mode} input border vs input background on ${surface} >= 3`, () => {
        const t = tokens(selector);
        const fill = over(t.input, FILL_ALPHA[mode], t[surface]);
        expect(contrastRatio(t.input, fill)).toBeGreaterThanOrEqual(3);
      });
    }
  }
});
