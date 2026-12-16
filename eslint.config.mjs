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

const restrict = (...patterns) => ({
  "no-restricted-imports": ["error", { patterns }],
});

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  { rules: restrict(uiPattern, vcsGithubPattern) },
  {
    files: ["components/shared/ui/**", "components/ui/**"],
    rules: restrict(vcsGithubPattern),
  },
  {
    files: ["lib/vcs/**"],
    rules: restrict(uiPattern),
  },
  {
    files: ["tests/lib/vcs/github/**"],
    rules: { "no-restricted-imports": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".superpowers/**",
    ".worktrees/**",
    "docs/**",
  ]),
]);

export default eslintConfig;
