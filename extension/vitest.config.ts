import { defineConfig } from "vitest/config";

// Unit tests for the RTL+ parsers; they need DOMParser, so they run in jsdom.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "jsdom",
  },
});
