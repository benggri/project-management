import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [
      // 공급자 없이 그려 보는 테스트가 사전을 직접 읽도록 useT만 대체한다.
      { find: /^@\/i18n\/client$/, replacement: fileURLToPath(new URL("./tests/helpers/client-shim.tsx", import.meta.url)) },
      { find: /^@\/tests\//, replacement: fileURLToPath(new URL("./tests/", import.meta.url)) },
      { find: /^@\//, replacement: fileURLToPath(new URL("./src/", import.meta.url)) },
    ],
  },
  test: {
    environment: "node",
    // 기본 워커 수(코어 수만큼)로 커버리지까지 켜서 돌리면 jsdom·prerender 스위트가 서로 CPU를 두고 다퉈 개별 테스트가 5초 기본값을 넘길 수 있다. 느린 테스트가 아니라 병렬 부하 때문이므로 여유만 둔다.
    testTimeout: 15_000,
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
        "src/i18n/help/tips-en.ts", // 툴팁 문구(데이터)
        "src/i18n/help/tips-ko.ts", // 툴팁 문구(데이터)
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
