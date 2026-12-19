import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const uiPattern = {
  group: ["@/components/ui/*", "**/components/ui/*"],
  message: "Facade(@/components/shared/ui)를 사용하세요",
};
const vcsGithubPattern = {
  group: ["@/lib/vcs/github/*", "**/vcs/github/*"],
  message: "@/lib/vcs를 사용하세요",
};

const headersPath = {
  name: "next/headers",
  message: "쿠키·헤더는 src/i18n/server.ts, src/app, src/lib/write, session·with-vcs에서만 읽으세요",
};

const restrict = (...patterns) => ({
  "no-restricted-imports": ["error", { paths: [headersPath], patterns }],
});
const restrictAllowingHeaders = (...patterns) => ({
  "no-restricted-imports": ["error", { patterns }],
});

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  { rules: restrict(uiPattern, vcsGithubPattern) },
  {
    files: ["src/components/shared/ui/**", "src/components/ui/**"],
    rules: restrict(vcsGithubPattern),
  },
  {
    files: ["src/lib/vcs/**"],
    rules: restrict(uiPattern),
  },
  {
    files: ["tests/lib/vcs/github/**"],
    rules: restrict(uiPattern),
  },
  {
    files: ["src/i18n/server.ts", "src/i18n/actions.ts", "src/app/**", "src/lib/write/**", "src/lib/session.ts", "src/lib/with-vcs.ts"],
    rules: restrictAllowingHeaders(uiPattern, vcsGithubPattern),
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
    "coverage/**",
  ]),
]);

export default eslintConfig;
