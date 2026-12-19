import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/tests\//, replacement: fileURLToPath(new URL("./tests/", import.meta.url)) },
      { find: /^@\//, replacement: fileURLToPath(new URL("./src/", import.meta.url)) },
    ],
  },
  test: {
    environment: "node",
    exclude: ["e2e/**", "node_modules/**"],
    setupFiles: ["tests/msw/server.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**"],
      // 로직 없는 파일만 제외한다(sonar-project.properties의 sonar.coverage.exclusions와 같은 목록).
      exclude: [
        "src/components/ui/**", // shadcn 벤더 코드
        "src/i18n/messages/**", // 문자열 카탈로그(데이터)
        "src/i18n/help/en.ts", // 도움말 본문(데이터)
        "src/i18n/help/ko.ts", // 도움말 본문(데이터)
        "src/i18n/help/index.ts", // 데이터 매핑
        "src/i18n/locale-names.ts", // 상수
        "src/components/shared/ui/index.ts", // re-export 전용
        "src/components/shared/field-styles.ts", // 클래스 문자열 상수
        "src/components/board/layer-options.ts", // 옵션 상수
      ],
      reporter: ["text-summary", "lcov"],
      reportsDirectory: "coverage",
      thresholds: { statements: 95, branches: 95, functions: 95, lines: 95 },
    },
  },
});
