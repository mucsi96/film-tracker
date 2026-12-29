// The `test` every extension test imports: the `fixtures.ts` test, in a
// Chromium that has the built extension loaded and reaches RTL+ and its image
// host through the mock in the pod. The app's pages are signed in as usual.
import { chromium, expect, type Page } from "@playwright/test";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { signIn } from "./auth.ts";
import { test as base } from "./fixtures.ts";
import { mockRtlUrl } from "./rtl.ts";
import { pod } from "./pod.ts";

/** `npm run build` in extension/ writes it; `scripts/pod_up.sh` runs that. */
const builtExtension = fileURLToPath(new URL("../extension/dist", import.meta.url));

/**
 * A copy of the built extension that already has the host access a person
 * grants in the browser's own UI, which Playwright cannot click: the toolbar
 * click's access to the RTL+ tab (`activeTab`), and Allow on the options
 * page's prompt for the API address, which Chrome then grants without asking.
 */
async function extensionWithHostAccess(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "film-tracker-extension-"));
  await cp(builtExtension, path, { recursive: true });
  const manifestPath = join(path, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.host_permissions = ["https://plus.rtl.de/*", `${pod.baseUrl}/*`];
  await writeFile(manifestPath, JSON.stringify(manifest));
  return path;
}

export type Extension = {
  optionsUrl: string;
  /** Clicks the extension's toolbar button while `page` is the tab. */
  clickAction(page: Page): Promise<void>;
};

export const test = base.extend<{ extension: Extension }, { extensionPath: string }>({
  extensionPath: [async ({}, use) => use(await extensionWithHostAccess()), { scope: "worker" }],

  context: async ({ extensionPath, baseURL, locale, timezoneId }, use) => {
    // The new headless mode of full Chromium, which loads extensions.
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      baseURL,
      locale,
      timezoneId,
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    for (const rtlOrigin of ["https://plus.rtl.de", "https://images-fio.rtlde.bedrock.tech"]) {
      await context.route(`${rtlOrigin}/**`, async (route) => {
        const response = await route.fetch({ url: mockRtlUrl(route.request().url()) });
        await route.fulfill({ response });
      });
    }
    // Signed in to RTL+ too, as the owner is: the mock RTL+ answers some pages differently then.
    await context.addCookies([
      { name: "rtlplus_session", value: "test", domain: "plus.rtl.de", path: "/", secure: true, sameSite: "Lax" },
    ]);
    await signIn(context);
    await use(context);
    await context.close();
  },

  extension: async ({ context }, use) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    await use({
      optionsUrl: new URL("options.html", worker.url()).href,
      // A test cannot click the browser's toolbar, so it fires the same event
      // with the tab, as Chrome does on a click.
      clickAction: (page) =>
        worker.evaluate(async (url) => {
          const { chrome } = globalThis as unknown as { chrome: ChromeForTests };
          const [tab] = await chrome.tabs.query({ url });
          chrome.action.onClicked.dispatch(tab);
        }, page.url()),
    });
  },
});

/** The extension APIs the fixture uses in the service worker. */
type ChromeForTests = {
  tabs: { query(query: { url: string }): Promise<unknown[]> };
  action: { onClicked: { dispatch(tab: unknown): void } };
};

/** Enters the API address and the key on the extension's options page. */
export async function configure(page: Page, extension: Extension, extensionKey: string): Promise<void> {
  await page.goto(extension.optionsUrl);
  await page.getByRole("textbox", { name: "API address" }).fill(pod.baseUrl);
  await page.getByLabel("Extension key").fill(extensionKey);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved.");
}

export { expect };
