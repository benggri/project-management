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
  },
});
