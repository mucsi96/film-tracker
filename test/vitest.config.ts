import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { commands } from "./commands.ts";

const ci = Boolean(process.env.CI);

export default defineConfig({
  test: {
    // One pod, one database: files run one at a time, and each test resets state.
    fileParallelism: false,
    retry: ci ? 2 : 0,
    allowOnly: !ci,
    projects: [
      {
        extends: true,
        test: {
          name: "api",
          include: ["tests/**/*.api.test.ts"],
          // Projects share the pod's database, so they run one after the other.
          sequence: { groupOrder: 0 },
          environment: "node",
          setupFiles: ["./api-setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "ui",
          include: ["tests/**/*.ui.test.ts"],
          sequence: { groupOrder: 1 },
          setupFiles: ["./setup.ts"],
          browser: {
            enabled: true,
            headless: true,
            // Lets the test read the app's iframe, which comes from another origin.
            // Only ever for this test browser.
            provider: playwright({ launchOptions: { args: ["--disable-web-security"] } }),
            instances: [{ browser: "chromium" }],
            commands,
            trace: { mode: "retain-on-failure", tracesDir: "test-results/traces" },
          },
        },
      },
    ],
  },
});
